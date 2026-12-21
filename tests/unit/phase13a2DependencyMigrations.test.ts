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
  assert.equal(qa.confidence, 'moderately confident');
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
