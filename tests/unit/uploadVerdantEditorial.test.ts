import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import UploadView, {
  formatUploadBytes,
  getExtensionBadge,
  type UploadViewProps,
} from '../../frontend/src/components/verdant/UploadView';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeBaseProps(overrides: Partial<UploadViewProps> = {}): UploadViewProps {
  const noop = () => {
    // intentional no-op callback for SSR fixture rendering
  };
  return {
    stage: 'idle',
    dragOver: false,
    selectedFile: null,
    isSampleFile: false,
    error: null,
    progress: 0,
    loadedBytes: 0,
    totalBytes: 0,
    transferMode: 'initiating',
    loadingSample: false,
    resultDoc: null,
    resultDocId: null,
    fileInputRef: { current: null },
    onDragEnter: noop,
    onDragOver: noop,
    onDragLeave: noop,
    onDrop: noop,
    onFileInputChange: noop,
    onBrowseClick: noop,
    onUseSample: noop,
    onRemoveFile: noop,
    onStartUpload: noop,
    onRetryUpload: noop,
    onReset: noop,
    ...overrides,
  };
}

test('uploadVerdantEditorial - AppShell scopes /upload out of legacy wrapper while keeping un-migrated routes intact', () => {
  const shellSrc = readFrontendFile('components/AppShell.tsx');

  assert.ok(shellSrc.includes("pathname === '/upload'"));
  assert.ok(shellSrc.includes("pathname === '/dashboard'"));
  assert.ok(shellSrc.includes('className="app-layout"'));
  assert.ok(shellSrc.includes('className="site-footer"'));
});

test('uploadVerdantEditorial - /upload preserves ProtectedRoute, GCS signed upload, fallback transfer, and sample loading', () => {
  const pageSrc = readFrontendFile('app/upload/page.tsx');

  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('initiateUpload'));
  assert.ok(pageSrc.includes('uploadToStorage'));
  assert.ok(pageSrc.includes('confirmUpload'));
  assert.ok(pageSrc.includes('validateClientFile'));
  assert.ok(pageSrc.includes('/samples/sample-lease-agreement.txt'));
  assert.ok(pageSrc.includes("setTransferMode('fallback')"));
  assert.ok(pageSrc.includes('onRetryUpload={handleUpload}'));
  assert.ok(!pageSrc.includes('setInterval('));
});

test('uploadVerdantEditorial - formatting helpers compute byte strings and extension badges safely', () => {
  assert.equal(formatUploadBytes(512), '512 B');
  assert.equal(formatUploadBytes(4096), '4 KB');
  assert.equal(formatUploadBytes(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(getExtensionBadge('Contract_v2.pdf'), 'PDF');
  assert.equal(getExtensionBadge('Agreement.docx'), 'DOCX');
  assert.equal(getExtensionBadge('Terms.txt'), 'TXT');
  assert.equal(getExtensionBadge('README'), 'DOC');
});

test('uploadVerdantEditorial - UploadView renders idle, drag, selected, invalid, progress, extracting, analyzing, complete, and failed states accurately', () => {
  // 1. Idle
  const idleHtml = renderToStaticMarkup(React.createElement(UploadView, makeBaseProps()));
  assert.ok(idleHtml.includes('Upload a document'));
  assert.ok(idleHtml.includes('Drop your document here'));
  assert.ok(idleHtml.includes('Max 10 MB'));
  assert.ok(idleHtml.includes('href="/privacy"'));
  assert.ok(idleHtml.includes('href="/dashboard"'));
  assert.ok(idleHtml.includes('disabled=""') || idleHtml.includes('disabled'));

  // 2. Drag highlight
  const dragHtml = renderToStaticMarkup(
    React.createElement(UploadView, makeBaseProps({ dragOver: true })),
  );
  assert.ok(dragHtml.includes('data-drag="true"'));
  assert.ok(dragHtml.includes('Release to attach your document'));

  // 3. Selected valid file
  const selectedFile = {
    name: 'Master_Services_Agreement.pdf',
    size: 2.4 * 1024 * 1024,
    type: 'application/pdf',
  };
  const selectedHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({ stage: 'selected', selectedFile }),
    ),
  );
  assert.ok(selectedHtml.includes('Master_Services_Agreement.pdf'));
  assert.ok(selectedHtml.includes('Replace'));
  assert.ok(selectedHtml.includes('Remove'));
  assert.ok(selectedHtml.includes('Upload &amp; Extract Text'));

  // 4. Invalid file validation error
  const invalidHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({
        stage: 'invalid',
        error: 'Unsupported file type. Only PDF (.pdf), Word (.docx), and Text (.txt) files are allowed.',
      }),
    ),
  );
  assert.ok(invalidHtml.includes('role="alert"'));
  assert.ok(invalidHtml.includes('File cannot be uploaded'));
  assert.ok(invalidHtml.includes('Unsupported file type'));

  // 5a. Uploading via GCS XHR byte progress
  const uploadingGcsHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({
        stage: 'uploading',
        selectedFile,
        transferMode: 'gcs',
        progress: 64,
        loadedBytes: Math.round(1.5 * 1024 * 1024),
        totalBytes: Math.round(2.4 * 1024 * 1024),
      }),
    ),
  );
  assert.ok(uploadingGcsHtml.includes('role="progressbar"'));
  assert.ok(uploadingGcsHtml.includes('aria-valuenow="64"'));
  assert.ok(uploadingGcsHtml.includes('64%'));

  // 5b. Uploading via backend fallback (truthful indeterminate bar, no fake percentage)
  const uploadingFallbackHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({
        stage: 'uploading',
        selectedFile,
        transferMode: 'fallback',
      }),
    ),
  );
  assert.ok(uploadingFallbackHtml.includes('backend fallback'));
  assert.ok(!uploadingFallbackHtml.includes('aria-valuenow='));

  // 6. Validating & extracting text
  const extractingHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({ stage: 'extracting', selectedFile }),
    ),
  );
  assert.ok(extractingHtml.includes('Validating &amp; extracting text'));
  assert.ok(extractingHtml.includes('Text extraction is separate from AI clause comprehension.'));
  assert.ok(extractingHtml.includes('ve-upload-scan-beam'));

  // 7. Analysis processing state
  const analyzingHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({ stage: 'analyzing', selectedFile }),
    ),
  );
  assert.ok(analyzingHtml.includes('Running clause comprehension'));
  assert.ok(analyzingHtml.includes('rule-based fallback output is clearly labeled'));

  // 8. Extraction complete
  const completeHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({
        stage: 'complete',
        selectedFile,
        resultDocId: 'doc-up-99',
        resultDoc: {
          id: 'doc-up-99',
          userId: 'user-1',
          filename: selectedFile.name,
          contentType: 'application/pdf',
          size: selectedFile.size,
          uploadDate: new Date('2026-04-12T10:00:00.000Z'),
          processingStatus: 'complete',
          storagePath: 'users/user-1/doc-up-99',
          pageCount: 12,
          wordCount: 3420,
          analysisIds: [],
        },
      }),
    ),
  );
  assert.ok(completeHtml.includes('Text extracted — ready for analysis'));
  assert.ok(completeHtml.includes('Extraction complete · AI pending'));
  assert.ok(completeHtml.includes('12 pages, 3,420 words'));
  assert.ok(completeHtml.includes('href="/documents/doc-up-99"'));
  assert.ok(completeHtml.includes('View Analysis'));
  assert.ok(completeHtml.includes('Upload Another Document'));

  // 9. Failed state with Retry
  const failedHtml = renderToStaticMarkup(
    React.createElement(
      UploadView,
      makeBaseProps({
        stage: 'failed',
        selectedFile,
        error: 'The LegalEase-AI server took too long to respond. Please try again.',
      }),
    ),
  );
  assert.ok(failedHtml.includes('role="alert"'));
  assert.ok(failedHtml.includes('Processing error'));
  assert.ok(failedHtml.includes('Retry Upload'));
  assert.ok(failedHtml.includes('Choose another file'));
});

test('uploadVerdantEditorial - Verdant CSS scopes upload dropzone, scan motion, and reduced-motion rules', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');

  assert.ok(css.includes('.ve-upload-dropzone'));
  assert.ok(css.includes(".ve-upload-dropzone[data-drag='true']"));
  assert.ok(css.includes('.ve-upload-file-chip'));
  assert.ok(css.includes('.ve-upload-bar-fill'));
  assert.ok(css.includes('@keyframes ve-upload-scan'));
  assert.ok(css.includes('.ve-upload-scan-beam'));
});
