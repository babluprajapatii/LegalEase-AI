import { env } from '../../config/env';
import { logger } from '../../utils/logging';
import type { AIProvider, AIProviderId } from './provider';
import { RuleBasedFallbackProvider } from './ruleBasedFallbackProvider';
import { OllamaProvider } from './ollamaProvider';
import { GoogleGenAIProvider } from './googleGenAIProvider';

/**
 * Resolves the configured AIProvider strictly from explicit `AI_PROVIDER`.
 * Defaults to `rule-based-fallback`. Never selects a paid provider automatically.
 */
export function createConfiguredAIProvider(
  sourceEnv: Record<string, string | undefined> = process.env,
): AIProvider {
  const rawSelection = (sourceEnv.AI_PROVIDER ?? env.AI_PROVIDER ?? 'rule-based-fallback')
    .trim()
    .toLowerCase();

  let selected: AIProviderId = 'rule-based-fallback';
  if (rawSelection === 'ollama') {
    selected = 'ollama';
  } else if (rawSelection === 'vertex-ai') {
    selected = 'vertex-ai';
  } else if (rawSelection && rawSelection !== 'rule-based-fallback') {
    logger.warn('Unrecognized AI_PROVIDER value; defaulting safely to rule-based-fallback', {
      aiProvider: rawSelection,
    });
  }

  switch (selected) {
    case 'ollama':
      return new OllamaProvider({
        baseUrl: sourceEnv.OLLAMA_BASE_URL,
        modelName: sourceEnv.OLLAMA_MODEL,
        numCtx: sourceEnv.OLLAMA_NUM_CTX ? Number(sourceEnv.OLLAMA_NUM_CTX) : undefined,
        defaultTimeoutMs: sourceEnv.OLLAMA_TIMEOUT_MS
          ? Number(sourceEnv.OLLAMA_TIMEOUT_MS)
          : undefined,
      });
    case 'vertex-ai':
      return new GoogleGenAIProvider({
        projectId: sourceEnv.GCP_PROJECT_ID,
        location: sourceEnv.GCP_LOCATION,
        modelName: sourceEnv.VERTEX_AI_MODEL,
      });
    case 'rule-based-fallback':
    default:
      return new RuleBasedFallbackProvider();
  }
}
