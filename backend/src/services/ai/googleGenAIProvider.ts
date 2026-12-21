import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type SafetySetting,
} from '@google/genai';
import { env } from '../../config/env';
import { formatSafeError, logger } from '../../utils/logging';
import {
  AIProviderError,
  type AIProvider,
  type AIProviderErrorKind,
  type AIProviderRequest,
  type AIProviderResponse,
  type AIProviderStatus,
  type ModelLifecycleStatus,
} from './provider';

export interface GenAIModelsClient {
  generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
}

export interface GenAIClientLike {
  models: GenAIModelsClient;
}

export interface GoogleGenAIProviderOptions {
  projectId?: string;
  location?: string;
  modelName?: string;
  maxRetries?: number;
  defaultTimeoutMs?: number;
  maxResponseChars?: number;
  client?: GenAIClientLike | null;
  retryDelayMs?: number;
}

const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_MAX_RESPONSE_CHARS = 100_000;
const DEFAULT_RETRY_DELAY_MS = 1_000;

const RETIRED_MODEL_PATTERNS = [/^gemini-1\.0/i, /^gemini-1\.5/i, /^gemini-2\.0/i];
const DEPRECATED_MODEL_PATTERNS = [/^gemini-2\.5/i];

const DEFAULT_SAFETY_SETTINGS: SafetySetting[] = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
];

export function evaluateModelLifecycle(modelName: string | null | undefined): ModelLifecycleStatus {
  const trimmed = (modelName || '').trim();
  if (!trimmed) return 'missing';
  if (RETIRED_MODEL_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return 'retired';
  }
  if (DEPRECATED_MODEL_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return 'deprecated_warning';
  }
  return 'configured';
}

export function classifyProviderError(error: unknown): AIProviderError {
  if (error instanceof AIProviderError) {
    return error;
  }

  const record = (error && typeof error === 'object' ? error : {}) as {
    name?: string;
    message?: string;
    status?: number;
    statusCode?: number;
    code?: string | number;
  };
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const statusCode =
    typeof record.status === 'number'
      ? record.status
      : typeof record.statusCode === 'number'
        ? record.statusCode
        : undefined;

  if (
    record.name === 'AbortError' ||
    lower.includes('aborted') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return new AIProviderError('timeout', 'AI provider request timed out', {
      retryable: true,
      statusCode: 504,
    });
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('googleautherror') ||
    lower.includes('could not load the default credentials') ||
    lower.includes('unable to authenticate') ||
    lower.includes('permission denied') ||
    lower.includes('unauthenticated')
  ) {
    return new AIProviderError('auth_failed', 'AI provider authentication failed', {
      retryable: false,
      statusCode: statusCode || 401,
    });
  }

  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return new AIProviderError('quota_exceeded', 'AI provider quota or rate limit exceeded', {
      retryable: true,
      statusCode: 429,
    });
  }

  if (
    statusCode === 404 ||
    lower.includes('model not found') ||
    lower.includes('unsupported model') ||
    lower.includes('publisher model') ||
    lower.includes('is not supported')
  ) {
    return new AIProviderError('unsupported_model', 'Configured AI model is unavailable or unsupported', {
      retryable: false,
      statusCode: 404,
    });
  }

  if (statusCode !== undefined && statusCode >= 500 && statusCode <= 599) {
    return new AIProviderError('provider_unavailable', 'AI provider service error', {
      retryable: true,
      statusCode,
    });
  }

  if (lower.includes('fetch failed') || lower.includes('econnreset') || lower.includes('enotfound')) {
    return new AIProviderError('provider_unavailable', 'AI provider network unavailable', {
      retryable: true,
      statusCode: 503,
    });
  }

  return new AIProviderError('provider_unavailable', 'AI provider request failed', {
    retryable: false,
    statusCode,
  });
}

export class GoogleGenAIProvider implements AIProvider {
  private client: GenAIClientLike | null = null;
  private readonly projectId: string;
  private readonly location: string;
  private readonly modelName: string | null;
  private readonly modelLifecycle: ModelLifecycleStatus;
  private readonly maxRetries: number;
  private readonly defaultTimeoutMs: number;
  private readonly maxResponseChars: number;
  private readonly retryDelayMs: number;
  private lastError: string | null = null;
  private lastErrorKind: AIProviderErrorKind | null = null;

  constructor(options: GoogleGenAIProviderOptions = {}) {
    this.projectId = options.projectId ?? (env.GCP_PROJECT_ID || env.FIREBASE_PROJECT_ID || '');
    this.location = options.location ?? (env.GCP_LOCATION || 'us-central1');
    const rawModel = options.modelName !== undefined ? options.modelName : env.VERTEX_AI_MODEL;
    const trimmedModel = rawModel?.trim() || null;
    this.modelName = trimmedModel;
    this.modelLifecycle = evaluateModelLifecycle(trimmedModel);
    this.maxRetries = Math.min(Math.max(options.maxRetries ?? env.AI_MAX_RETRIES ?? DEFAULT_MAX_RETRIES, 0), 3);
    this.defaultTimeoutMs = Math.min(
      Math.max(options.defaultTimeoutMs ?? env.AI_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS, 1_000),
      60_000,
    );
    this.maxResponseChars = options.maxResponseChars ?? DEFAULT_MAX_RESPONSE_CHARS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

    if (this.modelLifecycle === 'retired') {
      this.lastErrorKind = 'unsupported_model';
      this.lastError = `Configured model "${this.modelName}" is retired and cannot be invoked.`;
      logger.warn('Configured Vertex AI model is retired; live AI disabled', {
        model: this.modelName,
      });
    } else if (!this.modelName) {
      this.lastErrorKind = 'not_configured';
      this.lastError = 'VERTEX_AI_MODEL is not configured; using deterministic fallback.';
    }

    if (options.client !== undefined) {
      this.client = options.client;
      return;
    }

    const runtimeEnv = process.env.NODE_ENV || env.NODE_ENV;
    if (!this.modelName || this.modelLifecycle === 'retired' || !this.projectId || runtimeEnv === 'test') {
      return;
    }

    if (this.modelLifecycle === 'deprecated_warning') {
      logger.warn('Configured Vertex AI model is in deprecation/sunset window', {
        model: this.modelName,
        location: this.location,
      });
    }

    try {
      this.client = new GoogleGenAI({
        vertexai: true,
        project: this.projectId,
        location: this.location,
      });
      logger.info('Initialized Google Gen AI SDK (Vertex AI mode)', {
        projectId: this.projectId,
        location: this.location,
        model: this.modelName,
        modelLifecycle: this.modelLifecycle,
      });
    } catch (err) {
      const classified = classifyProviderError(err);
      this.lastError = classified.message;
      this.lastErrorKind = classified.kind;
      logger.warn('Failed to initialize Google Gen AI SDK client', {
        error: formatSafeError(err),
      });
    }
  }

  public getStatus(): AIProviderStatus {
    const isUsableModel = Boolean(this.modelName) && this.modelLifecycle !== 'retired';
    const configured = Boolean(this.client) && isUsableModel;
    const runtimeStatus: AIProviderStatus['runtimeStatus'] = !configured
      ? 'fallback_only'
      : this.lastError
        ? 'fallback_active'
        : 'configured';

    return {
      provider: configured && !this.lastError ? 'vertex-ai' : 'rule-based-fallback',
      sdkPackage: '@google/genai',
      sdkDeprecated: false,
      modelName: this.modelName,
      modelLifecycle: this.modelLifecycle,
      configured,
      location: this.location,
      runtimeStatus,
      lastError: this.lastError,
      lastErrorKind: this.lastErrorKind,
    };
  }

  public async generateStructuredJson(request: AIProviderRequest): Promise<AIProviderResponse> {
    if (!this.modelName) {
      this.lastErrorKind = 'not_configured';
      this.lastError = 'VERTEX_AI_MODEL is not configured';
      throw new AIProviderError('not_configured', 'AI model is not configured', {
        retryable: false,
      });
    }

    if (this.modelLifecycle === 'retired') {
      this.lastErrorKind = 'unsupported_model';
      this.lastError = `Configured model "${this.modelName}" is retired`;
      throw new AIProviderError(
        'unsupported_model',
        'Configured AI model is retired and cannot be invoked',
        { retryable: false },
      );
    }

    if (!this.client) {
      this.lastErrorKind = 'not_configured';
      this.lastError = 'Google Gen AI client is not initialized';
      throw new AIProviderError('not_configured', 'AI provider client is not initialized', {
        retryable: false,
      });
    }

    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const maxChars = request.maxResponseChars ?? this.maxResponseChars;
    let lastError: AIProviderError | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        logger.info(`Sending ${request.operation} request via @google/genai (attempt ${attempt + 1})`, {
          model: this.modelName,
          location: this.location,
          operation: request.operation,
        });

        const response = await this.client.models.generateContent({
          model: this.modelName,
          contents: [{ role: 'user', parts: [{ text: request.userContent }] }],
          config: {
            systemInstruction: request.systemInstruction,
            responseMimeType: 'application/json',
            ...(request.responseJsonSchema ? { responseJsonSchema: request.responseJsonSchema } : {}),
            temperature: request.temperature ?? 0.1,
            maxOutputTokens: request.maxOutputTokens ?? 4096,
            safetySettings: DEFAULT_SAFETY_SETTINGS,
            httpOptions: { timeout: timeoutMs },
            abortSignal: controller.signal,
          },
        });

        const rawText = response.text || '';
        if (!rawText || rawText.trim().length === 0) {
          throw new AIProviderError('invalid_response', 'AI provider returned an empty response', {
            retryable: false,
          });
        }
        if (rawText.length > maxChars) {
          throw new AIProviderError(
            'invalid_response',
            'AI provider response exceeded maximum allowed length',
            { retryable: false },
          );
        }

        this.lastError = null;
        this.lastErrorKind = null;

        return {
          text: rawText,
          modelName: `vertex-ai:${this.modelName}`,
          promptTokens: response.usageMetadata?.promptTokenCount || 0,
          candidateTokens: response.usageMetadata?.candidatesTokenCount || 0,
          finishReason: response.candidates?.[0]?.finishReason,
        };
      } catch (err) {
        const classified = classifyProviderError(err);
        lastError = classified;
        this.lastError = classified.message;
        this.lastErrorKind = classified.kind;

        logger.warn(`Google Gen AI call failed on attempt ${attempt + 1}`, {
          operation: request.operation,
          errorKind: classified.kind,
          retryable: classified.retryable,
          error: formatSafeError(err),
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

    throw lastError || new AIProviderError('provider_unavailable', 'AI provider request failed');
  }
}
