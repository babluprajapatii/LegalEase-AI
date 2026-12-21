import test from 'node:test';
import assert from 'node:assert/strict';
import { ZodError } from 'zod';
import type { Request, Response } from 'express';
import { validateEnv } from '../../backend/src/config/env';
import { errorHandler } from '../../backend/src/middleware/errorHandler';
import { DocumentUploadSchema } from '../../backend/src/shared/types/document';
import {
  analysisSchema,
  comparisonResponseSchema,
  explainClauseSchema,
  qaResponseSchema,
  STANDARD_LEGAL_DISCLAIMER,
} from '../../backend/src/services/aiService';

test('Zod v4 migration - validateEnv preserves defaults, coercion, and throws treeified errors', () => {
  const valid = validateEnv({
    NODE_ENV: 'production',
    PORT: '8080',
    FIREBASE_PROJECT_ID: 'legalease-zod4-test',
    GCS_BUCKET_NAME: 'your_bucket_name_here',
  });

  assert.equal(valid.PORT, 8080);
  assert.equal(valid.NODE_ENV, 'production');
  assert.equal(valid.GCS_BUCKET_NAME, 'legalease-ai-78a55.firebasestorage.app');

  assert.throws(
    () => validateEnv({ NODE_ENV: 'staging' }),
    (err: unknown) =>
      err instanceof Error &&
      err.message.includes('Invalid environment variables') &&
      err.message.includes('NODE_ENV'),
  );
});

test('Zod v4 migration - DocumentUploadSchema preserves validation rules and messages', () => {
  const ok = DocumentUploadSchema.safeParse({
    filename: 'lease.pdf',
    contentType: 'application/pdf',
    size: 1024,
  });
  assert.equal(ok.success, true);

  const bad = DocumentUploadSchema.safeParse({
    filename: '',
    contentType: '',
    size: -5,
  });
  assert.equal(bad.success, false);
  const messages = bad.error.issues.map((i) => i.message);
  assert.ok(messages.includes('Filename required'));
  assert.ok(messages.includes('Content type required'));
  assert.ok(messages.includes('Size must be positive'));
});

test('Zod v4 migration - AI schemas apply defaults on undefined and reject invalid contracts', () => {
  const analysis = analysisSchema.parse({
    summary: 'Plain summary text.',
    clauses: [{ name: 'Rent', description: 'Monthly rent clause.' }],
  });
  assert.equal(analysis.clauses[0].riskLevel, 'low');
  assert.ok(analysis.clauses[0].id.startsWith('cl_'));
  assert.equal(analysis.disclaimer, STANDARD_LEGAL_DISCLAIMER);
  assert.equal(analysis.grounded, true);
  assert.deepEqual(analysis.guidance, { nextSteps: [], lawyerQuestions: [], clarifications: [] });

  assert.equal(analysisSchema.safeParse({ summary: '' }).success, false);
  assert.equal(
    analysisSchema.safeParse({
      summary: 'Valid',
      clauses: [{ name: 'X', description: 'Y', riskLevel: 'extreme' }],
    }).success,
    false,
  );

  const qa = qaResponseSchema.parse({ answer: 'Rent is $2,000.' });
  assert.equal(qa.confidence, 'limited information');
  assert.equal(qa.isNotPresent, false);
  assert.deepEqual(qa.sources, []);

  const cmp = comparisonResponseSchema.parse({
    summary: 'Two versions compared.',
    differences: [{ title: 'Rent', explanation: 'Changed amount' }],
  });
  assert.equal(cmp.differences[0].category, 'clause');
  assert.equal(cmp.differences[0].changeType, 'modified');
  assert.equal(cmp.differences[0].riskImpact, 'medium');

  const explain = explainClauseSchema.parse({
    clauseName: 'Indemnity',
    plainExplanation: 'Explained simply.',
    whyItMatters: 'Allocates financial risk.',
  });
  assert.deepEqual(explain.whatToClarify, []);
  assert.equal(explain.disclaimer, STANDARD_LEGAL_DISCLAIMER);
});

test('Zod v4 migration - errorHandler recognizes ZodError instances as HTTP 400', () => {
  const parsed = DocumentUploadSchema.safeParse({});
  assert.equal(parsed.success, false);
  assert.ok(parsed.error instanceof ZodError);

  let statusCode = 0;
  let payload: Record<string, unknown> = {};
  const res = {
    headersSent: false,
    status(code: number) {
      statusCode = code;
      return {
        json(body: Record<string, unknown>) {
          payload = body;
        },
      };
    },
  } as unknown as Response;

  errorHandler(parsed.error, {} as Request, res, () => undefined);
  assert.equal(statusCode, 400);
  assert.equal(payload.error, 'Validation Error');
});

test('Firebase v13 migration - modular auth exports and config validator remain compatible', async () => {
  const appMod = await import('firebase/app');
  const authMod = await import('firebase/auth');
  const { validateFirebaseConfig } = await import('../../frontend/src/lib/firebase');

  assert.equal(typeof appMod.initializeApp, 'function');
  assert.equal(typeof appMod.getApps, 'function');
  assert.equal(typeof authMod.getAuth, 'function');
  assert.equal(typeof authMod.GoogleAuthProvider, 'function');
  assert.equal(typeof authMod.signInWithPopup, 'function');
  assert.equal(typeof authMod.signOut, 'function');
  assert.equal(typeof authMod.onAuthStateChanged, 'function');

  const configCheck = validateFirebaseConfig();
  assert.equal(typeof configCheck.valid, 'boolean');
  assert.ok(Array.isArray(configCheck.missingVars));
});

test('Phase13A.2 hardening - cloud platform runtime fails closed to production NODE_ENV', () => {
  const renderConfig = validateEnv({ RENDER: 'true' });
  assert.equal(renderConfig.NODE_ENV, 'production');

  const cloudRunConfig = validateEnv({ K_SERVICE: 'legalease-api' });
  assert.equal(cloudRunConfig.NODE_ENV, 'production');
});

test('Phase13A.2 hardening - metricsHandler restricts unauthenticated access in production', async () => {
  const { metricsHandler } = await import('../../backend/src/handlers/observability');
  const prevEnv = process.env.NODE_ENV;
  const prevToken = process.env.METRICS_TOKEN;

  process.env.NODE_ENV = 'production';
  process.env.METRICS_TOKEN = 'test-metrics-secret-value';
  try {
    const makeRes = () => {
      let code = 200;
      let body: Record<string, unknown> = {};
      return {
        res: {
          status(s: number) {
            code = s;
            return {
              json(b: Record<string, unknown>) {
                body = b;
              },
            };
          },
        } as unknown as Response,
        getStatus: () => code,
        getBody: () => body,
      };
    };

    const denied = makeRes();
    await metricsHandler({ headers: {} } as Request, denied.res);
    assert.equal(denied.getStatus(), 403);

    const wrong = makeRes();
    await metricsHandler({ headers: { authorization: 'Bearer wrong-token' } } as Request, wrong.res);
    assert.equal(wrong.getStatus(), 403);

    const allowed = makeRes();
    await metricsHandler(
      { headers: { authorization: 'Bearer test-metrics-secret-value' } } as Request,
      allowed.res,
    );
    assert.equal(allowed.getStatus(), 200);
    assert.ok(allowed.getBody().metrics);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevToken === undefined) {
      delete process.env.METRICS_TOKEN;
    } else {
      process.env.METRICS_TOKEN = prevToken;
    }
  }
});

test('Phase13A.2 hardening - StorageService and frontend signed upload URL validation block unsafe targets', async () => {
  const { StorageService } = await import('../../backend/src/services/storageService');
  const { isSafeSignedUploadUrl } = await import('../../frontend/src/lib/api-client');

  const storage = new StorageService();
  assert.equal(
    storage.getStoragePath('user_1', 'doc_1'),
    'users/user_1/documents/doc_1/original',
  );
  assert.throws(() => storage.getStoragePath('../admin', 'doc_1'), /Invalid storage path segment/);
  assert.throws(() => storage.getStoragePath('user_1', 'doc/other'), /Invalid storage path segment/);

  assert.equal(isSafeSignedUploadUrl('https://storage.googleapis.com/bucket/path?X-Goog-Signature=abc'), true);
  assert.equal(
    isSafeSignedUploadUrl('https://legalease.storage.googleapis.com/users/u1/documents/d1/original'),
    true,
  );
  assert.equal(isSafeSignedUploadUrl('http://localhost:3001/api/documents/d1/mock-upload'), true);
  assert.equal(isSafeSignedUploadUrl('https://evil.example/upload'), false);
  assert.equal(isSafeSignedUploadUrl('https://storage.googleapis.com.evil.example/upload'), false);
  assert.equal(isSafeSignedUploadUrl('http://storage.googleapis.com/insecure'), false);
});

test('Phase13A.2 hardening - FirestoreService caps unbounded list queries and configs match security posture', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { FirestoreService } = await import('../../backend/src/services/firestoreService');
  const { ProcessingStatus } = await import('../../shared/types');

  const store = new FirestoreService();
  for (let i = 0; i < 1010; i++) {
    await store.createDocument({
      id: `doc-cap-${i}`,
      userId: 'user-cap',
      filename: `doc-${i}.txt`,
      contentType: 'text/plain',
      size: 10,
      uploadDate: new Date(Date.now() + i),
      processingStatus: ProcessingStatus.COMPLETE,
    });
  }
  const docs = await store.getUserDocuments('user-cap');
  assert.equal(docs.length, 1000);

  const repoRoot = path.resolve(__dirname, '../..');
  const wrangler = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'frontend/wrangler.jsonc'), 'utf-8'),
  );
  assert.equal(wrangler.observability.redact_query_string, true);

  const nextConfig = fs.readFileSync(path.join(repoRoot, 'frontend/next.config.mjs'), 'utf-8');
  assert.ok(nextConfig.includes('https://*.storage.googleapis.com'));

  const backendDockerfile = fs.readFileSync(path.join(repoRoot, 'backend/Dockerfile'), 'utf-8');
  const frontendDockerfile = fs.readFileSync(path.join(repoRoot, 'frontend/Dockerfile'), 'utf-8');
  assert.ok(backendDockerfile.includes('FROM node:24-alpine AS builder'));
  assert.ok(backendDockerfile.includes('FROM node:24-alpine AS runner'));
  assert.ok(frontendDockerfile.includes('FROM node:24-alpine AS builder'));
  assert.ok(frontendDockerfile.includes('FROM node:24-alpine AS runner'));
});
