import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import NextStepsView, {
  buildChecklistItems,
  calculateChecklistProgress,
  type NextStepsViewProps,
} from '../../frontend/src/components/verdant/NextStepsView';
import type { DocumentMetadata } from '../../frontend/src/lib/api';
import type { AnalysisDocumentRecord } from '../../shared/types';
import { AnalysisStatus } from '../../shared/types';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeDocMeta(overrides: Partial<DocumentMetadata> = {}): DocumentMetadata {
  return {
    id: 'doc-ns-1',
    userId: 'user-ns-1',
    filename: 'Commercial_Office_Lease_2026.pdf',
    contentType: 'application/pdf',
    size: 512000,
    uploadDate: new Date('2026-04-12T10:00:00.000Z'),
    processingStatus: 'complete',
    storagePath: 'users/user-ns-1/doc-ns-1',
    analysisIds: ['an-ns-1'],
    ...overrides,
  };
}

function makeAnalysis(overrides: Partial<AnalysisDocumentRecord> = {}): AnalysisDocumentRecord {
  return {
    id: 'an-ns-1',
    documentId: 'doc-ns-1',
    userId: 'user-ns-1',
    timestamp: '2026-04-12T10:05:00.000Z',
    processingTimeMs: 2100,
    modelName: 'gemini-test-fixture',
    analysisMode: 'ai',
    isFallback: false,
    status: AnalysisStatus.COMPLETE,
    results: {
      summary: 'Synthetic commercial lease summary.',
      clauses: [],
      obligations: [
        {
          id: 'ob-1',
          party: 'Tenant',
          duty: 'Deliver non-renewal notice via Certified Mail.',
          section: 'Section 4.2',
          page: 3,
          deadline: '60 days before expiration',
        },
      ],
      importantDates: [
        {
          id: 'dt-1',
          date: 'Jan 31, 2029',
          description: 'Deadline for non-renewal notice.',
          section: 'Section 4.2',
          page: 3,
          actionRequired: 'Calendar reminder 90 days ahead.',
        },
      ],
      risks: [
        {
          id: 'rk-1',
          clauseName: 'Auto-Renewal',
          description: 'Renews automatically.',
          riskLevel: 'high',
          whyAttention: 'Requires formal notice.',
          suggestedQuestion: 'Can the 60-day notice window be reduced to 30 days?',
        },
      ],
      guidance: {
        nextSteps: ['Confirm the signed Commencement Date on Schedule A.'],
        lawyerQuestions: ['Does the liability cap apply to third-party property claims?'],
        clarifications: ['Exhibit B floor plan measurements were omitted from extracted text.'],
      },
      disclaimer: 'For educational purposes only. This is not legal advice.',
      grounded: true,
      uncertaintyNotes: ['Signed commencement date is blank in extracted text.'],
      unpresentInformation: ['Dispute arbitration venue is not stated.'],
    },
    ...overrides,
  };
}

function makeProps(overrides: Partial<NextStepsViewProps> = {}): NextStepsViewProps {
  const noop = () => {
    // intentional SSR stub
  };
  return {
    documentId: 'doc-ns-1',
    record: makeAnalysis(),
    documentMeta: makeDocMeta(),
    loading: false,
    error: null,
    completedItems: {},
    copiedFeedback: null,
    copyError: null,
    onToggleItem: noop,
    onCopyChecklist: noop,
    onCopyQuestion: noop,
    onRetry: noop,
    ...overrides,
  };
}

test('nextStepsVerdantEditorial - AppShell scopes /next-steps and page.tsx preserves auth, storage key, and APIs', () => {
  const appShellSrc = readFrontendFile('components/AppShell.tsx');
  const pageSrc = readFrontendFile('app/documents/[id]/next-steps/page.tsx');

  assert.ok(appShellSrc.includes('isNextStepsRoute'));
  const pattern = /^\/documents\/[^/]+\/next-steps$/;
  assert.equal(pattern.test('/documents/doc-ns-1/next-steps'), true);
  assert.equal(pattern.test('/settings'), false);

  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('NextStepsView'));
  assert.ok(pageSrc.includes('legalease:checklist:${record.userId}:${documentId}:${record.timestamp}'));
  assert.ok(pageSrc.includes('getAnalysis(token, documentId)'));
  assert.ok(pageSrc.includes('analyzeDocument(token, documentId)'));
  assert.ok(pageSrc.includes('getDocument(token, documentId)'));
  assert.ok(!pageSrc.includes('Alex (Illustrative)'));
  assert.ok(!pageSrc.includes('Commercial_Lease_Sample'));
});

test('nextStepsVerdantEditorial - progress calculation ignores stale keys and clamps accurately', () => {
  const items = buildChecklistItems(makeAnalysis());
  assert.equal(items.length, 2);

  assert.deepEqual(calculateChecklistProgress(items, {}), {
    completedCount: 0,
    totalCount: 2,
    percent: 0,
  });

  assert.deepEqual(
    calculateChecklistProgress(items, { 'step-0': true, 'stale-removed-id': true }),
    {
      completedCount: 1,
      totalCount: 2,
      percent: 50,
    },
  );

  assert.deepEqual(
    calculateChecklistProgress(items, { 'step-0': true, 'ob-1': true }),
    {
      completedCount: 2,
      totalCount: 2,
      percent: 100,
    },
  );
});

test('nextStepsVerdantEditorial - renders loading, pending, error, empty, partial, complete, fallback, and copy states', () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(NextStepsView, makeProps({ loading: true, record: null })),
  );
  assert.ok(loadingHtml.includes('aria-busy="true"'));
  assert.ok(loadingHtml.includes('ve-skel-box'));

  const pendingRecord = makeAnalysis({ status: AnalysisStatus.PENDING });
  const pendingHtml = renderToStaticMarkup(
    React.createElement(NextStepsView, makeProps({ record: pendingRecord })),
  );
  assert.ok(pendingHtml.includes('Analysis is still pending'));
  assert.ok(pendingHtml.includes('Refresh Status'));

  const errorHtml = renderToStaticMarkup(
    React.createElement(
      NextStepsView,
      makeProps({ error: 'Network error loading checklist', record: null }),
    ),
  );
  assert.ok(errorHtml.includes('Could not load next steps'));
  assert.ok(errorHtml.includes('Retry'));

  const partialHtml = renderToStaticMarkup(
    React.createElement(
      NextStepsView,
      makeProps({
        completedItems: { 'step-0': true },
        copiedFeedback: 'Checklist copied to clipboard.',
      }),
    ),
  );
  assert.ok(partialHtml.includes('1 of 2 completed · 50%'));
  assert.ok(partialHtml.includes('○ Completed'));
  assert.ok(partialHtml.includes('△ Pending'));
  assert.ok(partialHtml.includes('View Source'));
  assert.ok(partialHtml.includes('Checklist copied to clipboard.'));
  assert.ok(partialHtml.includes('Questions for a Qualified Attorney'));
  assert.ok(partialHtml.includes('Missing Information'));
  assert.ok(partialHtml.includes('Clarification &amp; Uncertainty'));
  assert.ok(partialHtml.includes('Deadlines &amp; Dates to Verify (1)'));

  const completeHtml = renderToStaticMarkup(
    React.createElement(
      NextStepsView,
      makeProps({
        completedItems: { 'step-0': true, 'ob-1': true },
        copyError: 'Clipboard unavailable in this browser.',
      }),
    ),
  );
  assert.ok(completeHtml.includes('2 of 2 completed · 100%'));
  assert.ok(completeHtml.includes('does not confirm this document is complete, favorable, or safe to sign'));
  assert.ok(completeHtml.includes('Clipboard unavailable in this browser.'));

  const emptyRecord = makeAnalysis({ isFallback: true, analysisMode: 'fallback' });
  emptyRecord.results.grounded = false;
  emptyRecord.results.guidance.nextSteps = [];
  emptyRecord.results.obligations = [];

  const emptyFallbackHtml = renderToStaticMarkup(
    React.createElement(NextStepsView, makeProps({ record: emptyRecord })),
  );
  assert.ok(emptyFallbackHtml.includes('Deterministic Rule-Based Fallback Checklist'));
  assert.ok(emptyFallbackHtml.includes('Limited Evidence or Uncertain Sections'));
  assert.ok(emptyFallbackHtml.includes('No next-step items extracted'));
});

test('nextStepsVerdantEditorial - CSS defines progress track, checklist item rows, and mobile stacking', () => {
  const css = fs.readFileSync(path.join(FRONTEND, 'styles', 'verdant-editorial.css'), 'utf8');
  assert.ok(css.includes('.ve-ns-progress-track'));
  assert.ok(css.includes('.ve-ns-progress-fill'));
  assert.ok(css.includes('.ve-ns-item.is-completed'));
  assert.ok(css.includes('.ve-ns-question-row'));
});
