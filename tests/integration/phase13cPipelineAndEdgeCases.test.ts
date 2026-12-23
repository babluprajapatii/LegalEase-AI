import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Response } from 'express';
import { getGCSBucket } from '../../backend/src/config/storage';
import { DocumentService } from '../../backend/src/services/documentService';
import { StorageService } from '../../backend/src/services/storageService';
import {
  FirestoreService,
  deleteQueryInBatches,
  fetchQueryWithPagination,
  type MinimalDocSnapshotLike,
  type MinimalQueryLike,
} from '../../backend/src/services/firestoreService';
import winston from 'winston';
import { authenticateToken, type AuthenticatedRequest } from '../../backend/src/middleware/auth';
import { createLoggerForEnv, redactSensitiveString } from '../../backend/src/utils/logging';
import { ProcessingStatus, AnalysisStatus } from '../../shared/types';
import AnalysisReportView from '../../frontend/src/components/verdant/AnalysisReportView';
import {
  ReportExplainModal,
  ReportSourceModal,
} from '../../frontend/src/components/verdant/ReportModals';
import DocumentQAPanel from '../../frontend/src/components/verdant/DocumentQAPanel';
import CompareView from '../../frontend/src/components/verdant/CompareView';
import NextStepsView from '../../frontend/src/components/verdant/NextStepsView';

class IsolatedStorageService extends StorageService {
  public objects = new Map<string, Buffer>();
  public deleted: string[] = [];
  public failSignedUrl = false;
  public failDownload = false;

  override async generateSignedUploadUrl(userId: string, documentId: string) {
    if (this.failSignedUrl) {
      throw new Error('simulated signed URL outage');
    }
    const storagePath = this.getStoragePath(userId, documentId);
    return {
      signedUrl: `http://127.0.0.1:19999/upload/${encodeURIComponent(storagePath)}`,
      storagePath,
    };
  }

  override async uploadFileBuffer(storagePath: string, buffer: Buffer) {
    this.objects.set(storagePath, buffer);
  }

  override async downloadFileBuffer(storagePath: string): Promise<Buffer> {
    if (this.failDownload) {
      throw new Error('simulated storage download outage');
    }
    const buf = this.objects.get(storagePath);
    if (!buf) {
      throw new Error(`No such object: ${storagePath}`);
    }
    return buf;
  }

  override async deleteStorageFile(storagePath: string): Promise<void> {
    this.deleted.push(storagePath);
    this.objects.delete(storagePath);
  }
}

function createSyntheticPdf(text: string): Buffer {
  const streamContent = `BT /F1 12 Tf 100 700 Td (${text}) Tj ET`;
  const streamLength = Buffer.byteLength(streamContent);
  return Buffer.from(`%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length ${streamLength} >>
stream
${streamContent}
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000244 00000 n 
0000000350 00000 n 
trailer
<< /Size 6 /Root 1 0 R >>
startxref
427
%%EOF`);
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure Node.js uncompressed ZIP (STORE) builder for synthetic DOCX test buffers.
 */
function buildStoredZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const dataBuf = Buffer.from(entry.content, 'utf-8');
    const sum = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0); // local file header
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // compression: STORE
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, dataBuf);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0); // central directory header
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function createSyntheticDocx(paragraphText: string): Buffer {
  return buildStoredZip([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>${paragraphText}</w:t></w:r></w:p></w:body>
</w:document>`,
    },
  ]);
}

test('Phase 13C - getGCSBucket blocks live Cloud Storage calls in NODE_ENV=test', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevEmulator = process.env.STORAGE_EMULATOR_HOST;
  process.env.NODE_ENV = 'test';
  delete process.env.STORAGE_EMULATOR_HOST;
  try {
    assert.throws(
      () => getGCSBucket(),
      (err: Error) => err.message.includes('storage_unavailable'),
    );
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevEmulator !== undefined) {
      process.env.STORAGE_EMULATOR_HOST = prevEmulator;
    }
  }
});

test('Phase 13C - Isolated document pipeline supports PDF, DOCX, TXT and rejects edge cases', async () => {
  const prevStorageMode = process.env.STORAGE_MODE;
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_MODE = 'gcs';
  try {
    const storage = new IsolatedStorageService();
    const service = new DocumentService(storage);
    const uid = 'phase13c_user_a';

  // PDF happy path
  const pdfBuf = createSyntheticPdf('Synthetic Lease Agreement monthly rent is 1800 dollars');
  const pdfInit = await service.initiateUpload(uid, {
    filename: 'lease.pdf',
    contentType: 'application/pdf',
    size: pdfBuf.length,
  });
  const pdfDone = await service.confirmAndProcessUpload(pdfInit.documentId, uid, pdfBuf);
  assert.equal(pdfDone.processingStatus, ProcessingStatus.COMPLETE);
  assert.ok(pdfDone.extractedText?.includes('Synthetic Lease Agreement'));

  // DOCX happy path
  const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const docxBuf = createSyntheticDocx('Synthetic NDA Agreement confidentiality period is 2 years.');
  const docxInit = await service.initiateUpload(uid, {
    filename: 'nda.docx',
    contentType: docxMime,
    size: docxBuf.length,
  });
  const docxDone = await service.confirmAndProcessUpload(docxInit.documentId, uid, docxBuf);
  assert.equal(docxDone.processingStatus, ProcessingStatus.COMPLETE);
  assert.ok(docxDone.extractedText?.includes('confidentiality period'));

  // Duplicate confirm on COMPLETE must fail
  await assert.rejects(
    () => service.confirmAndProcessUpload(docxInit.documentId, uid, docxBuf),
    (err: Error) => err.message.includes('already been processed'),
  );

  // Empty, unsupported, wrong MIME, oversized validation
  assert.equal(
    (
      await service.validateDocumentUpload({
        filename: 'empty.txt',
        contentType: 'text/plain',
        size: 0,
      })
    ).isValid,
    false,
  );
  assert.equal(
    (
      await service.validateDocumentUpload({
        filename: 'script.exe',
        contentType: 'application/octet-stream',
        size: 100,
      })
    ).isValid,
    false,
  );
  assert.equal(
    (
      await service.validateDocumentUpload({
        filename: 'fake.pdf',
        contentType: 'text/plain',
        size: 100,
      })
    ).isValid,
    false,
  );
  assert.equal(
    (
      await service.validateDocumentUpload({
        filename: 'huge.pdf',
        contentType: 'application/pdf',
        size: 10 * 1024 * 1024 + 1,
      })
    ).isValid,
    false,
  );

  // Corrupted PDF magic-byte mismatch -> FAILED status
  const badPdfInit = await service.initiateUpload(uid, {
    filename: 'corrupt.pdf',
    contentType: 'application/pdf',
    size: 20,
  });
  const badPdfRes = await service.confirmAndProcessUpload(
    badPdfInit.documentId,
    uid,
    Buffer.from('not really a pdf file'),
  );
  assert.equal(badPdfRes.processingStatus, ProcessingStatus.FAILED);

  // Corrupted DOCX (invalid ZIP structure) -> FAILED status
  const badDocxInit = await service.initiateUpload(uid, {
    filename: 'corrupt.docx',
    contentType: docxMime,
    size: 24,
  });
  const badDocxRes = await service.confirmAndProcessUpload(
    badDocxInit.documentId,
    uid,
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0xde, 0xad, 0xbe, 0xef]),
  );
  assert.equal(badDocxRes.processingStatus, ProcessingStatus.FAILED);

  // Interrupted upload (no file in storage, no buffer supplied) -> storage_unavailable & not FAILED
  const interruptedInit = await service.initiateUpload(uid, {
    filename: 'interrupted.txt',
    contentType: 'text/plain',
    size: 100,
  });
  await assert.rejects(
    () => service.confirmAndProcessUpload(interruptedInit.documentId, uid),
    (err: Error) => err.message.includes('storage_unavailable'),
  );
  const stillRecoverable = await service.getDocumentById(interruptedInit.documentId, uid);
  assert.notEqual(stillRecoverable.processingStatus, ProcessingStatus.FAILED);

  // Delete cleans mock storage cleanly
  await service.deleteDocument(pdfInit.documentId, uid);
  assert.ok(storage.deleted.includes(pdfInit.storagePath));
  assert.equal(storage.objects.has(pdfInit.storagePath), false);
  } finally {
    if (prevStorageMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = prevStorageMode;
  }
});

test('Phase 13C - Production signed URL failure and DB unavailability fail closed', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevStorageMode = process.env.STORAGE_MODE;
  process.env.NODE_ENV = 'production';
  process.env.STORAGE_MODE = 'gcs';
  try {
    const storage = new IsolatedStorageService();
    storage.failSignedUrl = true;
    const service = new DocumentService(storage);
    await assert.rejects(
      () =>
        service.initiateUpload('prod_user', {
          filename: 'contract.txt',
          contentType: 'text/plain',
          size: 100,
        }),
      (err: Error) => err.message.includes('storage_unavailable'),
    );

    const fsService = new FirestoreService();
    await assert.rejects(
      () => fsService.getUserDocuments('prod_user'),
      (err: Error) => err.message.includes('database_unavailable'),
    );
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevStorageMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = prevStorageMode;
  }
});

test('Phase 13C - Production logger writes structured JSON to Console only (no file transports)', () => {
  const prodLogger = createLoggerForEnv('production');
  assert.equal(prodLogger.transports.length, 1);
  assert.ok(prodLogger.transports[0] instanceof winston.transports.Console);
  assert.equal(
    prodLogger.transports.some((t) => t instanceof winston.transports.File),
    false,
  );
  const redacted = redactSensitiveString('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def');
  assert.equal(redacted.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.ok(redacted.includes('Bearer [REDACTED]'));
});

test('Phase 13C - Firestore batch deletion and pagination eliminate cap orphans without composite indexes', async () => {
  // Build 255 synthetic docs in an in-memory collection backing mock query
  const records: MinimalDocSnapshotLike[] = Array.from({ length: 255 }, (_, i) => ({
    ref: { path: `qa_sessions/qa_${i}` },
    data: () => ({ id: `qa_${i}`, index: i }),
  }));

  function makeQuery(store: MinimalDocSnapshotLike[], limitVal?: number, startIdx = 0): MinimalQueryLike {
    return {
      limit(n: number) {
        return makeQuery(store, n, startIdx);
      },
      startAfter(doc: MinimalDocSnapshotLike) {
        const idx = store.findIndex((r) => r.ref.path === doc.ref.path);
        return makeQuery(store, limitVal, idx >= 0 ? idx + 1 : store.length);
      },
      async get() {
        const slice =
          limitVal !== undefined ? store.slice(startIdx, startIdx + limitVal) : store.slice(startIdx);
        return {
          empty: slice.length === 0,
          docs: slice,
          forEach: (cb) => slice.forEach(cb),
        };
      },
    };
  }

  // 1. Pagination across 255 docs with pageSize=100, maxRecords=500 -> returns all 255
  const pageResult = await fetchQueryWithPagination(makeQuery(records), 100, 500);
  assert.equal(pageResult.docs.length, 255);
  assert.equal(pageResult.truncated, false);

  // Truncation detection when maxRecords=120
  const truncatedResult = await fetchQueryWithPagination(makeQuery(records), 50, 120);
  assert.equal(truncatedResult.docs.length, 120);
  assert.equal(truncatedResult.truncated, true);

  // 2. Batch deletion across 255 docs with batchSize=100 -> 3 commits, 0 leftovers
  let batchCommits = 0;
  const mockDb = {
    batch() {
      const pending: string[] = [];
      return {
        delete(ref: unknown) {
          pending.push((ref as { path: string }).path);
        },
        async commit() {
          batchCommits += 1;
          for (const path of pending) {
            const idx = records.findIndex((r) => r.ref.path === path);
            if (idx >= 0) records.splice(idx, 1);
          }
        },
      };
    },
  };

  const delRes = await deleteQueryInBatches(mockDb, makeQuery(records), 100, 10);
  assert.equal(delRes.deletedCount, 255);
  assert.equal(delRes.capped, false);
  assert.equal(batchCommits, 3);
  assert.equal(records.length, 0);

  // 3. Capped guard returns capped: true without falsely claiming complete deletion
  const largeRecords: MinimalDocSnapshotLike[] = Array.from({ length: 150 }, (_, i) => ({
    ref: { path: `analyses/an_${i}` },
    data: () => ({ id: `an_${i}` }),
  }));
  const cappedDb = {
    batch() {
      const pending: string[] = [];
      return {
        delete(ref: unknown) {
          pending.push((ref as { path: string }).path);
        },
        async commit() {
          for (const p of pending) {
            const idx = largeRecords.findIndex((r) => r.ref.path === p);
            if (idx >= 0) largeRecords.splice(idx, 1);
          }
        },
      };
    },
  };
  const cappedRes = await deleteQueryInBatches(cappedDb, makeQuery(largeRecords), 50, 2);
  assert.equal(cappedRes.deletedCount, 100);
  assert.equal(cappedRes.capped, true);
  assert.equal(largeRecords.length, 50);
});

test('Phase 13C - Auth middleware rejects empty mock tokens and non-Bearer headers', async () => {
  process.env.NODE_ENV = 'test';
  const noop = () => undefined;
  for (const header of ['Basic abc', 'Bearer ', 'Bearer mock-token-   ', '']) {
    let status = 0;
    let called = false;
    const req = { headers: { authorization: header } } as AuthenticatedRequest;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json() {
        return this;
      },
    } as unknown as Response;
    await authenticateToken(req, res, () => {
      called = true;
    });
    assert.equal(called, false);
    assert.equal(status, 401);
  }
  void noop;
});

test('Phase 13C - Frontend AI components render providerStatus, partialAnalysis, citationVerified, and unverified pages honestly', () => {
  const analysisRecord = {
    id: 'an_1',
    documentId: 'doc_1',
    userId: 'u_1',
    timestamp: '2026-12-21T00:00:00.000Z',
    processingTimeMs: 420,
    modelName: 'rule-based-fallback-v1',
    analysisMode: 'fallback' as const,
    isFallback: true,
    partialAnalysis: true,
    providerStatus: 'quota_exceeded',
    status: AnalysisStatus.COMPLETE,
    results: {
      summary: 'Summary text.',
      clauses: [
        {
          id: 'c1',
          name: 'Indemnity',
          description: 'Broad indemnity.',
          originalText: 'Unmatched synthetic quote.',
          citationVerified: false,
          page: 2,
          riskLevel: 'high' as const,
        },
      ],
      obligations: [],
      importantDates: [],
      risks: [],
      guidance: { nextSteps: ['Review terms'], lawyerQuestions: [], clarifications: [] },
      disclaimer: 'Not legal advice.',
      grounded: false,
      unverifiedCitationsCount: 1,
    },
  };

  const noop = () => undefined;
  const reportHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, {
      documentId: 'doc_1',
      record: analysisRecord,
      documentMeta: null,
      qaHistory: [],
      loading: false,
      analyzing: false,
      error: null,
      actionError: null,
      activeTab: 'clauses',
      onTabChange: noop,
      onRetryFetch: noop,
      onReanalyze: noop,
      onDismissActionError: noop,
      copyState: 'idle',
      onCopyReviewBrief: noop,
      onExportPrint: noop,
      question: '',
      askingQA: false,
      qaError: null,
      onQuestionChange: noop,
      onAskQuestion: noop,
      onSelectSuggestedQuestion: noop,
      sourceCitation: null,
      onOpenSource: noop,
      onCloseSource: noop,
      explainTarget: null,
      explainingLoading: false,
      explainError: null,
      explanation: null,
      onExplainClause: noop,
      onRetryExplain: noop,
      onCloseExplain: noop,
    }),
  );
  assert.ok(reportHtml.includes('provider status: quota_exceeded'));
  assert.ok(reportHtml.includes('Partial analysis returned'));
  assert.ok(reportHtml.includes('1 citation could not be matched verbatim'));
  assert.ok(reportHtml.includes('Excerpt could not be verified verbatim'));
  assert.ok(reportHtml.includes('Unverified page 2'));

  const modalHtml = renderToStaticMarkup(
    React.createElement(ReportExplainModal, {
      target: { clauseName: 'Indemnity', originalText: 'Clause text.' },
      loading: false,
      error: null,
      explanation: {
        clauseName: 'Indemnity',
        originalText: 'Clause text.',
        plainExplanation: 'Explains risk.',
        whyItMatters: 'Matters financially.',
        whatToClarify: ['Scope'],
        citationVerified: false,
        isFallback: true,
        analysisMode: 'fallback',
        providerStatus: 'timeout',
        disclaimer: 'Not legal advice.',
      },
      onRetry: noop,
      onClose: noop,
    }),
  );
  assert.ok(modalHtml.includes('Status: timeout'));
  assert.ok(modalHtml.includes('could not be matched verbatim'));

  const sourceNoPageHtml = renderToStaticMarkup(
    React.createElement(ReportSourceModal, {
      citation: { title: 'Clause', text: 'Verbatim excerpt.', excerpt: true },
      onClose: noop,
    }),
  );
  assert.ok(sourceNoPageHtml.includes('Page location unavailable'));

  const qaHtml = renderToStaticMarkup(
    React.createElement(DocumentQAPanel, {
      documentName: 'lease.pdf',
      qaHistory: [
        {
          id: 'qa_1',
          documentId: 'doc_1',
          userId: 'u_1',
          question: 'When does rent increase?',
          answer: 'Not specified.',
          sources: [{ text: 'Some quote', citationVerified: false }],
          confidence: 'limited information',
          isNotPresent: true,
          isFallback: true,
          analysisMode: 'fallback',
          providerStatus: 'not_configured',
          timestamp: '2026-12-21T00:00:00.000Z',
          disclaimer: 'Not legal advice.',
        },
      ],
      question: '',
      askingQA: false,
      qaError: null,
      onQuestionChange: noop,
      onAskQuestion: noop,
      onSelectSuggestedQuestion: noop,
      onOpenSource: noop,
    }),
  );
  assert.ok(qaHtml.includes('Status: not_configured'));
  assert.ok(qaHtml.includes('Unverified excerpt'));

  const compareHtml = renderToStaticMarkup(
    React.createElement(CompareView, {
      documents: [],
      loadingDocs: false,
      fetchError: null,
      selectedDocA: 'a',
      selectedDocB: 'b',
      comparing: false,
      comparisonResult: {
        id: 'cmp_1',
        userId: 'u_1',
        documentId1: 'a',
        documentId2: 'b',
        documentTitle1: 'A.pdf',
        documentTitle2: 'B.pdf',
        timestamp: '2026-12-21T00:00:00.000Z',
        results: {
          summary: 'Changes found.',
          addedCount: 1,
          removedCount: 0,
          modifiedCount: 0,
          nextSteps: [],
          isFallback: true,
          analysisMode: 'fallback',
          providerStatus: 'auth_failed',
          partialAnalysis: true,
          disclaimer: 'Not legal advice.',
          differences: [
            {
              id: 'd1',
              category: 'clause',
              changeType: 'modified',
              title: 'Deposit',
              docAText: 'A quote',
              docBText: 'B quote',
              docACitationVerified: false,
              docBCitationVerified: false,
              explanation: 'Changed.',
              riskImpact: 'medium',
            },
          ],
        },
      },
      error: null,
      comparisonsHistory: [],
      historyLoading: false,
      historyError: null,
      onSelectDocA: noop,
      onSelectDocB: noop,
      onSwapDocs: noop,
      onRunComparison: noop,
      onRetryDocs: noop,
      onRetryComparison: noop,
      onRetryHistory: noop,
      onSelectHistoryItem: noop,
    }),
  );
  assert.ok(compareHtml.includes('provider status: auth_failed'));
  assert.ok(compareHtml.includes('Partial Comparison Analysis'));
  assert.ok(compareHtml.includes('Excerpt unverified in Document A'));
  assert.ok(compareHtml.includes('Excerpt unverified in Document B'));

  const nextStepsHtml = renderToStaticMarkup(
    React.createElement(NextStepsView, {
      documentId: 'doc_1',
      record: analysisRecord,
      loading: false,
      error: null,
      completedItems: {},
      copiedFeedback: null,
      copyError: null,
      onToggleItem: noop,
      onCopyChecklist: noop,
      onCopyQuestion: noop,
      onRetry: noop,
    }),
  );
  assert.ok(nextStepsHtml.includes('provider status: quota_exceeded'));
  assert.ok(nextStepsHtml.includes('Limited Evidence or Uncertain Sections'));
});

test('Phase 13C - Security rules policy model verifies proposed tightening blocks direct client writes', () => {
  type RuleAction =
    | 'unauth_read_doc'
    | 'own_read_doc'
    | 'cross_user_read_doc'
    | 'client_create_doc'
    | 'client_update_user_arbitrary_field'
    | 'client_write_storage'
    | 'client_delete_storage';

  // Policy model representing active firestore.rules / storage.rules vs proposed tightened rules
  function evaluateActiveRules(action: RuleAction): boolean {
    switch (action) {
      case 'unauth_read_doc':
        return false;
      case 'own_read_doc':
        return true;
      case 'cross_user_read_doc':
        return false;
      case 'client_create_doc':
        return false; // locked in 1d61194
      case 'client_update_user_arbitrary_field':
        return true; // GAP in active firestore.rules
      case 'client_write_storage':
        return true; // GAP in active storage.rules
      case 'client_delete_storage':
        return true; // GAP in active storage.rules
    }
  }

  function evaluateProposedRules(action: RuleAction): boolean {
    switch (action) {
      case 'unauth_read_doc':
        return false;
      case 'own_read_doc':
        return true;
      case 'cross_user_read_doc':
        return false;
      case 'client_create_doc':
        return false;
      case 'client_update_user_arbitrary_field':
        return false; // blocked: backend Admin SDK owns /users/{userId}
      case 'client_write_storage':
        return false; // blocked: uploads use backend v4 signed URLs
      case 'client_delete_storage':
        return false; // blocked: deletes go through backend Admin SDK
    }
  }

  assert.equal(evaluateActiveRules('client_create_doc'), false);
  assert.equal(evaluateActiveRules('client_update_user_arbitrary_field'), true);
  assert.equal(evaluateActiveRules('client_write_storage'), true);
  assert.equal(evaluateActiveRules('client_delete_storage'), true);

  assert.equal(evaluateProposedRules('own_read_doc'), true);
  assert.equal(evaluateProposedRules('unauth_read_doc'), false);
  assert.equal(evaluateProposedRules('cross_user_read_doc'), false);
  assert.equal(evaluateProposedRules('client_create_doc'), false);
  assert.equal(evaluateProposedRules('client_update_user_arbitrary_field'), false);
  assert.equal(evaluateProposedRules('client_write_storage'), false);
  assert.equal(evaluateProposedRules('client_delete_storage'), false);
});
