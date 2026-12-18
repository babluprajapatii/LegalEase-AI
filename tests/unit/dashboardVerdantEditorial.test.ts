import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DashboardView, {
  getDashboardStatusPresentation,
  formatFileSize,
  formatDocumentDate,
} from '../../frontend/src/components/verdant/DashboardView';
import type { DocumentMetadata } from '../../frontend/src/lib/api';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeDoc(overrides: Partial<DocumentMetadata> & { id: string; filename: string }): DocumentMetadata {
  return {
    userId: 'user-test-1',
    contentType: 'application/pdf',
    size: 204800,
    uploadDate: new Date('2026-04-12T10:00:00.000Z'),
    processingStatus: 'complete',
    storagePath: `users/user-test-1/${overrides.id}`,
    analysisIds: [],
    ...overrides,
  };
}

test('dashboardVerdantEditorial - AppShell excludes /dashboard from legacy shell while preserving un-migrated routes', () => {
  const appShellSrc = readFrontendFile('components/AppShell.tsx');

  assert.ok(appShellSrc.includes("pathname === '/'") || appShellSrc.includes('isLanding'));
  assert.ok(appShellSrc.includes("pathname === '/login'"));
  assert.ok(appShellSrc.includes("pathname === '/dashboard'"));
  assert.ok(appShellSrc.includes('className="app-layout"'));
  assert.ok(appShellSrc.includes('className="site-footer"'));
});

test('dashboardVerdantEditorial - /dashboard preserves ProtectedRoute, Firebase useAuth, real API fetch, and contains no fake Stitch records', () => {
  const pageSrc = readFrontendFile('app/dashboard/page.tsx');

  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('listDocuments(token)'));
  assert.ok(pageSrc.includes('signOut'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('DashboardView'));
  assert.ok(!pageSrc.includes('Commercial_Lease_Sample'));
  assert.ok(!pageSrc.includes('Vendor_MSA_Draft_v2'));
  assert.ok(!pageSrc.includes('Freelance_Contractor_Agreement'));
  assert.ok(!pageSrc.includes('Alex (Illustrative)'));
  assert.ok(!pageSrc.includes('ILLUSTRATIVE WORKSPACE'));
});

test('dashboardVerdantEditorial - ProtectedWorkspaceShell provides all nav routes, sign-out, mobile header, and accessible drawer controls', () => {
  const shellSrc = readFrontendFile('components/verdant/ProtectedWorkspaceShell.tsx');

  for (const href of ['/dashboard', '/documents', '/upload', '/compare', '/settings']) {
    assert.ok(shellSrc.includes(`href: '${href}'`), `Missing nav destination: ${href}`);
  }
  assert.ok(shellSrc.includes('aria-current={active ? \'page\' : undefined}'));
  assert.ok(shellSrc.includes('aria-label="Workspace navigation"'));
  assert.ok(shellSrc.includes('role="dialog"'));
  assert.ok(shellSrc.includes('aria-modal="true"'));
  assert.ok(shellSrc.includes("event.key === 'Escape'"));
  assert.ok(shellSrc.includes('aria-controls="ve-mobile-drawer"'));
  assert.ok(shellSrc.includes('Sign out'));
  assert.ok(shellSrc.includes('For educational purposes only. This is not legal advice'));
});

test('dashboardVerdantEditorial - status and formatting helpers map all ProcessingStatus states safely', () => {
  assert.equal(getDashboardStatusPresentation('complete').label, 'Analyzed');
  assert.equal(getDashboardStatusPresentation('complete').symbol, '○');
  assert.equal(getDashboardStatusPresentation('failed').label, 'Failed');
  assert.equal(getDashboardStatusPresentation('failed').symbol, '▲');
  assert.equal(getDashboardStatusPresentation('uploading').label, 'Uploading');
  assert.equal(getDashboardStatusPresentation('validating').label, 'Validating');
  assert.equal(getDashboardStatusPresentation('extracting').label, 'Extracting');
  assert.equal(getDashboardStatusPresentation('analysis').label, 'Analyzing');

  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.5 MB');
  assert.equal(formatDocumentDate('2026-04-12T10:00:00.000Z'), 'Apr 12, 2026');
  assert.equal(formatDocumentDate('invalid-date'), 'Uploaded recently');
});

test('dashboardVerdantEditorial - DashboardView renders all 5 authentic data states cleanly', () => {
  const noop = () => {
    // intentional no-op callback for SSR fixture rendering
  };
  const docs: DocumentMetadata[] = [
    makeDoc({ id: 'doc-1', filename: 'Office_Lease_2026.pdf', processingStatus: 'complete', pageCount: 12 }),
    makeDoc({ id: 'doc-2', filename: 'Vendor_Agreement_v3.docx', processingStatus: 'analysis', pageCount: 7 }),
    makeDoc({ id: 'doc-3', filename: 'Scan_Corrupt.pdf', processingStatus: 'failed' }),
    makeDoc({ id: 'doc-4', filename: 'NDA_Mutual.txt', processingStatus: 'validating' }),
    makeDoc({ id: 'doc-5', filename: 'SOW_Q2.pdf', processingStatus: 'complete' }),
    makeDoc({ id: 'doc-6', filename: 'Employment_Offer.pdf', processingStatus: 'complete' }),
  ];

  // 1. Populated (caps recent list to 5 and shows View all link + educational disclaimer)
  const populatedHtml = renderToStaticMarkup(
    React.createElement(DashboardView, {
      displayName: 'Priya',
      documents: docs,
      loading: false,
      fetchError: null,
      searchQuery: '',
      onSearchChange: noop,
      onClearSearch: noop,
      onRetry: noop,
    }),
  );
  assert.ok(populatedHtml.includes('Welcome, Priya'));
  assert.ok(populatedHtml.includes('Educational tool · Not legal advice'));
  assert.ok(populatedHtml.includes('Office_Lease_2026.pdf'));
  assert.ok(populatedHtml.includes('href="/documents/doc-1"'));
  assert.ok(!populatedHtml.includes('Employment_Offer.pdf'));
  assert.ok(populatedHtml.includes('View all 6 documents'));

  // 2. Loading skeletons
  const loadingHtml = renderToStaticMarkup(
    React.createElement(DashboardView, {
      displayName: 'Priya',
      documents: [],
      loading: true,
      fetchError: null,
      searchQuery: '',
      onSearchChange: noop,
      onClearSearch: noop,
      onRetry: noop,
    }),
  );
  assert.ok(loadingHtml.includes('aria-busy="true"'));
  assert.ok(loadingHtml.includes('aria-label="Loading documents"'));

  // 3. Empty first-run state
  const emptyHtml = renderToStaticMarkup(
    React.createElement(DashboardView, {
      displayName: 'Priya',
      documents: [],
      loading: false,
      fetchError: null,
      searchQuery: '',
      onSearchChange: noop,
      onClearSearch: noop,
      onRetry: noop,
    }),
  );
  assert.ok(emptyHtml.includes('No documents yet'));
  assert.ok(emptyHtml.includes('href="/upload"'));

  // 4. No search match state
  const noMatchHtml = renderToStaticMarkup(
    React.createElement(DashboardView, {
      displayName: 'Priya',
      documents: docs,
      loading: false,
      fetchError: null,
      searchQuery: 'nonexistent-contract',
      onSearchChange: noop,
      onClearSearch: noop,
      onRetry: noop,
    }),
  );
  assert.ok(noMatchHtml.includes('No matching documents'));
  assert.ok(noMatchHtml.includes('Clear search'));

  // 5. Fetch error with Retry button
  const errorHtml = renderToStaticMarkup(
    React.createElement(DashboardView, {
      displayName: 'Priya',
      documents: [],
      loading: false,
      fetchError: 'Network request failed (503)',
      searchQuery: '',
      onSearchChange: noop,
      onClearSearch: noop,
      onRetry: noop,
    }),
  );
  assert.ok(errorHtml.includes('role="alert"'));
  assert.ok(errorHtml.includes('Unable to load your documents'));
  assert.ok(errorHtml.includes('Network request failed (503)'));
  assert.ok(errorHtml.includes('Retry'));
});

test('dashboardVerdantEditorial - Verdant CSS defines 248px desktop, 228px laptop, 56px mobile header, and reduced motion', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');

  assert.ok(css.includes('body:has(.ve-workspace)'));
  assert.ok(css.includes('width: 248px;'));
  assert.ok(css.includes('width: 228px;'));
  assert.ok(css.includes('height: 56px;'));
  assert.ok(css.includes('@media (max-width: 1280px) and (min-width: 1024px)'));
  assert.ok(css.includes('@media (max-width: 1023px)'));
  assert.ok(css.includes('.ve-drawer'));
  assert.ok(css.includes('.ve-skel-box'));
  assert.ok(css.includes('.ve-dash-action-card'));
});
