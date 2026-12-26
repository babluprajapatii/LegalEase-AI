import { env } from '../../config/env';
import { formatSafeError, logger } from '../../utils/logging';
import {
  AIProviderError,
  type AIProvider,
  type AIProviderErrorKind,
  type AIProviderRequest,
  type AIProviderResponse,
  type AIProviderStatus,
} from './provider';

export interface OllamaProviderOptions {
  baseUrl?: string;
  modelName?: string;
  numCtx?: number;
  maxRetries?: number;
  defaultTimeoutMs?: number;
  maxResponseChars?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5:7b';
const DEFAULT_NUM_CTX = 8192;
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_MAX_RESPONSE_CHARS = 100_000;
const DEFAULT_MAX_RAW_BODY_BYTES = 512 * 1024;
const DEFAULT_RETRY_DELAY_MS = 500;
const SAFE_MODEL_NAME_PATTERN = /^[a-zA-Z0-9._:/-]{1,128}$/;
const ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/**
 * Validates that the configured Ollama base URL is strictly an HTTP loopback
 * endpoint with no credentials, query string, fragment, or arbitrary path.
 * Prevents SSRF and accidental outbound transmission of legal document text.
 */
export function validateLoopbackOllamaUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new AIProviderError(
      'not_configured',
      'OLLAMA_BASE_URL is empty; local Ollama inference disabled.',
      { retryable: false },
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AIProviderError(
      'provider_unavailable',
      'Invalid OLLAMA_BASE_URL format; must be a loopback http:// URL.',
      { retryable: false },
    );
  }

  if (parsed.protocol !== 'http:') {
    throw new AIProviderError(
      'provider_unavailable',
      'OLLAMA_BASE_URL must use http:// on a loopback address.',
      { retryable: false },
    );
  }

  if (parsed.username || parsed.password) {
    throw new AIProviderError(
      'provider_unavailable',
      'OLLAMA_BASE_URL must not contain embedded credentials.',
      { retryable: false },
    );
  }

  if (parsed.search || parsed.hash) {
    throw new AIProviderError(
      'provider_unavailable',
      'OLLAMA_BASE_URL must not contain query parameters or fragments.',
      { retryable: false },
    );
  }

  const normalizedHost = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(normalizedHost)) {
    throw new AIProviderError(
      'provider_unavailable',
      'SSRF guard: OLLAMA_BASE_URL must target loopback (127.0.0.1, localhost, or [::1]) only.',
      { retryable: false },
    );
  }

  if (parsed.pathname && parsed.pathname !== '/') {
    throw new AIProviderError(
      'provider_unavailable',
      'OLLAMA_BASE_URL must specify origin only (without sub-paths).',
      { retryable: false },
    );
  }

  return parsed.origin;
}

export function classifyOllamaError(error: unknown, statusCode?: number): AIProviderError {
  if (error instanceof AIProviderError) {
    return error;
  }

  const record = (error && typeof error === 'object' ? error : {}) as {
    name?: string;
    code?: string;
    cause?: { code?: string };
  };
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const netCode = String(record.code ?? record.cause?.code ?? '').toUpperCase();

  if (
    record.name === 'AbortError' ||
    lower.includes('aborted') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return new AIProviderError('timeout', 'Local Ollama inference timed out.', {
      retryable: true,
      statusCode: 504,
    });
  }

  if (
    statusCode === 404 ||
    lower.includes('model') && lower.includes('not found') ||
    lower.includes('try pulling it first')
  ) {
    return new AIProviderError(
      'unsupported_model',
      'Configured local Ollama model is not available locally.',
      { retryable: false, statusCode: 404 },
    );
  }

  if (statusCode === 429) {
    return new AIProviderError('quota_exceeded', 'Local Ollama rate limit or queue saturated.', {
      retryable: true,
      statusCode: 429,
    });
  }

  // Insufficient RAM/VRAM or runner crash — fail over immediately instead of retrying.
  if (
    statusCode === 507 ||
    lower.includes('out of memory') ||
    lower.includes('requires more system memory') ||
    lower.includes('insufficient memory') ||
    lower.includes('failed to allocate') ||
    lower.includes('runner process has terminated')
  ) {
    return new AIProviderError(
      'provider_unavailable',
      'Local Ollama lacks sufficient memory/resources to run the configured model.',
      { retryable: false, statusCode: statusCode || 507 },
    );
  }

  // Connection refused means Ollama is not running — fail over immediately without backoff.
  if (netCode === 'ECONNREFUSED' || lower.includes('econnrefused')) {
    return new AIProviderError(
      'provider_unavailable',
      'Local Ollama server is not reachable on loopback.',
      { retryable: false, statusCode: 503 },
    );
  }

  if (statusCode !== undefined && statusCode >= 500 && statusCode <= 599) {
    return new AIProviderError('provider_unavailable', 'Local Ollama service error.', {
      retryable: true,
      statusCode,
    });
  }

  return new AIProviderError(
    'provider_unavailable',
    'Local Ollama request failed.',
    { retryable: false, statusCode },
  );
}

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  const contentLength = response.headers?.get?.('content-length');
  if (contentLength) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new AIProviderError(
        'invalid_response',
        'Local Ollama response exceeded maximum allowed size.',
        { retryable: false },
      );
    }
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf-8') > maxBytes) {
      throw new AIProviderError(
        'invalid_response',
        'Local Ollama response exceeded maximum allowed size.',
        { retryable: false },
      );
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new AIProviderError(
            'invalid_response',
            'Local Ollama response exceeded maximum allowed size.',
            { retryable: false },
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf-8');
}

interface OllamaChatApiResponse {
  model?: string;
  message?: {
    role?: string;
    content?: string;
  };
  prompt_eval_count?: number;
  eval_count?: number;
  done_reason?: string;
  error?: string;
}

/**
 * Local loopback-only Ollama-compatible adapter implementing `AIProvider`.
 * Sends extracted text solely to `127.0.0.1` / `localhost` / `[::1]` and rejects
 * all redirects, credentials, query strings, and non-loopback targets.
 */
export class OllamaProvider implements AIProvider {
  private readonly baseUrl: string | null;
  private readonly modelName: string | null;
  private readonly numCtx: number;
  private readonly maxRetries: number;
  private readonly defaultTimeoutMs: number;
  private readonly maxResponseChars: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;
  private lastError: string | null = null;
  private lastErrorKind: AIProviderErrorKind | null = null;

  constructor(options: OllamaProviderOptions = {}) {
    const rawBaseUrl = options.baseUrl ?? env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL;
    const rawModel = (options.modelName ?? env.OLLAMA_MODEL ?? DEFAULT_OLLAMA_MODEL).trim();

    this.numCtx = Math.min(Math.max(options.numCtx ?? env.OLLAMA_NUM_CTX ?? DEFAULT_NUM_CTX, 1024), 32768);
    this.maxRetries = Math.min(Math.max(options.maxRetries ?? env.AI_MAX_RETRIES ?? DEFAULT_MAX_RETRIES, 0), 2);
    this.defaultTimeoutMs = Math.min(
      Math.max(options.defaultTimeoutMs ?? env.OLLAMA_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS, 1_000),
      120_000,
    );
    this.maxResponseChars = options.maxResponseChars ?? DEFAULT_MAX_RESPONSE_CHARS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;

    let validatedBaseUrl: string | null = null;
    try {
      validatedBaseUrl = validateLoopbackOllamaUrl(rawBaseUrl);
    } catch (err) {
      const classified = classifyOllamaError(err);
      this.lastError = classified.message;
      this.lastErrorKind = classified.kind;
      logger.warn('Local Ollama provider disabled due to invalid URL configuration', {
        errorKind: classified.kind,
        error: formatSafeError(classified),
      });
    }

    let validatedModel: string | null = null;
    if (!rawModel || !SAFE_MODEL_NAME_PATTERN.test(rawModel)) {
      if (!this.lastErrorKind) {
        this.lastErrorKind = 'unsupported_model';
        this.lastError = 'OLLAMA_MODEL is missing or contains invalid characters.';
      }
    } else {
      validatedModel = rawModel;
    }

    this.baseUrl = validatedBaseUrl;
    this.modelName = validatedModel;

    if (this.baseUrl && this.modelName) {
      logger.info('Configured local loopback Ollama provider', {
        baseUrl: this.baseUrl,
        model: this.modelName,
        numCtx: this.numCtx,
      });
    }
  }

  public getStatus(): AIProviderStatus {
    const configured = Boolean(this.baseUrl) && Boolean(this.modelName);
    const runtimeStatus: AIProviderStatus['runtimeStatus'] = !configured
      ? 'fallback_only'
      : this.lastError
        ? 'fallback_active'
        : 'configured';

    return {
      provider: 'ollama',
      sdkPackage: 'ollama-http-loopback',
      sdkDeprecated: false,
      modelName: this.modelName,
      modelLifecycle: this.modelName ? 'configured' : 'missing',
      configured,
      location: this.baseUrl || 'invalid-loopback',
      runtimeStatus,
      lastError: this.lastError,
      lastErrorKind: this.lastErrorKind,
    };
  }

  public async generateStructuredJson(request: AIProviderRequest): Promise<AIProviderResponse> {
    if (!this.baseUrl || !this.modelName) {
      const kind = this.lastErrorKind || 'not_configured';
      throw new AIProviderError(
        kind,
        this.lastError || 'Local Ollama provider is not validly configured.',
        { retryable: false },
      );
    }

    const endpoint = `${this.baseUrl}/api/chat`;
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const maxChars = request.maxResponseChars ?? this.maxResponseChars;
    let lastErr: AIProviderError | null = null;

    const payload = {
      model: this.modelName,
      stream: false,
      keep_alive: '5m',
      messages: [
        { role: 'system', content: request.systemInstruction },
        { role: 'user', content: request.userContent },
      ],
      format: request.responseJsonSchema || 'json',
      options: {
        temperature: request.temperature ?? 0.1,
        num_ctx: this.numCtx,
        num_predict: request.maxOutputTokens ?? 2048,
      },
    };

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        logger.info(`Sending ${request.operation} request to local Ollama (attempt ${attempt + 1})`, {
          model: this.modelName,
          operation: request.operation,
          baseUrl: this.baseUrl,
        });

        const response = await this.fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          redirect: 'error',
          signal: controller.signal,
        });

        const rawBody = await readBoundedResponseText(response, DEFAULT_MAX_RAW_BODY_BYTES);

        if (!response.ok) {
          let serverErrorText = `HTTP ${response.status}`;
          try {
            const parsedErr = JSON.parse(rawBody) as { error?: unknown };
            if (typeof parsedErr.error === 'string' && parsedErr.error.trim().length > 0) {
              serverErrorText = parsedErr.error;
            }
          } catch {
            // Keep status text only; never echo arbitrary body blobs.
          }
          throw classifyOllamaError(new Error(serverErrorText), response.status);
        }

        let parsed: OllamaChatApiResponse;
        try {
          parsed = JSON.parse(rawBody) as OllamaChatApiResponse;
        } catch {
          throw new AIProviderError(
            'invalid_response',
            'Local Ollama returned malformed JSON envelope.',
            { retryable: false },
          );
        }

        if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
          throw classifyOllamaError(new Error(parsed.error));
        }

        const content = parsed.message?.content || '';
        if (!content || content.trim().length === 0) {
          throw new AIProviderError('invalid_response', 'Local Ollama returned an empty response.', {
            retryable: false,
          });
        }
        if (content.length > maxChars) {
          throw new AIProviderError(
            'invalid_response',
            'Local Ollama response exceeded maximum allowed length.',
            { retryable: false },
          );
        }

        this.lastError = null;
        this.lastErrorKind = null;

        return {
          text: content,
          modelName: `ollama:${parsed.model || this.modelName}`,
          promptTokens: typeof parsed.prompt_eval_count === 'number' ? parsed.prompt_eval_count : 0,
          candidateTokens: typeof parsed.eval_count === 'number' ? parsed.eval_count : 0,
          finishReason: parsed.done_reason,
        };
      } catch (err) {
        const classified = classifyOllamaError(err);
        lastErr = classified;
        this.lastError = classified.message;
        this.lastErrorKind = classified.kind;

        logger.warn(`Local Ollama call failed on attempt ${attempt + 1}`, {
          operation: request.operation,
          errorKind: classified.kind,
          retryable: classified.retryable,
          error: formatSafeError(classified),
        });

        if (!classified.retryable || attempt >= this.maxRetries) {
          throw classified;
        }

        const backoffMs = this.retryDelayMs * Math.pow(2, attempt);
        if (backoffMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
      } finally {
        clearTimeout(timer);
      }
    }

    throw lastErr || new AIProviderError('provider_unavailable', 'Local Ollama request failed.');
  }
}
