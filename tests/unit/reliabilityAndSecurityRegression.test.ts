import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FirestoreService,
  sanitizeDocumentForFirestore,
} from '../../backend/src/services/firestoreService';
import { DocumentService, documentService as sharedDocumentService } from '../../backend/src/services/documentService';
import { AIService } from '../../backend/src/services/aiService';
import { StorageService } from '../../backend/src/services/storageService';
import { ExtractionService } from '../../backend/src/services/extractionService';
import {
  formatSafeError,
  redactSensitiveString,
  sanitizeLogMeta,
} from '../../backend/src/utils/logging';
import { matchesDocumentFilter } from '../../frontend/src/lib/document-filters';
import { ProcessingStatus } from '../../shared/types';

test('Security - sanitizeDocumentForFirestore strips extractedText and undefined values', () => {
  const payload = {
    id: 'doc-sec-1',
    userId: 'user-1',
    filename: 'lease.txt',
    extractedText: 'CONFIDENTIAL SALARY AND SSN DETAILS',
    optionalUndefined: undefined,
    uploadDate: new Date('2026-01-01T00:00:00.000Z'),
  };

  const sanitized = sanitizeDocumentForFirestore(payload);

  assert.equal('extractedText' in sanitized, false);
  assert.equal('optionalUndefined' in sanitized, false);
  assert.equal(sanitized.id, 'doc-sec-1');
  assert.equal(sanitized.uploadDate, '2026-01-01T00:00:00.000Z');
});

test('Security - FirestoreService fails closed in production instead of silent in-memory fallback', async () => {
  const originalEnv = process.env.NODE_ENV;
  const fsService = new FirestoreService();

  process.env.NODE_ENV = 'production';
  try {
    await assert.rejects(
      async () => {
        await fsService.getDocument('doc-missing-in-prod');
      },
      (err: Error) => err.message.includes('database_unavailable'),
    );

    await assert.rejects(
      async () => {
        await fsService.getUserDocuments('user-prod');
      },
      (err: Error) => err.message.includes('database_unavailable'),
    );
  } finally {
    process.env.NODE_ENV = originalEnv;
  }
});

test('Security - Logging redaction scrubs tokens, private keys, signed URLs, and raw text', () => {
  const rawString =
    'Bearer eyJhbGciOiJSUzI1NiJ9.payload.sig failed for https://storage.googleapis.com/b/o?X-Goog-Signature=secret123&Expires=999';
  const redacted = redactSensitiveString(rawString);
  assert.equal(redacted.includes('eyJhbGciOiJSUzI1NiJ9'), false);
  assert.equal(redacted.includes('secret123'), false);
  assert.ok(redacted.includes('Bearer [REDACTED]'));

  const noisyError: Error & { config?: unknown } = new Error(
    'Request failed with Bearer my_secret_token_99',
  );
  noisyError.config = { headers: { Authorization: 'Bearer top_secret' } };
  const safeErr = formatSafeError(noisyError);
  assert.equal(safeErr.message.includes('my_secret_token_99'), false);
  assert.equal((safeErr as unknown as { config?: unknown }).config, undefined);

  const meta = sanitizeLogMeta({
    token: 'raw-jwt',
    signedUploadUrl: 'https://storage.googleapis.com/signed',
    extractedText: 'Sensitive lease contents',
    documentId: 'doc-123',
  }) as Record<string, unknown>;
  assert.equal(meta.token, '[REDACTED]');
  assert.equal(meta.signedUploadUrl, '[REDACTED]');
  assert.equal(meta.extractedText, '[REDACTED]');
  assert.equal(meta.documentId, 'doc-123');
});

test('Reliability - DocumentService lazily recovers extractedText from StorageService for Q&A and Compare', async () => {
  const firestoreService = new FirestoreService();
  const storageService = new StorageService();
  const sampleText =
    'RESIDENTIAL LEASE AGREEMENT\nSection 1. Monthly Rent is $2,400 due on the 1st day of each month.\nSection 2. 60 days notice is required before moving out.';

  storageService.downloadFileBuffer = async () => Buffer.from(sampleText, 'utf-8');

  const docService = new DocumentService(
    storageService,
    new ExtractionService(),
    firestoreService,
    new AIService(),
  );

  // Persist metadata ONLY (no extractedText cached in memory)
  await firestoreService.createDocument({
    id: 'doc-recover-1',
    userId: 'user-owner',
    filename: 'Lease_1.txt',
    contentType: 'text/plain',
    size: sampleText.length,
    uploadDate: new Date(),
    processingStatus: ProcessingStatus.COMPLETE,
    storagePath: 'users/user-owner/documents/doc-recover-1/original',
  });

  await firestoreService.createDocument({
    id: 'doc-recover-2',
    userId: 'user-owner',
    filename: 'Lease_2.txt',
    contentType: 'text/plain',
    size: sampleText.length,
    uploadDate: new Date(),
    processingStatus: ProcessingStatus.COMPLETE,
    storagePath: 'users/user-owner/documents/doc-recover-2/original',
  });

  const qa = await docService.askDocumentQuestion('doc-recover-1', 'user-owner', 'What is the monthly rent?');
  assert.equal(qa.isFallback, true);
  assert.equal(qa.analysisMode, 'fallback');
  assert.equal(qa.modelName, 'rule-based-grounded-fallback');
  assert.ok(
    qa.answer.includes('$2,400') ||
      qa.sources.some((s: { text: string }) => s.text.includes('2,400')),
  );

  const cmp = await docService.compareDocuments('doc-recover-1', 'doc-recover-2', 'user-owner');
  assert.equal(cmp.results.isFallback, true);
  assert.equal(cmp.results.analysisMode, 'fallback');
  assert.equal(cmp.results.modelName, 'rule-based-grounded-fallback');
});

test('AI Audit - AIService explicitly flags fallback outputs and non-billing service status on synthetic lease sample', async () => {
  const prevKey = process.env.EXTRACTED_TEXT_ENCRYPTION_KEY;
  process.env.EXTRACTED_TEXT_ENCRYPTION_KEY = Buffer.alloc(32, 0x42).toString('base64');
  try {
    const samplePath = path.resolve(
      __dirname,
      '../../frontend/public/samples/sample-lease-agreement.txt',
    );
    const sampleContent = fs.readFileSync(samplePath, 'utf-8');

    const docService = new DocumentService();
    assert.ok(sharedDocumentService instanceof DocumentService);

    const uploadInit = await docService.initiateUpload('user-sample', {
      filename: 'sample-lease-agreement.txt',
      contentType: 'text/plain',
      size: Buffer.byteLength(sampleContent, 'utf-8'),
    });

    const processed = await docService.confirmAndProcessUpload(
      uploadInit.documentId,
      'user-sample',
      Buffer.from(sampleContent, 'utf-8'),
    );
    assert.equal(processed.processingStatus, ProcessingStatus.COMPLETE);

    const analysis = await docService.analyzeDocument(uploadInit.documentId, 'user-sample');
    assert.equal(analysis.modelName, 'rule-based-grounded-fallback');
    assert.equal(analysis.isFallback, true);
    assert.equal(analysis.analysisMode, 'fallback');
    assert.ok(analysis.results.clauses.length > 0);

    const explanation = await docService.explainClause(
      uploadInit.documentId,
      'user-sample',
      'Security Deposit',
    );
    assert.equal(explanation.isFallback, true);
    assert.equal(explanation.analysisMode, 'fallback');

    const aiStatus = new AIService().getServiceStatus();
    assert.equal(aiStatus.provider, 'rule-based-fallback');
    assert.equal(aiStatus.sdkPackage, 'built-in');
    assert.equal(aiStatus.sdkDeprecated, false);
  } finally {
    if (prevKey === undefined) delete process.env.EXTRACTED_TEXT_ENCRYPTION_KEY;
    else process.env.EXTRACTED_TEXT_ENCRYPTION_KEY = prevKey;
  }
});

test('Frontend Filters & Settings - filter mapping aligns with ProcessingStatus and fake account deletion is removed', () => {
  assert.equal(matchesDocumentFilter(ProcessingStatus.COMPLETE, 'analyzed'), true);
  assert.equal(matchesDocumentFilter(ProcessingStatus.ANALYSIS, 'processing'), true);
  assert.equal(matchesDocumentFilter(ProcessingStatus.EXTRACTING, 'processing'), true);
  assert.equal(matchesDocumentFilter(ProcessingStatus.VALIDATING, 'processing'), true);
  assert.equal(matchesDocumentFilter(ProcessingStatus.UPLOADING, 'uploading'), true);
  assert.equal(matchesDocumentFilter(ProcessingStatus.FAILED, 'failed'), true);
  assert.equal(matchesDocumentFilter(ProcessingStatus.COMPLETE, 'processing'), false);

  const settingsSrc = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/src/app/settings/page.tsx'),
    'utf-8',
  );
  const settingsViewSrc = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/src/components/verdant/SettingsView.tsx'),
    'utf-8',
  );
  assert.equal(settingsSrc.includes('Delete Permanently'), false);
  assert.equal(settingsViewSrc.includes('Delete Permanently'), false);
  assert.equal(settingsViewSrc.includes('Self-service full-account deletion'), true);

  const rulesSrc = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
  assert.ok(rulesSrc.includes('allow read, write: if false;'));
  assert.ok(rulesSrc.includes('resource.data.userId == request.auth.uid'));
  assert.ok(rulesSrc.includes('allow create, update, delete: if false;'));
});
