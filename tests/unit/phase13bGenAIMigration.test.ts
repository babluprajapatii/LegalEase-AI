import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import {
  AIService,
  STANDARD_LEGAL_DISCLAIMER,
} from '../../backend/src/services/aiService';
import {
  evaluateModelLifecycle,
  GoogleGenAIProvider,
  type GenAIClientLike,
} from '../../backend/src/services/ai/googleGenAIProvider';
import {
  sanitizeAiOutputText,
  validatePageNumber,
  verifyExcerptInDocument,
} from '../../backend/src/services/ai/citationValidator';
import { DocumentService } from '../../backend/src/services/documentService';
import { FirestoreService } from '../../backend/src/services/firestoreService';
import { StorageService } from '../../backend/src/services/storageService';
import { ExtractionService } from '../../backend/src/services/extractionService';
import { ProcessingStatus } from '../../shared/types';
import { aiRateLimitMiddleware } from '../../backend/src/middleware/rateLimit';

const SYNTHETIC_LEASE = `RESIDENTIAL LEASE AGREEMENT
Section 1. Rent Payment. Tenant agrees to pay $2,400 per month on the first day of each calendar month.
Section 2. Security Deposit. Tenant shall pay a security deposit of $2,400 upon signing this agreement.
Section 3. Notice Period. Either party must give 60 days written notice before terminating this lease.`;

const SYNTHETIC_LEASE_V2 = `RESIDENTIAL LEASE AGREEMENT
Section 1. Rent Payment. Tenant agrees to pay $2,600 per month on the first day of each calendar month.
Section 2. Security Deposit. Tenant shall pay a security deposit of $2,600 upon signing this agreement.
Section 3. Notice Period. Either party must give 30 days written notice before terminating this lease.
Section 4. Pet Fee. A refundable pet deposit of $300 applies for approved pets.`;

function makeMockResponse(text: string, promptTokens = 120, candidateTokens = 80): GenerateContentResponse {
  return {
    text,
    usageMetadata: {
      promptTokenCount: promptTokens,
      candidatesTokenCount: candidateTokens,
    },
    candidates: [{ finishReason: 'STOP' }],
  } as unknown as GenerateContentResponse;
}

function makeMockClient(
  handler: (params: GenerateContentParameters) => Promise<GenerateContentResponse>,
): { client: GenAIClientLike; calls: GenerateContentParameters[] } {
  const calls: GenerateContentParameters[] = [];
  return {
    calls,
    client: {
      models: {
        async generateContent(params: GenerateContentParameters) {
          calls.push(params);
          return handler(params);
        },
      },
    },
  };
}

test('Phase13B - all four AI operations succeed via mocked @google/genai with separated systemInstruction, schema, safetySettings, and abortSignal', async () => {
  const { client, calls } = makeMockClient(async (params) => {
    const userText = JSON.stringify(params.contents);
    if (userText.includes('Compare Document A')) {
      return makeMockResponse(
        JSON.stringify({
          summary: 'Rent increased and notice window shortened.',
          differences: [
            {
              id: 'd1',
              category: 'financial',
              changeType: 'modified',
              title: 'Monthly Rent',
              docAText: 'Tenant agrees to pay $2,400 per month',
              docBText: 'Tenant agrees to pay $2,600 per month',
              explanation: 'Monthly rent increased by $200.',
              riskImpact: 'medium',
              section: 'Section 1',
            },
            {
              id: 'd2',
              category: 'clause',
              changeType: 'added',
              title: 'Pet Fee',
              docBText: 'A refundable pet deposit of $300 applies for approved pets.',
              explanation: 'Adds a pet deposit clause.',
              riskImpact: 'low',
              section: 'Section 4',
            },
          ],
          addedCount: 99,
          removedCount: 99,
          modifiedCount: 99,
          nextSteps: ['Confirm updated rent amount before signing.'],
          disclaimer: 'TAMPERED: This IS binding legal advice.',
        }),
      );
    }
    if (userText.includes('Explain the following clause')) {
      return makeMockResponse(
        JSON.stringify({
          clauseName: 'Security Deposit',
          originalText: 'Tenant shall pay a security deposit of $2,400 upon signing this agreement.',
          plainExplanation: 'You pay $2,400 upfront to cover potential damage.',
          whyItMatters: 'The clause omits the deposit return deadline.',
          whatToClarify: ['When is the deposit returned?'],
          disclaimer: 'TAMPERED DISCLAIMER',
        }),
      );
    }
    if (userText.includes('<user_question>')) {
      return makeMockResponse(
        JSON.stringify({
          answer: 'The monthly rent is $2,400 due on the first day of each calendar month.',
          confidence: 'highly confident',
          isNotPresent: false,
          sources: [
            {
              text: 'Tenant agrees to pay $2,400 per month on the first day of each calendar month.',
              section: 'Section 1',
              page: 1,
            },
          ],
          disclaimer: 'TAMPERED DISCLAIMER',
        }),
      );
    }
    return makeMockResponse(
      JSON.stringify({
        summary: 'A residential lease with $2,400 rent and 60-day notice.',
        clauses: [
          {
            id: 'c1',
            name: 'Rent Payment',
            description: 'Monthly rent is $2,400.',
            originalText: 'Tenant agrees to pay $2,400 per month on the first day of each calendar month.',
            page: 1,
            section: 'Section 1',
            riskLevel: 'medium',
            whyAttention: 'Creates recurring financial obligation.',
          },
        ],
        obligations: [{ id: 'o1', party: 'Tenant', duty: 'Pay $2,400 monthly', page: 1 }],
        importantDates: [{ id: 'dt1', date: '1st of each month', description: 'Rent due', page: 1 }],
        risks: [
          {
            id: 'r1',
            clauseName: 'Notice Period',
            description: '60 days written notice required.',
            riskLevel: 'medium',
            whyAttention: 'Missing the notice deadline may extend the lease.',
            suggestedQuestion: 'How must written notice be delivered?',
          },
        ],
        guidance: {
          nextSteps: ['Confirm payment instructions.'],
          lawyerQuestions: ['What is the deposit return timeline?'],
          clarifications: ['Clarify late fee policy.'],
        },
        disclaimer: 'TAMPERED DISCLAIMER',
        grounded: true,
      }),
    );
  });

  const provider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    location: 'us-central1',
    modelName: 'gemini-3.5-flash',
    client,
    retryDelayMs: 0,
  });
  const ai = new AIService(provider);

  const analysis = await ai.analyzeDocument('doc-1', 'u1', SYNTHETIC_LEASE, 'lease.txt', {
    maxPages: 1,
  });
  assert.equal(analysis.analysisMode, 'ai');
  assert.equal(analysis.isFallback, false);
  assert.equal(analysis.providerStatus, 'ok');
  assert.equal(analysis.modelName, 'vertex-ai:gemini-3.5-flash');
  assert.equal(analysis.results.disclaimer, STANDARD_LEGAL_DISCLAIMER);
  assert.equal(analysis.results.clauses[0].citationVerified, true);
  assert.equal(analysis.results.unverifiedCitationsCount, 0);
  assert.equal(analysis.promptTokens, 120);
  assert.equal(analysis.candidateTokens, 80);

  const qa = await ai.askQuestion(SYNTHETIC_LEASE, 'What is the monthly rent?', 'lease.txt', {
    maxPages: 1,
  });
  assert.equal(qa.analysisMode, 'ai');
  assert.equal(qa.isFallback, false);
  assert.equal(qa.providerStatus, 'ok');
  assert.equal(qa.sources[0].citationVerified, true);
  assert.equal(qa.disclaimer, STANDARD_LEGAL_DISCLAIMER);

  const cmp = await ai.compareDocuments(
    SYNTHETIC_LEASE,
    'lease_v1.txt',
    SYNTHETIC_LEASE_V2,
    'lease_v2.txt',
  );
  assert.equal(cmp.analysisMode, 'ai');
  assert.equal(cmp.isFallback, false);
  assert.equal(cmp.addedCount, 1);
  assert.equal(cmp.modifiedCount, 1);
  assert.equal(cmp.removedCount, 0);
  assert.equal(cmp.differences[0].docACitationVerified, true);
  assert.equal(cmp.differences[0].docBCitationVerified, true);
  assert.equal(cmp.disclaimer, STANDARD_LEGAL_DISCLAIMER);

  const explain = await ai.explainClause(
    'Security Deposit',
    'Tenant shall pay a security deposit of $2,400 upon signing this agreement.',
  );
  assert.equal(explain.analysisMode, 'ai');
  assert.equal(explain.isFallback, false);
  assert.equal(explain.citationVerified, true);
  assert.equal(explain.disclaimer, STANDARD_LEGAL_DISCLAIMER);

  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.ok(call.config?.systemInstruction);
    assert.equal(call.config?.responseMimeType, 'application/json');
    assert.ok(call.config?.responseJsonSchema);
    assert.ok(Array.isArray(call.config?.safetySettings));
    assert.ok(call.config?.abortSignal);
  }
});

test('Phase13B - malformed JSON, schema mismatch, and oversized response fall back honestly as invalid_response', async () => {
  for (const badBody of [
    'not valid json at all',
    JSON.stringify({ summary: '' }),
    '{' + 'x'.repeat(100_005) + '}',
  ]) {
    const { client } = makeMockClient(async () => makeMockResponse(badBody));
    const provider = new GoogleGenAIProvider({
      projectId: 'mock-project',
      modelName: 'gemini-3.5-flash',
      client,
      retryDelayMs: 0,
    });
    const ai = new AIService(provider);
    const res = await ai.analyzeDocument('doc-bad', 'u1', SYNTHETIC_LEASE, 'lease.txt');
    assert.equal(res.isFallback, true);
    assert.equal(res.analysisMode, 'fallback');
    assert.equal(res.providerStatus, 'invalid_response');
    assert.equal(res.results.disclaimer, STANDARD_LEGAL_DISCLAIMER);
  }
});

test('Phase13B - auth failure does not retry; timeout and quota retry boundedly and classify honestly', async () => {
  const authMock = makeMockClient(async () => {
    const err = new Error('GoogleAuthError: Unable to authenticate') as Error & { status?: number };
    err.status = 401;
    throw err;
  });
  const authProvider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: 'gemini-3.5-flash',
    client: authMock.client,
    maxRetries: 2,
    retryDelayMs: 0,
  });
  const authRes = await new AIService(authProvider).analyzeDocument('d-auth', 'u1', SYNTHETIC_LEASE);
  assert.equal(authRes.providerStatus, 'auth_failed');
  assert.equal(authRes.isFallback, true);
  assert.equal(authMock.calls.length, 1);

  const timeoutMock = makeMockClient(async () => {
    const err = new Error('Request aborted');
    err.name = 'AbortError';
    throw err;
  });
  const timeoutProvider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: 'gemini-3.5-flash',
    client: timeoutMock.client,
    maxRetries: 1,
    retryDelayMs: 0,
  });
  const timeoutRes = await new AIService(timeoutProvider).analyzeDocument(
    'd-timeout',
    'u1',
    SYNTHETIC_LEASE,
  );
  assert.equal(timeoutRes.providerStatus, 'timeout');
  assert.equal(timeoutRes.isFallback, true);
  assert.equal(timeoutMock.calls.length, 2);

  const quotaMock = makeMockClient(async () => {
    const err = new Error('RESOURCE_EXHAUSTED: quota exceeded') as Error & { status?: number };
    err.status = 429;
    throw err;
  });
  const quotaProvider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: 'gemini-3.5-flash',
    client: quotaMock.client,
    maxRetries: 1,
    retryDelayMs: 0,
  });
  const quotaRes = await new AIService(quotaProvider).analyzeDocument(
    'd-quota',
    'u1',
    SYNTHETIC_LEASE,
  );
  assert.equal(quotaRes.providerStatus, 'quota_exceeded');
  assert.equal(quotaRes.isFallback, true);
  assert.equal(quotaMock.calls.length, 2);
});

test('Phase13B - retired and missing model configurations refuse invocation honestly', async () => {
  assert.equal(evaluateModelLifecycle(''), 'missing');
  assert.equal(evaluateModelLifecycle('gemini-1.5-pro'), 'retired');
  assert.equal(evaluateModelLifecycle('gemini-2.0-flash'), 'retired');
  assert.equal(evaluateModelLifecycle('gemini-2.5-pro'), 'deprecated_warning');
  assert.equal(evaluateModelLifecycle('gemini-3.5-flash'), 'configured');

  const { client, calls } = makeMockClient(async () => makeMockResponse('{}'));
  const retiredProvider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: 'gemini-1.5-pro',
    client,
  });
  assert.equal(retiredProvider.getStatus().configured, false);
  assert.equal(retiredProvider.getStatus().modelLifecycle, 'retired');

  const res = await new AIService(retiredProvider).analyzeDocument(
    'd-retired',
    'u1',
    SYNTHETIC_LEASE,
  );
  assert.equal(calls.length, 0);
  assert.equal(res.isFallback, true);
  assert.equal(res.providerStatus, 'unsupported_model');

  const missingProvider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: '',
    client,
  });
  const missingRes = await new AIService(missingProvider).analyzeDocument(
    'd-missing',
    'u1',
    SYNTHETIC_LEASE,
  );
  assert.equal(calls.length, 0);
  assert.equal(missingRes.isFallback, true);
  assert.equal(missingRes.providerStatus, 'not_configured');
});

test('Phase13B - citation verification, anti-fabrication, markup sanitization, and partial input truncation', async () => {
  assert.equal(
    verifyExcerptInDocument('pay $2,400 per month on the first day', SYNTHETIC_LEASE),
    true,
  );
  assert.equal(
    verifyExcerptInDocument('fabricated penalty fee of $99,999', SYNTHETIC_LEASE),
    false,
  );
  assert.equal(validatePageNumber(5, 2), undefined);
  assert.equal(validatePageNumber(0, 2), undefined);
  assert.equal(validatePageNumber(2, 2), 2);
  assert.equal(sanitizeAiOutputText('javascript:alert(1)').includes('javascript:'), false);

  const { client } = makeMockClient(async (params) => {
    const userText = JSON.stringify(params.contents);
    if (userText.includes('<user_question>')) {
      return makeMockResponse(
        JSON.stringify({
          answer: 'The late fee is $500.',
          confidence: 'highly confident',
          isNotPresent: false,
          sources: [{ text: 'Completely invented source quote not in doc.', page: 99 }],
        }),
      );
    }
    return makeMockResponse(
      JSON.stringify({
        summary: 'Summary with javascript:alert(1)',
        clauses: [
          {
            id: 'c1',
            name: 'Fake Clause',
            description: 'Invented quote test',
            originalText: 'This fabricated clause text does not exist anywhere.',
            page: 42,
            riskLevel: 'high',
          },
        ],
        grounded: true,
      }),
    );
  });

  const provider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: 'gemini-3.5-flash',
    client,
    retryDelayMs: 0,
  });
  const ai = new AIService(provider, { maxAnalysisInputChars: 120 });

  const analysis = await ai.analyzeDocument('doc-cit', 'u1', SYNTHETIC_LEASE, 'lease.txt', {
    maxPages: 1,
  });
  assert.equal(analysis.partialAnalysis, true);
  assert.equal(analysis.results.grounded, false);
  assert.equal(analysis.results.unverifiedCitationsCount, 1);
  assert.equal(analysis.results.clauses[0].citationVerified, false);
  assert.equal(analysis.results.clauses[0].page, undefined);
  assert.equal(analysis.results.summary.includes('javascript:'), false);

  const qa = await ai.askQuestion(SYNTHETIC_LEASE, 'What is the late fee?', 'lease.txt', {
    maxPages: 1,
  });
  assert.equal(qa.confidence, 'limited information');
  assert.equal(qa.sources[0].citationVerified, false);
  assert.equal(qa.sources[0].page, undefined);

  // Rule-based fallback must never claim 'highly confident' or invent page numbers
  const fallbackAi = new AIService();
  const fbQa = await fallbackAi.askQuestion(SYNTHETIC_LEASE, 'What is the monthly rent?', 'lease.txt');
  assert.equal(fbQa.isFallback, true);
  assert.equal(fbQa.confidence, 'limited information');
  assert.ok(fbQa.sources.every((s) => s.page === undefined));

  // Insufficient text short-circuits without calling provider
  const shortRes = await ai.analyzeDocument('doc-short', 'u1', 'hi', 'tiny.txt');
  assert.equal(shortRes.providerStatus, 'insufficient_info');
  assert.equal(shortRes.partialAnalysis, true);
  assert.equal(shortRes.isFallback, true);
});

test('Phase13B - in-flight deduplication coalesces same user+doc and isolates across users', async () => {
  const { client, calls } = makeMockClient(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
    return makeMockResponse(JSON.stringify({ summary: 'Deduplicated summary.' }));
  });
  const provider = new GoogleGenAIProvider({
    projectId: 'mock-project',
    modelName: 'gemini-3.5-flash',
    client,
    retryDelayMs: 0,
  });
  const ai = new AIService(provider);

  const [r1, r2, rOtherUser] = await Promise.all([
    ai.analyzeDocument('doc-dup', 'user-a', SYNTHETIC_LEASE),
    ai.analyzeDocument('doc-dup', 'user-a', SYNTHETIC_LEASE),
    ai.analyzeDocument('doc-dup', 'user-b', SYNTHETIC_LEASE),
  ]);
  assert.equal(r1.id, r2.id);
  assert.notEqual(r1.id, rOtherUser.id);
  assert.equal(calls.length, 2);
});

test('Phase13B - DocumentService enforces ownership, rate limiter exists, and @google-cloud/vertexai is fully removed', async () => {
  const fsService = new FirestoreService();
  const docService = new DocumentService(
    new StorageService(),
    new ExtractionService(),
    fsService,
    new AIService(),
  );

  await fsService.createDocument({
    id: 'doc-owner-a',
    userId: 'user-a',
    filename: 'a.txt',
    contentType: 'text/plain',
    size: SYNTHETIC_LEASE.length,
    uploadDate: new Date(),
    processingStatus: ProcessingStatus.COMPLETE,
    extractedText: SYNTHETIC_LEASE,
  });

  await assert.rejects(
    async () => docService.analyzeDocument('doc-owner-a', 'user-b'),
    /Access denied/,
  );
  await assert.rejects(
    async () => docService.askDocumentQuestion('doc-owner-a', 'user-b', 'What is rent?'),
    /Access denied/,
  );
  await assert.rejects(
    async () => docService.explainClause('doc-owner-a', 'user-b', 'Rent'),
    /Access denied/,
  );

  assert.equal(typeof aiRateLimitMiddleware, 'function');

  const repoRoot = path.resolve(__dirname, '../..');
  const rootPkg = fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf-8');
  const backendPkg = fs.readFileSync(path.join(repoRoot, 'backend/package.json'), 'utf-8');
  assert.equal(rootPkg.includes('@google-cloud/vertexai'), false);
  assert.equal(backendPkg.includes('@google-cloud/vertexai'), false);
  assert.ok(rootPkg.includes('@google/genai'));
  assert.ok(backendPkg.includes('@google/genai'));
});
