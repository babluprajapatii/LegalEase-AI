import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AnalysisReportView, {
  REPORT_TABS,
  SUGGESTED_QA_QUESTIONS,
  classifyReportError,
  type AnalysisReportViewProps,
} from '../../frontend/src/components/verdant/AnalysisReportView';
import {
  ReportExplainModal,
  ReportSourceModal,
} from '../../frontend/src/components/verdant/ReportModals';
import type { DocumentMetadata } from '../../frontend/src/lib/api';
import type {
  AnalysisDocumentRecord,
  ExplainClauseOutput,
  QASessionRecord,
} from '../../shared/types';
import { AnalysisStatus } from '../../shared/types';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeDocMeta(overrides: Partial<DocumentMetadata> = {}): DocumentMetadata {
  return {
    id: 'doc-report-1',
    userId: 'user-test-1',
    filename: 'synthetic-office-lease-agreement.pdf',
    contentType: 'application/pdf',
    size: 480000,
    uploadDate: new Date('2026-04-12T10:00:00.000Z'),
    processingStatus: 'complete',
    storagePath: 'users/user-test-1/doc-report-1',
    analysisIds: ['analysis-1'],
    ...overrides,
  };
}

function makeAnalysisRecord(
  overrides: Partial<AnalysisDocumentRecord> = {},
): AnalysisDocumentRecord {
  return {
    id: 'analysis-1',
    documentId: 'doc-report-1',
    userId: 'user-test-1',
    timestamp: '2026-04-12T10:05:00.000Z',
    processingTimeMs: 2450,
    modelName: 'gemini-test-fixture',
    analysisMode: 'ai',
    isFallback: false,
    status: AnalysisStatus.COMPLETE,
    results: {
      summary:
        'This commercial rental agreement sets a 24-month fixed term with automatic 12-month renewal unless 90 days written notice is given.',
      clauses: [
        {
          id: 'clause-1',
          name: 'Automatic Renewal Term',
          description: 'Renews automatically for an additional year without early notice.',
          originalText:
            'This Agreement shall automatically renew for successive twelve (12) month terms unless Tenant delivers written notice ninety (90) days prior.',
          page: 3,
          section: 'Section 4.2',
          riskLevel: 'high',
          whyAttention: 'Missing the 90-day window locks the tenant into another full year.',
        },
        {
          id: 'clause-2',
          name: 'Late Fee Schedule',
          description: 'Applies a daily fee after a 5-day grace period.',
          page: 5,
          section: 'Section 7.1',
          riskLevel: 'medium',
        },
      ],
      obligations: [
        {
          id: 'ob-1',
          party: 'Tenant',
          duty: 'Deliver written non-renewal notice prior to notice deadline.',
          section: 'Section 4.2',
          page: 3,
          deadline: '90 days before expiration',
        },
      ],
      importantDates: [
        {
          id: 'date-1',
          date: '90 days prior to term end',
          description: 'Latest written notice date to prevent automatic 12-month renewal.',
          section: 'Section 4.2',
          page: 3,
          actionRequired: 'Send certified written notice if ending lease.',
        },
      ],
      risks: [
        {
          id: 'risk-1',
          clauseName: 'Automatic Renewal Term',
          description: 'Long 90-day opt-out notice window creates lock-in risk.',
          page: 3,
          section: 'Section 4.2',
          riskLevel: 'high',
          whyAttention: 'Short operational delays can trigger a full-year financial commitment.',
          suggestedQuestion: 'Can the renewal notice period be reduced to 30 days?',
        },
        {
          id: 'risk-2',
          clauseName: 'Late Fee Schedule',
          description: 'Compounding daily fee starts on day 6.',
          page: 5,
          section: 'Section 7.1',
          riskLevel: 'medium',
          whyAttention: 'Daily fees can accumulate quickly if payment clears slowly.',
          suggestedQuestion: 'Is there a monthly cap on late payment penalties?',
        },
      ],
      guidance: {
        nextSteps: ['Calendar the 90-day opt-out notice reminder immediately.'],
        lawyerQuestions: ['Ask whether cure periods apply before default remedies trigger.'],
        clarifications: ['Confirm acceptable written notice delivery methods (email vs certified mail).'],
      },
      disclaimer:
        'For educational purposes only. This analysis is not legal advice and does not create an attorney-client relationship.',
      grounded: true,
      uncertaintyNotes: ['Exhibit B floor plan measurements were not included in extracted text.'],
      unpresentInformation: ['Arbitration venue county is omitted from Section 12.'],
    },
    ...overrides,
  };
}

function makeQARecord(overrides: Partial<QASessionRecord> = {}): QASessionRecord {
  return {
    id: 'qa-1',
    documentId: 'doc-report-1',
    userId: 'user-test-1',
    question: 'When does this agreement renew?',
    answer: 'It renews automatically for 12 months unless notice is sent 90 days beforehand.',
    sources: [
      {
        text: 'automatically renew for successive twelve (12) month terms unless Tenant delivers written notice ninety (90) days prior.',
        section: 'Section 4.2',
        page: 3,
      },
    ],
    confidence: 'highly confident',
    isNotPresent: false,
    isFallback: false,
    analysisMode: 'ai',
    timestamp: '2026-04-12T10:10:00.000Z',
    disclaimer: 'Educational purpose only.',
    ...overrides,
  };
}

function makeProps(overrides: Partial<AnalysisReportViewProps> = {}): AnalysisReportViewProps {
  const noop = () => {
    // intentional SSR stub callback
  };
  return {
    documentId: 'doc-report-1',
    record: makeAnalysisRecord(),
    documentMeta: makeDocMeta(),
    qaHistory: [],
    loading: false,
    analyzing: false,
    error: null,
    actionError: null,
    activeTab: 'summary',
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
    onDismissQAError: noop,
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
    ...overrides,
  };
}

test('reportVerdantEditorial - AppShell scopes /documents/[id] cleanly without capturing /next-steps', () => {
  const appShellSrc = readFrontendFile('components/AppShell.tsx');
  assert.ok(appShellSrc.includes('isDocumentReportRoute'));

  const pattern = /^\/documents\/[^/]+$/;
  assert.equal(pattern.test('/documents/abc-123'), true);
  assert.equal(pattern.test('/documents/abc-123/next-steps'), false);
  assert.equal(pattern.test('/compare'), false);
  assert.equal(pattern.test('/settings'), false);
});

test('reportVerdantEditorial - page.tsx preserves ProtectedRoute, auth, real API calls, clipboard, print, and zero fake Stitch records', () => {
  const pageSrc = readFrontendFile('app/documents/[id]/page.tsx');

  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('AnalysisReportView'));
  assert.ok(pageSrc.includes('getAnalysis(token, documentId)'));
  assert.ok(pageSrc.includes('analyzeDocument(token, documentId)'));
  assert.ok(pageSrc.includes('askQuestion(token, documentId, qText)'));
  assert.ok(pageSrc.includes('getQASessions(token, documentId)'));
  assert.ok(pageSrc.includes('explainClause('));
  assert.ok(pageSrc.includes('getDocument(token, documentId)'));
  assert.ok(pageSrc.includes('navigator.clipboard.writeText(brief)'));
  assert.ok(pageSrc.includes('window.print()'));
  assert.ok(!pageSrc.includes('Alex (Illustrative)'));
  assert.ok(!pageSrc.includes('Commercial_Lease_Sample'));
});

test('reportVerdantEditorial - renders loading, pending analysis, document not found, and network error states', () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ loading: true, record: null })),
  );
  assert.ok(loadingHtml.includes('aria-busy="true"'));
  assert.ok(loadingHtml.includes('ve-skel-box'));

  const analyzingHtml = renderToStaticMarkup(
    React.createElement(
      AnalysisReportView,
      makeProps({ loading: false, analyzing: true, record: null }),
    ),
  );
  assert.ok(analyzingHtml.includes('Analyzing your document'));
  assert.ok(analyzingHtml.includes('Back to Documents'));

  assert.equal(classifyReportError('Document not found.'), 'not-found');
  assert.equal(classifyReportError('Unable to reach server due to fetch error'), 'network');

  const notFoundHtml = renderToStaticMarkup(
    React.createElement(
      AnalysisReportView,
      makeProps({ error: 'Document not found.', record: null }),
    ),
  );
  assert.ok(notFoundHtml.includes('Document not found'));
  assert.ok(notFoundHtml.includes('Upload Document'));
  assert.ok(notFoundHtml.includes('Back to Documents'));
  assert.ok(!notFoundHtml.includes('Retry Analysis'));

  const networkErrorHtml = renderToStaticMarkup(
    React.createElement(
      AnalysisReportView,
      makeProps({ error: 'Unable to reach the LegalEase-AI server. Please try again.', record: null }),
    ),
  );
  assert.ok(networkErrorHtml.includes('Connection issue loading report'));
  assert.ok(networkErrorHtml.includes('Retry Analysis'));
});

test('reportVerdantEditorial - distinguishes AI vs Fallback mode, Limited Analysis, No Flags honesty, and Copy status', () => {
  const normalHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ copyState: 'copied' })),
  );
  assert.ok(normalHtml.includes('synthetic-office-lease-agreement.pdf'));
  assert.ok(normalHtml.includes('AI-Generated Report'));
  assert.ok(normalHtml.includes('Source Grounded'));
  assert.ok(normalHtml.includes('Review These First'));
  assert.ok(normalHtml.includes('▲ 1 High'));
  assert.ok(normalHtml.includes('△ 1 Review'));
  assert.ok(normalHtml.includes('CLAUSE INDEX (2)'));
  assert.ok(normalHtml.includes('READING CAVEATS'));
  assert.ok(normalHtml.includes('Unverified page 3'));
  assert.ok(normalHtml.includes('Review brief copied to clipboard.'));
  assert.ok(normalHtml.includes('/documents/doc-report-1/next-steps'));
  assert.ok(normalHtml.includes('/compare?doc1=doc-report-1'));

  const fallbackRecord = makeAnalysisRecord({
    isFallback: true,
    analysisMode: 'fallback',
    modelName: 'deterministic-fallback',
  });
  fallbackRecord.results.grounded = false;
  fallbackRecord.results.risks = [];

  const edgeHtml = renderToStaticMarkup(
    React.createElement(
      AnalysisReportView,
      makeProps({ record: fallbackRecord, copyState: 'error' }),
    ),
  );
  assert.ok(edgeHtml.includes('Deterministic Rule-Based Fallback Active'));
  assert.ok(edgeHtml.includes('Limited Evidence or Uncertain Sections'));
  assert.ok(edgeHtml.includes('No automated review flags returned'));
  assert.ok(edgeHtml.includes('not a safety guarantee'));
  assert.ok(edgeHtml.includes('Clipboard copy is unavailable'));
});

test('reportVerdantEditorial - renders all 6 report tabs including Clauses, Obligations, Dates, Guidance, and Q&A', () => {
  assert.equal(REPORT_TABS.length, 6);

  const clausesHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ activeTab: 'clauses' })),
  );
  assert.ok(clausesHtml.includes('Extracted Clauses (2)'));
  assert.ok(clausesHtml.includes('Explain Clause'));
  assert.ok(clausesHtml.includes('View Source Text'));
  assert.ok(clausesHtml.includes('Unverified page 3'));

  const obligationsHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ activeTab: 'obligations' })),
  );
  assert.ok(obligationsHtml.includes('Obligations &amp; Duties (1)'));
  assert.ok(obligationsHtml.includes('90 days before expiration'));

  const datesHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ activeTab: 'dates' })),
  );
  assert.ok(datesHtml.includes('Key Dates &amp; Deadlines (1)'));
  assert.ok(datesHtml.includes('Send certified written notice'));

  const guidanceHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ activeTab: 'guidance' })),
  );
  assert.ok(guidanceHtml.includes('Recommended Next Steps'));
  assert.ok(guidanceHtml.includes('Questions for an Attorney'));
  assert.ok(guidanceHtml.includes('Clarifications Needed'));

  const emptyQaHtml = renderToStaticMarkup(
    React.createElement(AnalysisReportView, makeProps({ activeTab: 'qa', qaHistory: [] })),
  );
  assert.ok(emptyQaHtml.includes('ACTIVE DOCUMENT CONTEXT'));
  assert.ok(emptyQaHtml.includes('Document-Grounded Only'));
  assert.ok(emptyQaHtml.includes(SUGGESTED_QA_QUESTIONS[0]));

  const populatedQaHtml = renderToStaticMarkup(
    React.createElement(
      AnalysisReportView,
      makeProps({
        activeTab: 'qa',
        qaError: 'Q&A request failed: timeout',
        qaHistory: [
          makeQARecord(),
          makeQARecord({
            id: 'qa-2',
            isFallback: true,
            confidence: 'limited information',
            isNotPresent: true,
          }),
        ],
      }),
    ),
  );
  assert.ok(populatedQaHtml.includes('Q&amp;A request failed: timeout'));
  assert.ok(populatedQaHtml.includes('Highly confident'));
  assert.ok(populatedQaHtml.includes('Limited information'));
  assert.ok(populatedQaHtml.includes('INFORMATION NOT PRESENT IN THIS DOCUMENT'));
  assert.ok(populatedQaHtml.includes('Rule-based fallback'));
});

test('reportVerdantEditorial - Source and Explain Clause modals render honest page labels, loading, error+Retry, and results', () => {
  const noop = () => {
    // intentional modal stub callback
  };

  const sourceExcerptHtml = renderToStaticMarkup(
    React.createElement(ReportSourceModal, {
      citation: {
        title: 'Automatic Renewal Term',
        text: 'Verbatim quote here.',
        section: 'Section 4.2',
        page: 3,
        excerpt: true,
      },
      onClose: noop,
    }),
  );
  assert.ok(sourceExcerptHtml.includes('role="dialog"'));
  assert.ok(sourceExcerptHtml.includes('aria-modal="true"'));
  assert.ok(sourceExcerptHtml.includes('Page 3 (unverified from extracted text)'));
  assert.ok(sourceExcerptHtml.includes('Verbatim reported excerpt'));

  const sourceNoPageHtml = renderToStaticMarkup(
    React.createElement(ReportSourceModal, {
      citation: {
        title: 'Summary Finding',
        text: 'Summary wording only.',
        excerpt: false,
      },
      onClose: noop,
    }),
  );
  assert.ok(sourceNoPageHtml.includes('Page location unavailable'));
  assert.ok(sourceNoPageHtml.includes('exact verbatim clause excerpt is unavailable'));

  const explainLoadingHtml = renderToStaticMarkup(
    React.createElement(ReportExplainModal, {
      target: { clauseName: 'Automatic Renewal Term', originalText: 'Sample text.' },
      loading: true,
      error: null,
      explanation: null,
      onRetry: noop,
      onClose: noop,
    }),
  );
  assert.ok(explainLoadingHtml.includes('Generating plain-language explanation'));
  assert.ok(explainLoadingHtml.includes('Sample text.'));

  const explainErrorHtml = renderToStaticMarkup(
    React.createElement(ReportExplainModal, {
      target: { clauseName: 'Automatic Renewal Term' },
      loading: false,
      error: 'Service timed out',
      explanation: null,
      onRetry: noop,
      onClose: noop,
    }),
  );
  assert.ok(explainErrorHtml.includes('role="alert"'));
  assert.ok(explainErrorHtml.includes('Service timed out'));
  assert.ok(explainErrorHtml.includes('Retry'));

  const explainResult: ExplainClauseOutput = {
    clauseName: 'Automatic Renewal Term',
    originalText: 'Successive twelve month terms.',
    plainExplanation: 'The contract restarts for another year automatically.',
    whyItMatters: 'You could owe another year of rent if you forget notice.',
    whatToClarify: ['Confirm acceptable email notice address.'],
    modelName: 'gemini-test-fixture',
    analysisMode: 'ai',
    isFallback: false,
    disclaimer: 'Educational use only.',
  };

  const explainSuccessHtml = renderToStaticMarkup(
    React.createElement(ReportExplainModal, {
      target: { clauseName: 'Automatic Renewal Term' },
      loading: false,
      error: null,
      explanation: explainResult,
      onRetry: noop,
      onClose: noop,
    }),
  );
  assert.ok(explainSuccessHtml.includes('AI Explanation'));
  assert.ok(explainSuccessHtml.includes('The contract restarts for another year automatically.'));
  assert.ok(explainSuccessHtml.includes('Confirm acceptable email notice address.'));
});

test('reportVerdantEditorial - CSS includes report layout, reduced-motion, and @media print rules', () => {
  const css = fs.readFileSync(path.join(FRONTEND, 'styles', 'verdant-editorial.css'), 'utf8');
  assert.ok(css.includes('.ve-report-grid'));
  assert.ok(css.includes('.ve-report-tablist'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('@media print'));
  assert.ok(css.includes('.ve-report-print-disclaimer'));
  assert.ok(css.includes('overflow-wrap: anywhere'));
});
