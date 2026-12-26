import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import {
  AIService,
  STANDARD_LEGAL_DISCLAIMER,
} from '../../backend/src/services/aiService';
import { createConfiguredAIProvider } from '../../backend/src/services/ai/providerFactory';
import {
  classifyOllamaError,
  OllamaProvider,
  validateLoopbackOllamaUrl,
} from '../../backend/src/services/ai/ollamaProvider';
import { GoogleGenAIProvider } from '../../backend/src/services/ai/googleGenAIProvider';
import { DocumentService } from '../../backend/src/services/documentService';
import { FirestoreService } from '../../backend/src/services/firestoreService';
import { ExtractionService } from '../../backend/src/services/extractionService';
import { StorageService } from '../../backend/src/services/storageService';

const UNICODE_SYNTHETIC_LEASE = `RESIDENTIAL LEASE AGREEMENT — 合同条款 ⚖️
Section 1. Rent Payment. Tenant shall pay €2,400 per month on the 1st day of each calendar month.
Section 2. Security Deposit. A refundable deposit of €4,800 is due upon signing — café clauses excluded.
Section 3. Notice Period. Either party must give 60 days written notice before terminating this agreement.`;

const UNICODE_SYNTHETIC_LEASE_V2 = `RESIDENTIAL LEASE AGREEMENT — 合同条款 ⚖️
Section 1. Rent Payment. Tenant shall pay €2,650 per month on the 1st day of each calendar month.
Section 2. Security Deposit. A refundable deposit of €4,800 is due upon signing — café clauses excluded.
Section 3. Notice Period. Either party must give 30 days written notice before terminating this agreement.
Section 4. Pet Addendum. Approved pets require an additional €250 deposit.`;

async function withMockOllamaServer(
  handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => handler(req, Buffer.concat(chunks).toString('utf-8'), res));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('Phase 16 - AI_PROVIDER defaults safely to rule-based-fallback and never auto-selects paid vertex-ai', () => {
  // Empty env + VERTEX_AI_MODEL present MUST NOT select paid vertex-ai
  const defaultProvider = createConfiguredAIProvider({
    VERTEX_AI_MODEL: 'gemini-3.5-flash',
    GCP_PROJECT_ID: 'legalease-ai-78a55',
  });
  assert.equal(defaultProvider.getStatus().provider, 'rule-based-fallback');
  assert.equal(defaultProvider.getStatus().configured, false);
  assert.equal(defaultProvider.getStatus().runtimeStatus, 'fallback_only');

  // Unrecognized AI_PROVIDER defaults safely to rule-based-fallback
  const unknownProvider = createConfiguredAIProvider({
    AI_PROVIDER: 'some-unapproved-hosted-llm',
  });
  assert.equal(unknownProvider.getStatus().provider, 'rule-based-fallback');

  // Explicit ollama selection
  const ollamaProvider = createConfiguredAIProvider({
    AI_PROVIDER: 'ollama',
    OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
    OLLAMA_MODEL: 'qwen2.5:7b',
  });
  assert.equal(ollamaProvider.getStatus().provider, 'ollama');
  assert.equal(ollamaProvider.getStatus().modelName, 'qwen2.5:7b');
  assert.equal(ollamaProvider.getStatus().configured, true);

  // Explicit vertex-ai selection remains preserved (but inactive in NODE_ENV=test)
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const vertexProvider = createConfiguredAIProvider({
      AI_PROVIDER: 'vertex-ai',
      VERTEX_AI_MODEL: 'gemini-3.5-flash',
    });
    assert.ok(vertexProvider instanceof GoogleGenAIProvider);
    assert.equal(vertexProvider.getStatus().sdkPackage, '@google/genai');
    assert.equal(vertexProvider.getStatus().configured, false);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});

test('Phase 16 - SSRF guard allows loopback HTTP origins only and rejects all unsafe URLs', () => {
  assert.equal(validateLoopbackOllamaUrl('http://127.0.0.1:11434'), 'http://127.0.0.1:11434');
  assert.equal(validateLoopbackOllamaUrl('http://localhost:11434/'), 'http://localhost:11434');
  assert.equal(validateLoopbackOllamaUrl('http://[::1]:11434'), 'http://[::1]:11434');

  const blockedUrls = [
    '',
    'not-a-url',
    'https://127.0.0.1:11434',
    'file:///etc/passwd',
    'http://example.com:11434',
    'http://169.254.169.254/latest/meta-data',
    'http://0.0.0.0:11434',
    'http://192.168.1.50:11434',
    'http://10.0.0.2:11434',
    'http://user:pass@127.0.0.1:11434',
    'http://127.0.0.1:11434/api/evil',
    'http://127.0.0.1:11434?redirect=http://evil.example',
    'http://127.0.0.1:11434#fragment',
  ];

  for (const url of blockedUrls) {
    assert.throws(
      () => validateLoopbackOllamaUrl(url),
      /AIProviderError|OLLAMA_BASE_URL|SSRF|Invalid/,
      `Expected SSRF guard to reject URL: ${url}`,
    );
  }

  // Provider instantiated with non-loopback host stays unconfigured and sends zero requests
  let fetchCalled = false;
  const blockedProvider = new OllamaProvider({
    baseUrl: 'http://169.254.169.254',
    modelName: 'qwen2.5:7b',
    fetchImpl: (async () => {
      fetchCalled = true;
      throw new Error('must never be called');
    }) as typeof fetch,
  });
  assert.equal(blockedProvider.getStatus().configured, false);
  assert.equal(fetchCalled, false);
});

test('Phase 16 - Ollama loopback mock supports all 4 operations, Unicode legal text, and citation verification', async () => {
  await withMockOllamaServer(
    (req, body, res) => {
      assert.equal(req.url, '/api/chat');
      assert.equal(req.method, 'POST');
      const parsed = JSON.parse(body) as {
        model: string;
        stream: boolean;
        format: unknown;
        options: { num_ctx: number };
        messages: Array<{ role: string; content: string }>;
      };
      assert.equal(parsed.model, 'qwen2.5:7b');
      assert.equal(parsed.stream, false);
      assert.equal(parsed.options.num_ctx, 8192);
      assert.ok(parsed.format && typeof parsed.format === 'object');

      const userPrompt = parsed.messages.find((m) => m.role === 'user')?.content || '';
      let contentObj: Record<string, unknown>;

      if (userPrompt.includes('Compare Document A')) {
        contentObj = {
          summary: 'Rent increased from €2,400 to €2,650 and notice dropped to 30 days.',
          differences: [
            {
              id: 'diff_1',
              category: 'financial',
              changeType: 'modified',
              title: 'Monthly Rent',
              docAText: 'Tenant shall pay €2,400 per month',
              docBText: 'Tenant shall pay €2,650 per month',
              explanation: 'Rent rises by €250 per month.',
              riskImpact: 'medium',
            },
          ],
          addedCount: 0,
          removedCount: 0,
          modifiedCount: 1,
          nextSteps: ['Confirm updated rent schedule.'],
          disclaimer: 'TAMPERED',
        };
      } else if (userPrompt.includes('Explain the following clause')) {
        contentObj = {
          clauseName: 'Security Deposit',
          originalText: 'A refundable deposit of €4,800 is due upon signing — café clauses excluded.',
          plainExplanation: 'You pay €4,800 upfront as a refundable security deposit.',
          whyItMatters: 'The return timeline is not stated in this excerpt.',
          whatToClarify: ['Ask when the deposit is refunded after move-out.'],
          disclaimer: 'TAMPERED',
        };
      } else if (userPrompt.includes('<user_question>')) {
        contentObj = {
          answer: 'Monthly rent is €2,400 due on the 1st of each calendar month.',
          confidence: 'highly confident',
          isNotPresent: false,
          sources: [
            {
              text: 'Tenant shall pay €2,400 per month on the 1st day of each calendar month.',
              section: 'Section 1',
              page: 1,
            },
          ],
          disclaimer: 'TAMPERED',
        };
      } else {
        contentObj = {
          summary: 'Lease agreement — 合同条款 ⚖️ with €2,400 monthly rent.',
          clauses: [
            {
              id: 'cl_1',
              name: 'Rent Payment',
              description: 'Monthly rent obligation in euros.',
              originalText: 'Tenant shall pay €2,400 per month on the 1st day of each calendar month.',
              page: 1,
              section: 'Section 1',
              riskLevel: 'medium',
              whyAttention: 'Creates recurring financial obligation.',
            },
          ],
          obligations: [{ id: 'ob_1', party: 'Tenant', duty: 'Pay €2,400 monthly', page: 1 }],
          importantDates: [{ id: 'dt_1', date: '1st of each month', description: 'Rent due date' }],
          risks: [
            {
              id: 'rk_1',
              clauseName: 'Notice Period',
              description: '60 days written notice required.',
              riskLevel: 'medium',
              whyAttention: 'Missing notice deadlines may extend obligations.',
              suggestedQuestion: 'How must written notice be delivered?',
            },
          ],
          guidance: {
            nextSteps: ['Verify refund terms in writing.'],
            lawyerQuestions: ['When must the deposit be returned?'],
            clarifications: ['Confirm acceptable payment methods.'],
          },
          grounded: true,
          disclaimer: 'TAMPERED',
        };
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: 'qwen2.5:7b',
          message: { role: 'assistant', content: JSON.stringify(contentObj) },
          prompt_eval_count: 210,
          eval_count: 145,
          done_reason: 'stop',
        }),
      );
    },
    async (baseUrl) => {
      const provider = new OllamaProvider({
        baseUrl,
        modelName: 'qwen2.5:7b',
        numCtx: 8192,
        retryDelayMs: 0,
      });
      const ai = new AIService(provider);

      const analysis = await ai.analyzeDocument(
        'doc_oll_1',
        'user_a',
        UNICODE_SYNTHETIC_LEASE,
        'lease_unicode.txt',
        { maxPages: 1 },
      );
      assert.equal(analysis.analysisMode, 'ai');
      assert.equal(analysis.isFallback, false);
      assert.equal(analysis.providerStatus, 'ok');
      assert.equal(analysis.modelName, 'ollama:qwen2.5:7b');
      assert.equal(analysis.results.disclaimer, STANDARD_LEGAL_DISCLAIMER);
      assert.equal(analysis.results.clauses[0].citationVerified, true);
      assert.equal(analysis.results.summary.includes('合同条款'), true);
      assert.equal(analysis.promptTokens, 210);
      assert.equal(analysis.candidateTokens, 145);

      const qa = await ai.askQuestion(
        UNICODE_SYNTHETIC_LEASE,
        'What is the monthly rent?',
        'lease_unicode.txt',
        { maxPages: 1 },
      );
      assert.equal(qa.analysisMode, 'ai');
      assert.equal(qa.sources[0].citationVerified, true);
      assert.equal(qa.disclaimer, STANDARD_LEGAL_DISCLAIMER);

      const cmp = await ai.compareDocuments(
        UNICODE_SYNTHETIC_LEASE,
        'v1.txt',
        UNICODE_SYNTHETIC_LEASE_V2,
        'v2.txt',
      );
      assert.equal(cmp.analysisMode, 'ai');
      assert.equal(cmp.modifiedCount, 1);
      assert.equal(cmp.differences[0].docACitationVerified, true);
      assert.equal(cmp.differences[0].docBCitationVerified, true);

      const explain = await ai.explainClause(
        'Security Deposit',
        'A refundable deposit of €4,800 is due upon signing — café clauses excluded.',
      );
      assert.equal(explain.analysisMode, 'ai');
      assert.equal(explain.citationVerified, true);
      assert.equal(explain.disclaimer, STANDARD_LEGAL_DISCLAIMER);
    },
  );
});

test('Phase 16 - Ollama malformed output, oversized body, redirect, timeout, OOM, missing model, and ungrounded citations fall back honestly', async () => {
  // 1. Malformed envelope, invalid inner JSON, empty content, oversized response
  for (const rawResponse of [
    'not-json-envelope',
    JSON.stringify({ model: 'qwen2.5:7b', message: { content: 'not json at all' } }),
    JSON.stringify({ model: 'qwen2.5:7b', message: { content: '' } }),
    JSON.stringify({ model: 'qwen2.5:7b', message: { content: JSON.stringify({ summary: 'x'.repeat(100_005) }) } }),
  ]) {
    await withMockOllamaServer(
      (_req, _body, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(rawResponse);
      },
      async (baseUrl) => {
        const ai = new AIService(new OllamaProvider({ baseUrl, modelName: 'qwen2.5:7b', maxRetries: 0, retryDelayMs: 0 }));
        const res = await ai.analyzeDocument('doc_bad', 'u1', UNICODE_SYNTHETIC_LEASE);
        assert.equal(res.isFallback, true);
        assert.equal(res.analysisMode, 'fallback');
        assert.equal(res.providerStatus, 'invalid_response');
        assert.equal(res.results.disclaimer, STANDARD_LEGAL_DISCLAIMER);
      },
    );
  }

  // 2. Redirect response blocked (redirect: 'error') -> provider_unavailable
  await withMockOllamaServer(
    (_req, _body, res) => {
      res.writeHead(302, { Location: 'http://example.com/steal-doc' });
      res.end();
    },
    async (baseUrl) => {
      const ai = new AIService(new OllamaProvider({ baseUrl, modelName: 'qwen2.5:7b', maxRetries: 0, retryDelayMs: 0 }));
      const res = await ai.analyzeDocument('doc_redir', 'u1', UNICODE_SYNTHETIC_LEASE);
      assert.equal(res.isFallback, true);
      assert.equal(res.providerStatus, 'provider_unavailable');
    },
  );

  // 3. Timeout triggers honest fallback
  await withMockOllamaServer(
    (_req, _body, res) => {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: { content: '{"summary":"too late"}' } }));
        }
      }, 250);
    },
    async (baseUrl) => {
      await assert.rejects(
        () =>
          new OllamaProvider({
            baseUrl,
            modelName: 'qwen2.5:7b',
            maxRetries: 0,
            retryDelayMs: 0,
          }).generateStructuredJson({
            operation: 'qa',
            systemInstruction: 'sys',
            userContent: 'hi',
            timeoutMs: 30,
          }),
        (err: Error) => err.name === 'AIProviderError' && err.message.includes('timed out'),
      );
    },
  );

  // 4. Insufficient memory (OOM) & missing model fail over without retry
  let oomCalls = 0;
  await withMockOllamaServer(
    (_req, _body, res) => {
      oomCalls += 1;
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'model requires more system memory (5.8 GiB) than is available' }));
    },
    async (baseUrl) => {
      const ai = new AIService(new OllamaProvider({ baseUrl, modelName: 'qwen2.5:7b', maxRetries: 2, retryDelayMs: 0 }));
      const res = await ai.analyzeDocument('doc_oom', 'u1', UNICODE_SYNTHETIC_LEASE);
      assert.equal(oomCalls, 1);
      assert.equal(res.isFallback, true);
      assert.equal(res.providerStatus, 'provider_unavailable');
    },
  );

  await withMockOllamaServer(
    (_req, _body, res) => {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: "model 'qwen2.5:7b' not found, try pulling it first" }));
    },
    async (baseUrl) => {
      const ai = new AIService(new OllamaProvider({ baseUrl, modelName: 'qwen2.5:7b', maxRetries: 2, retryDelayMs: 0 }));
      const res = await ai.analyzeDocument('doc_404', 'u1', UNICODE_SYNTHETIC_LEASE);
      assert.equal(res.isFallback, true);
      assert.equal(res.providerStatus, 'unsupported_model');
    },
  );

  // 5. Fabricated quotes & invalid page numbers are never marked verified
  await withMockOllamaServer(
    (_req, _body, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: 'qwen2.5:7b',
          message: {
            content: JSON.stringify({
              summary: 'Summary containing fabricated quote.',
              clauses: [
                {
                  id: 'c_fake',
                  name: 'Penalty',
                  description: 'Invented fee.',
                  originalText: 'Tenant must pay $99,999 penalty tomorrow morning.',
                  page: 99,
                  riskLevel: 'high',
                },
              ],
              grounded: true,
            }),
          },
        }),
      );
    },
    async (baseUrl) => {
      const ai = new AIService(new OllamaProvider({ baseUrl, modelName: 'qwen2.5:7b', maxRetries: 0, retryDelayMs: 0 }));
      const res = await ai.analyzeDocument('doc_ungrounded', 'u1', UNICODE_SYNTHETIC_LEASE, 'lease.txt', {
        maxPages: 1,
      });
      assert.equal(res.results.grounded, false);
      assert.equal(res.results.unverifiedCitationsCount, 1);
      assert.equal(res.results.clauses[0].citationVerified, false);
      assert.equal(res.results.clauses[0].page, undefined);
    },
  );

  // 6. classifyOllamaError handles ECONNREFUSED without retry
  const refused = classifyOllamaError(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:11434'), { code: 'ECONNREFUSED' }));
  assert.equal(refused.kind, 'provider_unavailable');
  assert.equal(refused.retryable, false);
});

test('Phase 16 - DocumentService preserves cross-user isolation with local Ollama provider', async () => {
  const prevKey = process.env.EXTRACTED_TEXT_ENCRYPTION_KEY;
  process.env.EXTRACTED_TEXT_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  let providerHits = 0;

  try {
    await withMockOllamaServer(
      (_req, _body, res) => {
        providerHits += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            model: 'qwen2.5:7b',
            message: { content: JSON.stringify({ summary: 'Authorized owner analysis.' }) },
          }),
        );
      },
      async (baseUrl) => {
        const fsService = new FirestoreService();
        const ai = new AIService(new OllamaProvider({ baseUrl, modelName: 'qwen2.5:7b', maxRetries: 0, retryDelayMs: 0 }));
        const docService = new DocumentService(new StorageService(), new ExtractionService(), fsService, ai);

        const init = await docService.initiateUpload('owner_alice', {
          filename: 'alice_lease.txt',
          contentType: 'text/plain',
          size: Buffer.byteLength(UNICODE_SYNTHETIC_LEASE, 'utf-8'),
        });
        await docService.confirmAndProcessUpload(
          init.documentId,
          'owner_alice',
          Buffer.from(UNICODE_SYNTHETIC_LEASE, 'utf-8'),
        );

        // Unauthorized user MUST be denied before any local Ollama call happens
        await assert.rejects(
          () => docService.analyzeDocument(init.documentId, 'intruder_bob'),
          /Access denied/,
        );
        assert.equal(providerHits, 0);

        const ownerAnalysis = await docService.analyzeDocument(init.documentId, 'owner_alice');
        assert.equal(ownerAnalysis.analysisMode, 'ai');
        assert.equal(ownerAnalysis.modelName, 'ollama:qwen2.5:7b');
        assert.equal(providerHits, 1);
      },
    );
  } finally {
    if (prevKey === undefined) delete process.env.EXTRACTED_TEXT_ENCRYPTION_KEY;
    else process.env.EXTRACTED_TEXT_ENCRYPTION_KEY = prevKey;
  }
});
