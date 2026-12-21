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

  // Firebase Admin & GCP Storage Configuration
  FIREBASE_PROJECT_ID: z.string().default('legalease-ai-78a55'),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  GCS_BUCKET_NAME: z.string().default('legalease-ai-78a55.firebasestorage.app'),

  // Frontend Firebase Public Config (for context reference)
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().default('legalease-ai-78a55'),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: z.string().default('legalease-ai-78a55.firebasestorage.app'),
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_APP_ID: z.string().optional(),

  // Phase 3 Gemini / Vertex AI Configuration
  GCP_PROJECT_ID: z.string().default('legalease-ai-78a55'),
  GCP_LOCATION: z.string().default('us-central1'),
  VERTEX_AI_MODEL: z.string().default('gemini-1.5-pro'),
});

export function validateEnv(customEnv?: Record<string, unknown>) {
  const targetEnv = customEnv || process.env;
  const result = envSchema.safeParse(targetEnv);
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

  return data;
}

export const env = validateEnv();
export type Env = z.infer<typeof envSchema>;
