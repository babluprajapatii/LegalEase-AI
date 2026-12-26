import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

// Pre-load environment variables from root or backend directory before schema validation
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(3001),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  JWT_SECRET: z.string().optional(),

  // Firebase Admin & Storage Mode Configuration (Phase 14 Spark-Tier Support)
  FIREBASE_PROJECT_ID: z.string().default('legalease-ai-78a55'),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  STORAGE_MODE: z.enum(['firestore_text_only', 'gcs']).default('firestore_text_only'),
  GCS_BUCKET_NAME: z.string().default('legalease-ai-78a55.firebasestorage.app'),
  MAX_DOCUMENTS_PER_USER: z.coerce.number().int().min(1).max(1000).default(50),
  MAX_EXTRACTED_TEXT_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(1024 * 1024)
    .default(1024 * 1024),
  MAX_TEXT_CHUNK_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(200 * 1024)
    .default(200 * 1024),
  MAX_CONCURRENT_EXTRACTIONS: z.coerce.number().int().min(1).max(10).default(2),
  EXTRACTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(30000),
  EXTRACTED_TEXT_ENCRYPTION_KEY: z.string().optional(),
  EXTRACTED_TEXT_ENCRYPTION_KEY_ID: z.string().default('v1'),
  EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS: z.string().optional(),

  // Frontend Firebase Public Config (for context reference)
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().default('legalease-ai-78a55'),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: z.string().default('legalease-ai-78a55.firebasestorage.app'),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_APP_ID: z.string().optional(),

  // Phase 16 Zero-Cost Provider Architecture & Legacy Vertex AI Config
  // Default is explicitly `rule-based-fallback`. Paid Vertex AI is NEVER selected automatically.
  AI_PROVIDER: z.enum(['rule-based-fallback', 'ollama', 'vertex-ai']).default('rule-based-fallback'),
  OLLAMA_BASE_URL: z.string().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().default('qwen2.5:7b'),
  OLLAMA_NUM_CTX: z.coerce.number().int().min(1024).max(32768).default(8192),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(60000),

  // Phase 13B Gemini / Vertex AI Configuration (@google/genai — inactive unless AI_PROVIDER=vertex-ai)
  // No hardcoded unverified production model default: leave unset unless billing & model are approved.
  GCP_PROJECT_ID: z.string().default('legalease-ai-78a55'),
  GCP_LOCATION: z.string().default('us-central1'),
  VERTEX_AI_MODEL: z.string().optional(),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(2),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(25000),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().min(1000).max(200000).default(60000),
});

export function validateEnv(customEnv?: Record<string, unknown>) {
  const sourceEnv: Record<string, unknown> = { ...(customEnv || process.env) };

  // Fail closed to production when running on managed cloud platforms without explicit NODE_ENV
  if (
    !sourceEnv.NODE_ENV &&
    (sourceEnv.RENDER === 'true' ||
      Boolean(sourceEnv.RENDER_SERVICE_ID) ||
      Boolean(sourceEnv.K_SERVICE))
  ) {
    sourceEnv.NODE_ENV = 'production';
  }

  const result = envSchema.safeParse(sourceEnv);
  if (!result.success) {
    const formattedError = JSON.stringify(z.treeifyError(result.error));
    console.error('❌ Invalid environment variables:', formattedError);
    throw new Error(`Invalid environment variables: ${formattedError}`);
  }

  const data = result.data;

  // Sanitize placeholder GCS_BUCKET_NAME values
  if (!data.GCS_BUCKET_NAME || data.GCS_BUCKET_NAME === 'your_bucket_name_here') {
    data.GCS_BUCKET_NAME =
      data.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'legalease-ai-78a55.firebasestorage.app';
  }

  if (data.JWT_SECRET === 'dev-secret-change-in-production' && data.NODE_ENV === 'production') {
    console.warn(
      '⚠️ Warning: JWT_SECRET is explicitly set to default development value in production environment.',
    );
  }

  if (sourceEnv.USE_LOCAL_SECRETS === 'true' && data.NODE_ENV === 'production') {
    console.warn(
      '⚠️ Warning: USE_LOCAL_SECRETS=true is set in production; GCP Secret Manager lookup is bypassed.',
    );
  }

  if (
    data.STORAGE_MODE === 'firestore_text_only' &&
    data.NODE_ENV === 'production' &&
    !data.EXTRACTED_TEXT_ENCRYPTION_KEY
  ) {
    console.warn(
      '⚠️ Warning: EXTRACTED_TEXT_ENCRYPTION_KEY is missing while STORAGE_MODE=firestore_text_only; document extraction writes will fail closed until configured.',
    );
  }

  return data;
}

export const env = validateEnv();
export type Env = z.infer<typeof envSchema>;
