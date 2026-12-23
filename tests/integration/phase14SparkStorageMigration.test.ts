import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import express, { type Request, type Response } from 'express';
import documentsRouter from '../../backend/src/handlers/documents';
import {
  healthCheckHandler,
  metricsHandler,
  readinessCheckHandler,
  type HealthCheckResponse,
  type MetricsResponse,
} from '../../backend/src/handlers/observability';
import { DocumentService } from '../../backend/src/services/documentService';
import { ExtractionService, inspectDocxZipSafety } from '../../backend/src/services/extractionService';
import { FirestoreService } from '../../backend/src/services/firestoreService';
import { StorageService } from '../../backend/src/services/storageService';
import { splitTextByUtf8Bytes } from '../../backend/src/utils/textChunking';
import {
  buildChunkAad,
  decryptTextChunk,
  encryptTextChunk,
  parseEncryptionKey,
  resolveEncryptionKeyring,
} from '../../backend/src/utils/textEncryption';
import { sanitizeLogMeta } from '../../backend/src/utils/logging';
import { ProcessingStatus } from '../../shared/types';

const TEST_KEY_V1 = randomBytes(32).toString('base64');
const TEST_KEY_V2 = randomBytes(32).toString('hex');

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void): Promise<void> {
  const prev = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(vars)) {
    prev.set(k, process.env[k]);
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve(fn()).finally(() => {
    for (const [k, v] of prev.entries()) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

function createMockRes<T>() {
  let statusCode = 0;
  let body: T | null = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return {
        json(payload: T) {
          body = payload;
        },
      };
    },
  } as unknown as Response;
  return { res, getStatus: () => statusCode, getBody: () => body };
}

class FailingStorageService extends StorageService {
  public calls = 0;
  override async generateSignedUploadUrl(): Promise<{ signedUrl: string; storagePath: string }> {
    this.calls += 1;
    throw new Error('GCS must never be called in firestore_text_only mode');
  }
  override async uploadFileBuffer(): Promise<void> {
    this.calls += 1;
    throw new Error('GCS must never be called in firestore_text_only mode');
  }
  override async downloadFileBuffer(): Promise<Buffer> {
    this.calls += 1;
    throw new Error('GCS must never be called in firestore_text_only mode');
  }
  override async deleteStorageFile(): Promise<void> {
    this.calls += 1;
    throw new Error('GCS must never be called in firestore_text_only mode');
  }
}

function buildSyntheticZipCentralDirBomb(options: {
  entryCount: number;
  uncompressedSizePerEntry: number;
  compressedSizePerEntry: number;
}): Buffer {
  const nameBuf = Buffer.from('word/document.xml', 'utf-8');
  const centralParts: Buffer[] = [];
  for (let i = 0; i < options.entryCount; i++) {
    const entry = Buffer.alloc(46 + nameBuf.length);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(8, 10); // deflate
    entry.writeUInt32LE(options.compressedSizePerEntry, 20);
    entry.writeUInt32LE(options.uncompressedSizePerEntry, 24);
    entry.writeUInt16LE(nameBuf.length, 28);
    nameBuf.copy(entry, 46);
    centralParts.push(entry);
  }
  const central = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(options.entryCount, 8);
  eocd.writeUInt16LE(options.entryCount, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(0, 16);
  return Buffer.concat([central, eocd]);
}

function requestJsonOrRaw(
  server: http.Server,
  opts: {
    method: string;
    path: string;
    headers?: Record<string, string>;
    body?: Buffer | string;
  },
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      reject(new Error('Server not bound to TCP port'));
      return;
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        method: opts.method,
        path: opts.path,
        headers: opts.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf-8');
          resolve({
            status: res.statusCode || 0,
            json: JSON.parse(text) as Record<string, unknown>,
          });
        });
      },
    );
    req.on('error', reject);
    if (opts.body !== undefined) {
      req.write(opts.body);
    }
    req.end();
  });
}

test('Phase 14 - AES-256-GCM encryption: unique IV, AAD tampering rejection, missing key fail-closed, and key rotation', () => {
  // Missing / malformed keys fail closed without leaking secret material
  const badKey = 'not-a-valid-secret-key-value';
  assert.throws(
    () => parseEncryptionKey(undefined),
    (err: Error) => err.message.includes('encryption_config_error'),
  );
  assert.throws(
    () => parseEncryptionKey(badKey),
    (err: Error) =>
      err.message.includes('encryption_config_error') && !err.message.includes(badKey),
  );
  assert.throws(
    () => parseEncryptionKey(Buffer.alloc(16, 1).toString('base64')),
    (err: Error) => err.message.includes('32 bytes'),
  );

  // Unique 96-bit IV per encryption operation + AAD binding
  const keyringV1 = resolveEncryptionKeyring({
    EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V1,
    EXTRACTED_TEXT_ENCRYPTION_KEY_ID: 'v1',
  });
  const aad = buildChunkAad('user_a', 'doc_1', 0);
  const env1 = encryptTextChunk('Confidential indemnity clause.', {
    key: keyringV1.primaryKey,
    keyId: 'v1',
    aad,
  });
  const env2 = encryptTextChunk('Confidential indemnity clause.', {
    key: keyringV1.primaryKey,
    keyId: 'v1',
    aad,
  });

  assert.notEqual(env1.iv, env2.iv);
  assert.notEqual(env1.ciphertext, env2.ciphertext);
  assert.equal(Buffer.from(env1.iv, 'base64').length, 12);
  assert.equal(Buffer.from(env1.authTag, 'base64').length, 16);
  assert.equal(
    decryptTextChunk(env1, { keyring: keyringV1, aad }),
    'Confidential indemnity clause.',
  );

  // Cross-user or cross-chunk AAD mismatch must fail authentication
  assert.throws(
    () =>
      decryptTextChunk(env1, {
        keyring: keyringV1,
        aad: buildChunkAad('user_b', 'doc_1', 0),
      }),
    /decryption_failed/,
  );
  assert.throws(
    () =>
      decryptTextChunk(env1, {
        keyring: keyringV1,
        aad: buildChunkAad('user_a', 'doc_1', 1),
      }),
    /decryption_failed/,
  );

  // Ciphertext bit flip must fail authentication
  const tamperedBuf = Buffer.from(env1.ciphertext, 'base64');
  tamperedBuf[0] ^= 0xff;
  assert.throws(
    () =>
      decryptTextChunk(
        { ...env1, ciphertext: tamperedBuf.toString('base64') },
        { keyring: keyringV1, aad },
      ),
    /decryption_failed/,
  );

  // Zero-downtime key rotation: v2 active + v1 in PREVIOUS_KEYS reads both
  const keyringV2 = resolveEncryptionKeyring({
    EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V2,
    EXTRACTED_TEXT_ENCRYPTION_KEY_ID: 'v2',
    EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ v1: TEST_KEY_V1 }),
  });
  assert.equal(
    decryptTextChunk(env1, { keyring: keyringV2, aad }),
    'Confidential indemnity clause.',
  );
  const envV2 = encryptTextChunk('Rotated contract text.', {
    key: keyringV2.primaryKey,
    keyId: 'v2',
    aad,
  });
  assert.equal(envV2.keyId, 'v2');
  assert.equal(decryptTextChunk(envV2, { keyring: keyringV2, aad }), 'Rotated contract text.');
});

test('Phase 14 - UTF-8 byte-aware chunking preserves multi-byte Unicode/emoji and rejects >1 MiB without truncating', () => {
  // 4-byte emoji + 3-byte CJK + 2-byte Latin accented text
  const pattern = 'Clause §1 合同 ⚖️ é ';
  const chunkLimit = 64; // force tight chunk splits across code points
  const sample = pattern.repeat(10);
  const result = splitTextByUtf8Bytes(sample, {
    maxChunkBytes: chunkLimit,
    maxTotalBytes: 10 * 1024,
  });

  assert.ok(result.chunks.length >= 3);
  for (const chunk of result.chunks) {
    assert.ok(chunk.byteLength <= chunkLimit);
    assert.equal(Buffer.byteLength(chunk.text, 'utf-8'), chunk.byteLength);
    // Ensure no unpaired UTF-16 surrogates (code points never split mid-emoji)
    assert.equal(chunk.text.includes('\uFFFD'), false);
    assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(chunk.text), false);
  }
  assert.equal(result.chunks.map((c) => c.text).join(''), sample);

  // Oversized 1 MiB + 1 byte (using multi-byte CJK so char count << 1M!) must throw, never truncate
  const cjkChar = '契'; // 3 UTF-8 bytes, 1 UTF-16 code unit
  const overOneMiB = cjkChar.repeat(Math.ceil((1024 * 1024 + 1) / 3));
  assert.ok(overOneMiB.length < 400_000, 'Expected fewer chars than 1M to prove UTF-8 byte checking');
  assert.throws(
    () => splitTextByUtf8Bytes(overOneMiB),
    (err: Error) => err.message.includes('extraction_limit_exceeded'),
  );
});

test('Phase 14 - DOCX ZIP bomb guard and extraction timeout reject hostile files safely', async () => {
  // >500 entries
  assert.throws(
    () =>
      inspectDocxZipSafety(
        buildSyntheticZipCentralDirBomb({
          entryCount: 501,
          uncompressedSizePerEntry: 100,
          compressedSizePerEntry: 100,
        }),
      ),
    /DOCX_LIMIT_EXCEEDED/,
  );

  // >25 MiB expanded size
  assert.throws(
    () =>
      inspectDocxZipSafety(
        buildSyntheticZipCentralDirBomb({
          entryCount: 2,
          uncompressedSizePerEntry: 15 * 1024 * 1024,
          compressedSizePerEntry: 100_000,
        }),
      ),
    /DOCX_LIMIT_EXCEEDED/,
  );

  // >100:1 compression ratio (>1 MiB expanded)
  assert.throws(
    () =>
      inspectDocxZipSafety(
        buildSyntheticZipCentralDirBomb({
          entryCount: 1,
          uncompressedSizePerEntry: 2 * 1024 * 1024,
          compressedSizePerEntry: 1024,
        }),
      ),
    /DOCX_LIMIT_EXCEEDED/,
  );

  // Extraction timeout guard
  const slowExtractor = new ExtractionService();
  slowExtractor.extractPdfText = async () =>
    new Promise((resolve) => setTimeout(() => resolve({ text: 'late', pageCount: 1 }), 250));
  await assert.rejects(
    () =>
      slowExtractor.extractText(Buffer.from('%PDF-1.4 synthetic'), 'application/pdf', {
        timeoutMs: 25,
      }),
    /extraction_timeout/,
  );
});

test('Phase 14 - Full Spark-tier flow: zero GCS calls, restart text recovery, cascade delete, and missing key fail-closed', async () => {
  await withEnv(
    {
      NODE_ENV: 'test',
      STORAGE_MODE: 'firestore_text_only',
      EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V1,
      EXTRACTED_TEXT_ENCRYPTION_KEY_ID: 'v1',
    },
    async () => {
      const storage = new FailingStorageService();
      const fsService = new FirestoreService();
      const docService = new DocumentService(storage, new ExtractionService(), fsService);
      const userId = 'spark_owner_1';
      const otherUser = 'spark_intruder_2';

      const secretPhrase = 'Monthly rent is $3,750 payable via ACH with 45 days notice.';
      const text = `RESIDENTIAL LEASE\n${secretPhrase}\nSecurity deposit equals $7,500.`;

      const init = await docService.initiateUpload(userId, {
        filename: 'spark_lease.txt',
        contentType: 'text/plain',
        size: Buffer.byteLength(text, 'utf-8'),
      });
      assert.equal(init.uploadMode, 'direct_binary');
      assert.equal(init.uploadUrl, `/api/documents/${init.documentId}/upload-binary`);
      assert.equal(init.signedUploadUrl, '');
      assert.equal(init.storagePath, '');
      assert.equal(storage.calls, 0);

      // Direct buffer processing without GCS
      const processed = await docService.confirmAndProcessUpload(
        init.documentId,
        userId,
        Buffer.from(text, 'utf-8'),
      );
      assert.equal(processed.processingStatus, ProcessingStatus.COMPLETE);
      assert.equal(processed.textEncoding, 'aes-256-gcm');
      assert.equal(processed.textChunkCount, 1);
      assert.equal(processed.keyId, 'v1');
      assert.equal(storage.calls, 0);

      // Simulated backend restart: fresh DocumentService instance with empty RAM cache
      docService.clearExtractedCacheForTests();
      const restartedService = new DocumentService(storage, new ExtractionService(), fsService);

      // Cross-user read & decrypt must fail
      await assert.rejects(
        () => fsService.getDecryptedExtractedText(init.documentId, otherUser, 1),
        /Access denied/,
      );
      await assert.rejects(
        () => restartedService.askDocumentQuestion(init.documentId, otherUser, 'What is rent?'),
        /Access denied/,
      );

      // Owner Q&A, Analysis, Explain Clause all recover decrypted text transparently
      const qa = await restartedService.askDocumentQuestion(
        init.documentId,
        userId,
        'What is the monthly rent?',
      );
      assert.ok(qa.answer.includes('3,750') || qa.sources.some((s) => s.text.includes('3,750')));
      const analysis = await restartedService.analyzeDocument(init.documentId, userId);
      assert.equal(analysis.status, 'complete');
      const explain = await restartedService.explainClause(
        init.documentId,
        userId,
        'Security Deposit',
      );
      assert.ok(explain.plainExplanation.length > 0);
      assert.equal(storage.calls, 0);

      // Incomplete chunk count mismatch throws instead of silently returning partial text
      await assert.rejects(
        () => fsService.getDecryptedExtractedText(init.documentId, userId, 2),
        /incomplete_text_chunks/,
      );

      // Cascading delete clears encrypted chunks + derived records without touching GCS
      await restartedService.deleteDocument(init.documentId, userId);
      assert.equal(storage.calls, 0);
      assert.equal(await fsService.getDecryptedExtractedText(init.documentId, userId), null);
      assert.equal(await fsService.getAnalysisByDocumentId(init.documentId), null);
      assert.deepEqual(await fsService.getQASessionsByDocumentId(init.documentId, userId), []);

      // Fail closed when encryption key is removed
      delete process.env.EXTRACTED_TEXT_ENCRYPTION_KEY;
      await assert.rejects(
        () =>
          restartedService.initiateUpload(userId, {
            filename: 'no_key.txt',
            contentType: 'text/plain',
            size: 10,
          }),
        /encryption_config_error/,
      );
    },
  );
});

test('Phase 14 - Concurrent uploads enforce MAX_DOCUMENTS_PER_USER quota strictly (50 succeed, 5 rejected)', async () => {
  await withEnv(
    {
      NODE_ENV: 'test',
      STORAGE_MODE: 'firestore_text_only',
      MAX_DOCUMENTS_PER_USER: '50',
      EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V1,
    },
    async () => {
      const fsService = new FirestoreService();
      const docService = new DocumentService(new FailingStorageService(), new ExtractionService(), fsService);
      const userId = 'quota_user_50';

      const attempts = Array.from({ length: 55 }, (_, i) =>
        docService.initiateUpload(userId, {
          filename: `doc_${i}.txt`,
          contentType: 'text/plain',
          size: 128,
        }),
      );
      const settled = await Promise.allSettled(attempts);
      const succeeded = settled.filter((s) => s.status === 'fulfilled');
      const rejected = settled.filter((s) => s.status === 'rejected') as PromiseRejectedResult[];

      assert.equal(succeeded.length, 50);
      assert.equal(rejected.length, 5);
      for (const rej of rejected) {
        assert.ok(String(rej.reason).includes('quota_exceeded'));
      }

      // Deleting 1 document frees 1 quota slot
      const firstId = (succeeded[0] as PromiseFulfilledResult<{ documentId: string }>).value
        .documentId;
      await docService.deleteDocument(firstId, userId);
      const replacement = await docService.initiateUpload(userId, {
        filename: 'replacement.txt',
        contentType: 'text/plain',
        size: 128,
      });
      assert.ok(replacement.documentId.startsWith('doc_'));
    },
  );
});

test('Phase 14 - Direct binary HTTP upload supports full 10 MB, strips extractedText, and preserves Base64 /confirm compatibility', async () => {
  await withEnv(
    {
      NODE_ENV: 'test',
      STORAGE_MODE: 'firestore_text_only',
      EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V1,
      EXTRACTED_TEXT_ENCRYPTION_KEY_ID: 'v1',
    },
    async () => {
      const app = express();
      app.use('/api/documents/:id/confirm', express.json({ limit: '14mb' }));
      app.use(express.json({ limit: '1mb' }));
      app.use('/api/documents', documentsRouter);

      const server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      try {
        const authHeaders = { Authorization: 'Bearer mock-token-http_spark_user' };

        // 1. Initiate upload via HTTP
        const initRes = await requestJsonOrRaw(server, {
          method: 'POST',
          path: '/api/documents/upload',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: 'large_10mb_contract.txt',
            contentType: 'text/plain',
            size: 10 * 1024 * 1024,
          }),
        });
        assert.equal(initRes.status, 202);
        const initData = initRes.json.data as Record<string, unknown>;
        const docId = String(initData.documentId);
        assert.equal(initData.uploadMode, 'direct_binary');

        // 2. Upload an exact 10 MB text/plain binary (padded spaces keep normalized text well under 1 MiB)
        const baseText = 'MASTER SERVICES AGREEMENT\nSection 1. Confidentiality applies for 3 years.\n';
        const tenMbBuffer = Buffer.alloc(10 * 1024 * 1024, 0x20);
        Buffer.from(baseText, 'utf-8').copy(tenMbBuffer, 0);

        const rawRes = await requestJsonOrRaw(server, {
          method: 'POST',
          path: `/api/documents/${docId}/upload-binary`,
          headers: {
            ...authHeaders,
            'Content-Type': 'text/plain',
            'Content-Length': String(tenMbBuffer.length),
          },
          body: tenMbBuffer,
        });
        assert.equal(rawRes.status, 200);
        const rawData = rawRes.json.data as Record<string, unknown>;
        assert.equal(rawData.processingStatus, ProcessingStatus.COMPLETE);
        assert.equal('extractedText' in rawData, false, 'HTTP response must never leak extractedText');

        // 3. GET document & list responses must never leak extractedText
        const getRes = await requestJsonOrRaw(server, {
          method: 'GET',
          path: `/api/documents/${docId}`,
          headers: authHeaders,
        });
        assert.equal(getRes.status, 200);
        assert.equal('extractedText' in (getRes.json.data as Record<string, unknown>), false);

        const listRes = await requestJsonOrRaw(server, {
          method: 'GET',
          path: '/api/documents',
          headers: authHeaders,
        });
        assert.equal(listRes.status, 200);
        const docs = listRes.json.data as Array<Record<string, unknown>>;
        assert.ok(docs.every((d) => !('extractedText' in d)));

        // 4. Backward-compatible Base64 /confirm endpoint still works
        const initB64 = await requestJsonOrRaw(server, {
          method: 'POST',
          path: '/api/documents/upload',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: 'legacy_b64.txt',
            contentType: 'text/plain',
            size: 64,
          }),
        });
        const b64DocId = String((initB64.json.data as Record<string, unknown>).documentId);
        const b64Res = await requestJsonOrRaw(server, {
          method: 'POST',
          path: `/api/documents/${b64DocId}/confirm`,
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileData: Buffer.from('Legacy Base64 confirm agreement text.').toString('base64'),
          }),
        });
        assert.equal(b64Res.status, 200);
        assert.equal('extractedText' in (b64Res.json.data as Record<string, unknown>), false);

        // Clean up both docs
        await requestJsonOrRaw(server, {
          method: 'DELETE',
          path: `/api/documents/${docId}`,
          headers: authHeaders,
        });
        await requestJsonOrRaw(server, {
          method: 'DELETE',
          path: `/api/documents/${b64DocId}`,
          headers: authHeaders,
        });
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    },
  );
});

test('Phase 14 - Observability reports cloudStorage disabled, checks encryption readiness, tracks daily usage, and redacts crypto secrets', async () => {
  await withEnv(
    {
      NODE_ENV: 'test',
      STORAGE_MODE: 'firestore_text_only',
      EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V1,
    },
    async () => {
      const healthMock = createMockRes<HealthCheckResponse>();
      await healthCheckHandler({} as Request, healthMock.res);
      const body = healthMock.getBody();
      assert.equal(body?.services.cloudStorage, 'disabled');
      assert.equal(body?.services.encryption, 'configured');

      // Missing encryption key reports encryption: not_configured & readiness 503
      delete process.env.EXTRACTED_TEXT_ENCRYPTION_KEY;
      const readyMock = createMockRes<HealthCheckResponse>();
      await readinessCheckHandler({} as Request, readyMock.res);
      assert.equal(readyMock.getStatus(), 503);
      assert.equal(readyMock.getBody()?.services.encryption, 'not_configured');

      // Metrics exposes daily Firestore usage counters
      const metricsMock = createMockRes<MetricsResponse>();
      await metricsHandler({} as Request, metricsMock.res);
      assert.equal(metricsMock.getStatus(), 200);
      assert.ok(metricsMock.getBody()?.metrics.firestoreDailyUsage?.dateUtc);
    },
  );

  // Sensitive log redaction scrubs encryption keys and encrypted envelope fields
  const sanitized = sanitizeLogMeta({
    EXTRACTED_TEXT_ENCRYPTION_KEY: 'top-secret-key',
    EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS: '{"v0":"old-secret"}',
    ciphertext: 'YWJj',
    authTag: 'ZGVm',
    iv: 'Z2hp',
    documentId: 'doc_safe',
  }) as Record<string, unknown>;
  assert.equal(sanitized.EXTRACTED_TEXT_ENCRYPTION_KEY, '[REDACTED]');
  assert.equal(sanitized.EXTRACTED_TEXT_ENCRYPTION_PREVIOUS_KEYS, '[REDACTED]');
  assert.equal(sanitized.ciphertext, '[REDACTED]');
  assert.equal(sanitized.authTag, '[REDACTED]');
  assert.equal(sanitized.iv, '[REDACTED]');
  assert.equal(sanitized.documentId, 'doc_safe');
});

test('Phase 14 - Stale extraction concurrency slot and retry safety work under load', async () => {
  await withEnv(
    {
      NODE_ENV: 'test',
      STORAGE_MODE: 'firestore_text_only',
      EXTRACTED_TEXT_ENCRYPTION_KEY: TEST_KEY_V1,
      MAX_CONCURRENT_EXTRACTIONS: '2',
    },
    async () => {
      let inFlight = 0;
      let maxObserved = 0;
      const slowExtractor = new ExtractionService();
      const origExtract = slowExtractor.extractText.bind(slowExtractor);
      slowExtractor.extractText = async (buf, ct, opts) => {
        inFlight += 1;
        maxObserved = Math.max(maxObserved, inFlight);
        await new Promise((r) => setTimeout(r, 40));
        try {
          return await origExtract(buf, ct, opts);
        } finally {
          inFlight -= 1;
        }
      };

      const fsService = new FirestoreService();
      const docService = new DocumentService(new FailingStorageService(), slowExtractor, fsService);
      const userId = 'concurrent_user';

      const inits = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          docService.initiateUpload(userId, {
            filename: `conc_${i}.txt`,
            contentType: 'text/plain',
            size: 64,
          }),
        ),
      );
      const results = await Promise.all(
        inits.map((init, i) =>
          docService.confirmAndProcessUpload(
            init.documentId,
            userId,
            Buffer.from(`Concurrent contract clause number ${i}.`),
          ),
        ),
      );

      assert.ok(results.every((r) => r.processingStatus === ProcessingStatus.COMPLETE));
      assert.ok(maxObserved <= 2, `Expected max concurrent extractions <= 2, got ${maxObserved}`);

      // Retry after missing buffer keeps document recoverable (not stuck failed)
      const missingInit = await docService.initiateUpload(userId, {
        filename: 'retry_me.txt',
        contentType: 'text/plain',
        size: 64,
      });
      await assert.rejects(
        () => docService.confirmAndProcessUpload(missingInit.documentId, userId),
        /Validation failed/,
      );
      const afterRetry = await docService.confirmAndProcessUpload(
        missingInit.documentId,
        userId,
        Buffer.from('Recovered upload content on retry.'),
      );
      assert.equal(afterRetry.processingStatus, ProcessingStatus.COMPLETE);
    },
  );
});
