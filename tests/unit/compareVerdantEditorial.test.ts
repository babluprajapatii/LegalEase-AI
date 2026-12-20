import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CompareView, {
  getChangeBadge,
  getRiskBadgePresentation,
  type CompareViewProps,
} from '../../frontend/src/components/verdant/CompareView';
import type { DocumentMetadata } from '../../frontend/src/lib/api';
import type { ComparisonRecord } from '../../shared/types';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeDoc(
  overrides: Partial<DocumentMetadata> & { id: string; filename: string },
): DocumentMetadata {
  return {
    userId: 'user-cmp-1',
    contentType: 'application/pdf',
    size: 420000,
    uploadDate: new Date('2026-04-12T10:00:00.000Z'),
    processingStatus: 'complete',
    storagePath: `users/user-cmp-1/${overrides.id}`,
    analysisIds: ['an-1'],
    ...overrides,
  };
}

function makeComparison(overrides: Partial<ComparisonRecord> = {}): ComparisonRecord {
  return {
    id: 'cmp-1',
    userId: 'user-cmp-1',
    documentId1: 'doc-a',
    documentId2: 'doc-b',
    documentTitle1: 'Original_Lease_v1.pdf',
    documentTitle2: 'Revised_Lease_v2.pdf',
    timestamp: '2026-04-12T12:00:00.000Z',
    results: {
      summary: 'Revised draft extends auto-renewal notice from 60 to 90 days and adds a 5% late fee.',
      addedCount: 1,
      removedCount: 1,
      modifiedCount: 1,
      nextSteps: ['Confirm whether late fee applies after 5 business days or calendar days.'],
      modelName: 'gemini-test-fixture',
      analysisMode: 'ai',
      isFallback: false,
      disclaimer: 'For educational purposes only. Not legal advice.',
      differences: [
        {
          id: 'diff-1',
          category: 'clause',
          changeType: 'modified',
          title: 'Auto-Renewal Notice Window',
          section: 'Section 4.2',
          riskImpact: 'high',
          docAText: 'written notice at least 60 days prior to expiration.',
          docBText: 'written notice at least 90 days prior to expiration.',
          explanation: 'Gives 30 fewer days to opt out of renewal.',
        },
        {
          id: 'diff-2',
          category: 'financial',
          changeType: 'added',
          title: 'Late Payment Penalty',
          section: 'Section 5.4',
          riskImpact: 'medium',
          docBText: 'Payments over 5 days late incur a 5% fee.',
          explanation: 'Introduces a 5% late fee.',
        },
        {
          id: 'diff-3',
          category: 'clause',
          changeType: 'removed',
          title: 'Same-Building Relocation Waiver',
          section: 'Section 6.3',
          riskImpact: 'low',
          docAText: 'Exit fee waived upon relocation within building.',
          explanation: 'Removes same-building relocation fee waiver.',
        },
      ],
    },
    ...overrides,
  };
}

function makeProps(overrides: Partial<CompareViewProps> = {}): CompareViewProps {
  const noop = () => {
    // intentional SSR stub
  };
  return {
    documents: [
      makeDoc({ id: 'doc-a', filename: 'Original_Lease_v1.pdf' }),
      makeDoc({ id: 'doc-b', filename: 'Revised_Lease_v2.pdf' }),
    ],
    loadingDocs: false,
    fetchError: null,
    selectedDocA: 'doc-a',
    selectedDocB: 'doc-b',
    comparing: false,
    comparisonResult: null,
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
    ...overrides,
  };
}

test('compareVerdantEditorial - AppShell scopes /compare and page.tsx preserves ProtectedRoute & APIs', () => {
  const appShellSrc = readFrontendFile('components/AppShell.tsx');
  const pageSrc = readFrontendFile('app/compare/page.tsx');

  assert.ok(appShellSrc.includes("pathname === '/compare'"));
  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('listDocuments(token)'));
  assert.ok(pageSrc.includes('compareDocuments(token, selectedDocA, selectedDocB)'));
  assert.ok(pageSrc.includes('getComparisons(token)'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('CompareView'));
  assert.ok(!pageSrc.includes('Alex (Illustrative)'));
  assert.ok(!pageSrc.includes('Commercial_Lease_Sample'));
});

test('compareVerdantEditorial - change and risk helpers return accessible symbol+label pairs', () => {
  assert.equal(getChangeBadge('added').label, '+ Added');
  assert.equal(getChangeBadge('removed').label, '− Removed');
  assert.equal(getChangeBadge('modified').label, '~ Modified');
  assert.equal(getChangeBadge('unchanged').label, '○ Unchanged');

  assert.equal(getRiskBadgePresentation('high').label, 'High attention');
  assert.equal(getRiskBadgePresentation('medium').label, 'Review attention');
  assert.equal(getRiskBadgePresentation('low').label, 'Low attention');
});

test('compareVerdantEditorial - renders loading, fetch error, 0-doc, 1-doc, duplicate, comparing, and comparison error states', () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(CompareView, makeProps({ loadingDocs: true })),
  );
  assert.ok(loadingHtml.includes('aria-busy="true"'));
  assert.ok(loadingHtml.includes('ve-skel-box'));

  const fetchErrHtml = renderToStaticMarkup(
    React.createElement(CompareView, makeProps({ fetchError: 'Backend unavailable' })),
  );
  assert.ok(fetchErrHtml.includes('Could not load your documents'));
  assert.ok(fetchErrHtml.includes('Retry'));

  const zeroDocHtml = renderToStaticMarkup(
    React.createElement(CompareView, makeProps({ documents: [] })),
  );
  assert.ok(zeroDocHtml.includes('No documents available to compare'));
  assert.ok(zeroDocHtml.includes('Upload Document'));

  const oneDocHtml = renderToStaticMarkup(
    React.createElement(
      CompareView,
      makeProps({ documents: [makeDoc({ id: 'doc-a', filename: 'Single_File.pdf' })] }),
    ),
  );
  assert.ok(oneDocHtml.includes('Upload at least two documents to compare'));
  assert.ok(oneDocHtml.includes('currently have 1 document'));

  const dupHtml = renderToStaticMarkup(
    React.createElement(
      CompareView,
      makeProps({ selectedDocA: 'doc-a', selectedDocB: 'doc-a' }),
    ),
  );
  assert.ok(dupHtml.includes('Select two different documents to compare.'));

  const comparingHtml = renderToStaticMarkup(
    React.createElement(CompareView, makeProps({ comparing: true })),
  );
  assert.ok(comparingHtml.includes('Running Comparison…'));
  assert.ok(comparingHtml.includes('Aligning added, removed, and modified clauses'));

  const cmpErrHtml = renderToStaticMarkup(
    React.createElement(CompareView, makeProps({ error: 'Comparison timed out' })),
  );
  assert.ok(cmpErrHtml.includes('Could not complete document comparison'));
  assert.ok(cmpErrHtml.includes('Retry Comparison'));
});

test('compareVerdantEditorial - renders side-by-side results, fallback/compatibility notices, no-diffs, and history states', () => {
  const populatedHtml = renderToStaticMarkup(
    React.createElement(
      CompareView,
      makeProps({
        comparisonResult: makeComparison(),
        comparisonsHistory: [makeComparison()],
      }),
    ),
  );
  assert.ok(populatedHtml.includes('Plain-Language Summary of Changes'));
  assert.ok(populatedHtml.includes('+ Added 1'));
  assert.ok(populatedHtml.includes('− Removed 1'));
  assert.ok(populatedHtml.includes('~ Modified 1'));
  assert.ok(populatedHtml.includes('CHANGES TO REVIEW FIRST'));
  assert.ok(populatedHtml.includes('ORIGINAL DOCUMENT A'));
  assert.ok(populatedHtml.includes('REVISED DOCUMENT B'));
  assert.ok(populatedHtml.includes('Source A'));
  assert.ok(populatedHtml.includes('Source B'));
  assert.ok(populatedHtml.includes('Previous Comparisons'));
  assert.ok(populatedHtml.includes('Viewing'));

  const fallbackNoDiffs = makeComparison();
  fallbackNoDiffs.results.isFallback = true;
  fallbackNoDiffs.results.analysisMode = 'fallback';
  fallbackNoDiffs.results.typeCompatibilityWarning = 'Lease vs NDA mismatch.';
  fallbackNoDiffs.results.differences = [];

  const edgeHtml = renderToStaticMarkup(
    React.createElement(
      CompareView,
      makeProps({
        comparisonResult: fallbackNoDiffs,
        historyLoading: true,
      }),
    ),
  );
  assert.ok(edgeHtml.includes('Deterministic Rule-Based Fallback Comparison'));
  assert.ok(edgeHtml.includes('Limited Analysis · Compatibility Notice'));
  assert.ok(edgeHtml.includes('No significant differences identified'));
  assert.ok(edgeHtml.includes('LOADING PREVIOUS COMPARISONS'));

  const historyErrHtml = renderToStaticMarkup(
    React.createElement(
      CompareView,
      makeProps({
        historyError: 'Could not reach history service',
      }),
    ),
  );
  assert.ok(historyErrHtml.includes('Could not load previous comparisons'));
  assert.ok(historyErrHtml.includes('Retry History'));
});

test('compareVerdantEditorial - CSS defines responsive comparison selectors and side-by-side grid', () => {
  const css = fs.readFileSync(path.join(FRONTEND, 'styles', 'verdant-editorial.css'), 'utf8');
  assert.ok(css.includes('.ve-compare-form'));
  assert.ok(css.includes('.ve-compare-ab-grid'));
  assert.ok(css.includes('.ve-compare-mark-a'));
  assert.ok(css.includes('.ve-compare-mark-b'));
  assert.ok(css.includes('.ve-compare-history-row'));
});
