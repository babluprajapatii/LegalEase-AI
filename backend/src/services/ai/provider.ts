export type AIProviderErrorKind =
  | 'auth_failed'
  | 'timeout'
  | 'quota_exceeded'
  | 'unsupported_model'
  | 'invalid_response'
  | 'provider_unavailable'
  | 'not_configured';

export type ModelLifecycleStatus = 'configured' | 'missing' | 'deprecated_warning' | 'retired';

export type AIProviderOutcome =
  | 'ok'
  | 'insufficient_info'
  | 'provider_unavailable'
  | 'auth_failed'
  | 'timeout'
  | 'quota_exceeded'
  | 'unsupported_model'
  | 'invalid_response'
  | 'not_configured';

export class AIProviderError extends Error {
  public readonly kind: AIProviderErrorKind;
  public readonly retryable: boolean;
  public readonly statusCode?: number;

  constructor(
    kind: AIProviderErrorKind,
    message: string,
    options: { retryable?: boolean; statusCode?: number } = {},
  ) {
    super(message);
    this.name = 'AIProviderError';
    this.kind = kind;
    this.retryable = Boolean(options.retryable);
    this.statusCode = options.statusCode;
  }
}

export type AIProviderId = 'rule-based-fallback' | 'ollama' | 'vertex-ai';

export interface AIProviderStatus {
  provider: AIProviderId;
  sdkPackage: string;
  sdkDeprecated: boolean;
  modelName: string | null;
  modelLifecycle: ModelLifecycleStatus;
  configured: boolean;
  location: string;
  runtimeStatus: 'configured' | 'fallback_only' | 'fallback_active';
  lastError: string | null;
  lastErrorKind: AIProviderErrorKind | null;
}

export interface AIProviderRequest {
  operation: 'document_analysis' | 'qa' | 'document_comparison' | 'clause_explanation';
  systemInstruction: string;
  userContent: string;
  responseJsonSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxResponseChars?: number;
}

export interface AIProviderResponse {
  text: string;
  modelName: string;
  promptTokens: number;
  candidateTokens: number;
  finishReason?: string;
}

/**
 * Provider-agnostic interface isolating LegalEase AI domain logic from
 * any specific generative AI SDK or cloud transport.
 */
export interface AIProvider {
  generateStructuredJson(request: AIProviderRequest): Promise<AIProviderResponse>;
  getStatus(): AIProviderStatus;
}
