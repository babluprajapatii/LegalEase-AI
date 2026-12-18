import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DocumentsView, {
  getLibraryStatusPresentation,
  type DocumentsViewProps,
} from '../../frontend/src/components/verdant/DocumentsView';
import {
  DOCUMENT_FILTER_OPTIONS,
  ProcessingStatus as FrontendProcessingStatus,
  matchesDocumentFilter,
} from '../../frontend/src/lib/document-filters';
import { ProcessingStatus as SharedProcessingStatus } from '../../shared/types';
import type { DocumentMetadata } from '../../frontend/src/lib/api';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeDoc(
  overrides: Partial<DocumentMetadata> & { id: string; filename: string },
): DocumentMetadata {
  return {
    userId: 'user-test-1',
    contentType: 'application/pdf',
    size: 512000,
    uploadDate: new Date('2026-04-12T10:00:00.000Z'),
    processingStatus: FrontendProcessingStatus.COMPLETE,
    storagePath: `users/user-test-1/${overrides.id}`,
    analysisIds: [],
    ...overrides,
  };
}

function makeBaseProps(overrides: Partial<DocumentsViewProps> = {}): DocumentsViewProps {
  const noop = () => {
    // intentional no-op callback for SSR fixture rendering
  };
  return {
    documents: [],
    loading: false,
    fetchError: null,
    searchQuery: '',
    filter: 'all',
    feedback: null,
    deleteError: null,
    deleteDocTarget: null,
    deleteDialogError: null,
    deleting: false,
    isHistoryRoute: false,
    onSearchChange: noop,
    onFilterChange: noop,
    onClearFilters: noop,
    onRetry: noop,
    onDismissFeedback: noop,
    onDismissDeleteError: noop,
    onRequestDelete: noop,
    onCancelDelete: noop,
    onConfirmDelete: noop,
    ...overrides,
  };
}

test('documentsVerdantEditorial - AppShell, ProtectedWorkspaceShell, and /history preserve scoping and nav state', () => {
  const appShellSrc = readFrontendFile('components/AppShell.tsx');
  const workspaceShellSrc = readFrontendFile('components/verdant/ProtectedWorkspaceShell.tsx');
  const historySrc = readFrontendFile('app/history/page.tsx');

  assert.ok(appShellSrc.includes("pathname === '/documents'"));
  assert.ok(appShellSrc.includes("pathname === '/history'"));
  assert.ok(appShellSrc.includes('className="app-layout"'));
  assert.ok(appShellSrc.includes('className="site-footer"'));

  assert.ok(workspaceShellSrc.includes("itemHref === '/documents' && activePath === '/history'"));
  assert.ok(historySrc.includes("import DocumentsPage from '../documents/page';"));
  assert.ok(historySrc.includes('<DocumentsPage />'));
});

test('documentsVerdantEditorial - /documents preserves ProtectedRoute, Firebase auth, real list/delete API, and contains no fake Stitch records', () => {
  const pageSrc = readFrontendFile('app/documents/page.tsx');

  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('listDocuments(token)'));
  assert.ok(pageSrc.includes('deleteDocument(token, deleteDocTarget.id)'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('DocumentsView'));
  assert.ok(!pageSrc.includes('Commercial_Lease_Sample'));
  assert.ok(!pageSrc.includes('Alex (Illustrative)'));
  assert.ok(!pageSrc.includes('sample-lease'));
});

test('documentsVerdantEditorial - ProcessingStatus enum and all 5 filters stay synchronized with shared contract', () => {
  assert.equal(FrontendProcessingStatus.UPLOADING, SharedProcessingStatus.UPLOADING);
  assert.equal(FrontendProcessingStatus.VALIDATING, SharedProcessingStatus.VALIDATING);
  assert.equal(FrontendProcessingStatus.EXTRACTING, SharedProcessingStatus.EXTRACTING);
  assert.equal(FrontendProcessingStatus.ANALYSIS, SharedProcessingStatus.ANALYSIS);
  assert.equal(FrontendProcessingStatus.COMPLETE, SharedProcessingStatus.COMPLETE);
  assert.equal(FrontendProcessingStatus.FAILED, SharedProcessingStatus.FAILED);

  assert.deepEqual(
    DOCUMENT_FILTER_OPTIONS.map((o) => o.value),
    ['all', 'analyzed', 'processing', 'uploading', 'failed'],
  );

  assert.equal(matchesDocumentFilter(SharedProcessingStatus.COMPLETE, 'analyzed'), true);
  assert.equal(matchesDocumentFilter(SharedProcessingStatus.ANALYSIS, 'processing'), true);
  assert.equal(matchesDocumentFilter(SharedProcessingStatus.EXTRACTING, 'processing'), true);
  assert.equal(matchesDocumentFilter(SharedProcessingStatus.VALIDATING, 'processing'), true);
  assert.equal(matchesDocumentFilter(SharedProcessingStatus.UPLOADING, 'uploading'), true);
  assert.equal(matchesDocumentFilter(SharedProcessingStatus.FAILED, 'failed'), true);
});

test('documentsVerdantEditorial - getLibraryStatusPresentation covers all 6 ProcessingStatus enum values truthfully', () => {
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '1', filename: 'a.pdf', processingStatus: SharedProcessingStatus.COMPLETE, analysisIds: ['an-1'] }),
    ).label,
    'Analyzed · Report ready',
  );
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '2', filename: 'b.pdf', processingStatus: SharedProcessingStatus.COMPLETE, analysisIds: [] }),
    ).label,
    'Processed · Ready for report',
  );
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '3', filename: 'c.pdf', processingStatus: SharedProcessingStatus.ANALYSIS }),
    ).label,
    'Running AI analysis',
  );
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '4', filename: 'd.pdf', processingStatus: SharedProcessingStatus.EXTRACTING }),
    ).label,
    'Extracting text',
  );
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '5', filename: 'e.pdf', processingStatus: SharedProcessingStatus.VALIDATING }),
    ).label,
    'Validating',
  );
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '6', filename: 'f.pdf', processingStatus: SharedProcessingStatus.UPLOADING }),
    ).label,
    'Uploading',
  );
  assert.equal(
    getLibraryStatusPresentation(
      makeDoc({ id: '7', filename: 'g.pdf', processingStatus: SharedProcessingStatus.FAILED }),
    ).label,
    'Failed',
  );
});

test('documentsVerdantEditorial - DocumentsView renders populated, history, loading, empty, filter no-match, error, and delete dialog states', () => {
  const docs: DocumentMetadata[] = [
    makeDoc({
      id: 'doc-1',
      filename: 'Office_Lease_2026.pdf',
      processingStatus: SharedProcessingStatus.COMPLETE,
      analysisIds: ['a-1'],
      pageCount: 14,
    }),
    makeDoc({
      id: 'doc-2',
      filename: 'NDA_Template.pdf',
      processingStatus: SharedProcessingStatus.COMPLETE,
      analysisIds: [],
    }),
    makeDoc({
      id: 'doc-3',
      filename: 'Vendor_MSA.docx',
      processingStatus: SharedProcessingStatus.ANALYSIS,
    }),
    makeDoc({
      id: 'doc-4',
      filename: 'Scan_Corrupt.pdf',
      processingStatus: SharedProcessingStatus.FAILED,
      errorMessage: 'Magic byte mismatch',
    }),
  ];

  // 1. Populated library with all 5 enum status filters
  const populatedHtml = renderToStaticMarkup(
    React.createElement(DocumentsView, makeBaseProps({ documents: docs })),
  );
  assert.ok(populatedHtml.includes('Office_Lease_2026.pdf'));
  assert.ok(populatedHtml.includes('Analyzed · Report ready'));
  assert.ok(populatedHtml.includes('Processed · Ready for report'));
  assert.ok(populatedHtml.includes('Running AI analysis'));
  assert.ok(populatedHtml.includes('Magic byte mismatch'));
  assert.ok(populatedHtml.includes('View Analysis'));
  assert.ok(populatedHtml.includes('aria-label="Delete Office_Lease_2026.pdf"'));
  assert.ok(populatedHtml.includes('data-filter="failed"'));

  // 2. History route framing
  const historyHtml = renderToStaticMarkup(
    React.createElement(DocumentsView, makeBaseProps({ documents: docs, isHistoryRoute: true })),
  );
  assert.ok(historyHtml.includes('Document History'));
  assert.ok(historyHtml.includes('CHRONOLOGICAL LOG'));

  // 3. Loading skeletons
  const loadingHtml = renderToStaticMarkup(
    React.createElement(DocumentsView, makeBaseProps({ loading: true })),
  );
  assert.ok(loadingHtml.includes('aria-busy="true"'));
  assert.ok(loadingHtml.includes('Loading documents…'));

  // 4. Empty library
  const emptyHtml = renderToStaticMarkup(
    React.createElement(DocumentsView, makeBaseProps({ documents: [] })),
  );
  assert.ok(emptyHtml.includes('Your document library is empty'));
  assert.ok(emptyHtml.includes('href="/upload"'));

  // 5. Filter / Search no-match
  const noMatchHtml = renderToStaticMarkup(
    React.createElement(
      DocumentsView,
      makeBaseProps({ documents: docs, searchQuery: 'nonexistent', filter: 'analyzed' }),
    ),
  );
  assert.ok(noMatchHtml.includes('No matching documents'));
  assert.ok(noMatchHtml.includes('Clear filters'));

  // 6. Fetch error with Retry
  const errorHtml = renderToStaticMarkup(
    React.createElement(
      DocumentsView,
      makeBaseProps({ fetchError: 'Backend unavailable (503)' }),
    ),
  );
  assert.ok(errorHtml.includes('Could not load your documents'));
  assert.ok(errorHtml.includes('Retry'));

  // 7. Delete confirmation dialog (default + deleting + dialog failure)
  const confirmHtml = renderToStaticMarkup(
    React.createElement(
      DocumentsView,
      makeBaseProps({ documents: docs, deleteDocTarget: docs[0] }),
    ),
  );
  assert.ok(confirmHtml.includes('role="alertdialog"'));
  assert.ok(confirmHtml.includes('aria-modal="true"'));
  assert.ok(confirmHtml.includes('Delete Permanently'));

  const deletingHtml = renderToStaticMarkup(
    React.createElement(
      DocumentsView,
      makeBaseProps({ documents: docs, deleteDocTarget: docs[0], deleting: true }),
    ),
  );
  assert.ok(deletingHtml.includes('Deleting…'));
  assert.ok(deletingHtml.includes('aria-busy="true"'));

  const deleteFailHtml = renderToStaticMarkup(
    React.createElement(
      DocumentsView,
      makeBaseProps({
        documents: docs,
        deleteDocTarget: docs[0],
        deleteDialogError: 'Could not delete document (500)',
        feedback: null,
      }),
    ),
  );
  assert.ok(deleteFailHtml.includes('Could not delete document (500)'));
  assert.ok(deleteFailHtml.includes('Retry Delete'));
});

test('documentsVerdantEditorial - Verdant CSS defines library layout, modal dialog, and reduced-motion rules', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');

  assert.ok(css.includes('.ve-docs-table-head'));
  assert.ok(css.includes('.ve-docs-row'));
  assert.ok(css.includes('.ve-docs-filter-btn.is-active'));
  assert.ok(css.includes('.ve-dialog'));
  assert.ok(css.includes('.ve-danger-btn'));
  assert.ok(css.includes('@keyframes ve-dialog-enter'));
});
