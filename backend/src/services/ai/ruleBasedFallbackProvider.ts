import {
  AIProviderError,
  type AIProvider,
  type AIProviderResponse,
  type AIProviderStatus,
} from './provider';

/**
 * Explicit zero-cost default provider that performs zero outbound network calls
 * and signals `AIService` to run its deterministic rule-based extractor directly.
 */
export class RuleBasedFallbackProvider implements AIProvider {
  public getStatus(): AIProviderStatus {
    return {
      provider: 'rule-based-fallback',
      sdkPackage: 'built-in',
      sdkDeprecated: false,
      modelName: 'rule-based-grounded-fallback',
      modelLifecycle: 'missing',
      configured: false,
      location: 'local-deterministic',
      runtimeStatus: 'fallback_only',
      lastError: null,
      lastErrorKind: 'not_configured',
    };
  }

  public async generateStructuredJson(): Promise<AIProviderResponse> {
    throw new AIProviderError(
      'not_configured',
      'Deterministic rule-based fallback mode is active; no generative AI provider is configured.',
      { retryable: false },
    );
  }
}
