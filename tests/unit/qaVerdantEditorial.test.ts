import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DocumentQAPanel, {
  DEFAULT_QA_SUGGESTIONS,
  getConfidencePresentation,
  type DocumentQAPanelProps,
} from '../../frontend/src/components/verdant/DocumentQAPanel';
import AnalysisReportView from '../../frontend/src/components/verdant/AnalysisReportView';
import type { AnalysisDocumentRecord, QASessionRecord } from '../../shared/types';
import { AnalysisStatus } from '../../shared/types';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function makeQARecord(overrides: Partial<QASessionRecord> = {}): QASessionRecord {
  return {
    id: 'qa-session-1',
    documentId: 'doc-qa-1',
    userId: 'user-qa-1',
    question: 'What is the early termination notice window?',
    answer: 'Either party must provide 30 days prior written notice.',
    sources: [
      {
        text: 'Tenant may terminate upon thirty (30) days written notice.',
        section: 'Section 6.3',
        page: 4,
      },
    ],
    confidence: 'highly confident',
    isNotPresent: false,
    isFallback: false,
    analysisMode: 'ai',
    modelName: 'gemini-test-fixture',
    timestamp: '2026-04-12T10:15:00.000Z',
    disclaimer: 'Educational purposes only.',
    ...overrides,
  };
}

function makePanelProps(overrides: Partial<DocumentQAPanelProps> = {}): DocumentQAPanelProps {
  const noop = () => {
    // intentional SSR stub callback
  };
  return {
    documentName: 'synthetic-service-agreement.pdf',
    qaHistory: [],
    qaHistoryLoading: false,
    qaHistoryError: null,
    onRetryHistory: noop,
    question: '',
    askingQA: false,
    qaDisabled: false,
    qaDisabledReason: null,
    qaError: null,
    onQuestionChange: noop,
    onAskQuestion: noop,
    onSelectSuggestedQuestion: noop,
    onRetryQuestion: noop,
    onDismissQAError: noop,
    onOpenSource: noop,
    ...overrides,
  };
}

test('qaVerdantEditorial - confidence labels map truthfully without numeric percentages', () => {
  const high = getConfidencePresentation('highly confident');
  const mod = getConfidencePresentation('moderately confident');
  const lim = getConfidencePresentation('limited information');

  assert.equal(high.label, 'Highly confident');
  assert.equal(mod.label, 'Moderately confident');
  assert.equal(lim.label, 'Limited information');
  assert.ok(!high.label.includes('%'));
  assert.ok(!mod.label.includes('%'));
  assert.ok(!lim.label.includes('%'));
});

test('qaVerdantEditorial - renders empty, loading history, history error, generating, disabled, and error+retry states', () => {
  const emptyHtml = renderToStaticMarkup(React.createElement(DocumentQAPanel, makePanelProps()));
  assert.ok(emptyHtml.includes('ACTIVE DOCUMENT CONTEXT'));
  assert.ok(emptyHtml.includes('synthetic-service-agreement.pdf'));
  assert.ok(emptyHtml.includes('Document-Grounded Only'));
  assert.ok(emptyHtml.includes('No questions asked yet'));
  assert.ok(emptyHtml.includes(DEFAULT_QA_SUGGESTIONS[0]));
  assert.ok(emptyHtml.includes('Educational tool only'));

  const loadingHistoryHtml = renderToStaticMarkup(
    React.createElement(DocumentQAPanel, makePanelProps({ qaHistoryLoading: true })),
  );
  assert.ok(loadingHistoryHtml.includes('LOADING CONVERSATION HISTORY'));
  assert.ok(loadingHistoryHtml.includes('ve-skel-box'));

  const historyErrHtml = renderToStaticMarkup(
    React.createElement(
      DocumentQAPanel,
      makePanelProps({ qaHistoryError: 'Could not reach history endpoint' }),
    ),
  );
  assert.ok(historyErrHtml.includes('Could not load previous questions'));
  assert.ok(historyErrHtml.includes('Retry History'));

  const generatingHtml = renderToStaticMarkup(
    React.createElement(
      DocumentQAPanel,
      makePanelProps({ askingQA: true, question: 'What is the deposit?' }),
    ),
  );
  assert.ok(generatingHtml.includes('Checking extracted excerpts in synthetic-service-agreement.pdf'));
  assert.ok(generatingHtml.includes('Duplicate submissions are paused'));
  assert.ok(generatingHtml.includes('Asking…'));

  const disabledHtml = renderToStaticMarkup(
    React.createElement(DocumentQAPanel, makePanelProps({ qaDisabled: true })),
  );
  assert.ok(disabledHtml.includes('Q&amp;A temporarily disabled'));

  const errorHtml = renderToStaticMarkup(
    React.createElement(
      DocumentQAPanel,
      makePanelProps({
        qaError: 'Q&A request failed: Server timed out',
        question: 'When does renewal trigger?',
      }),
    ),
  );
  assert.ok(errorHtml.includes('Could not generate a grounded answer'));
  assert.ok(errorHtml.includes('Retry Question'));
  assert.ok(errorHtml.includes('When does renewal trigger?'));
});

test('qaVerdantEditorial - renders populated history with AI vs fallback badges, not-present callout, and clickable source chips', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      DocumentQAPanel,
      makePanelProps({
        qaHistory: [
          makeQARecord(),
          makeQARecord({
            id: 'qa-session-2',
            question: 'Which state law governs disputes?',
            answer: 'Not clearly stated in the extracted text.',
            confidence: 'limited information',
            isNotPresent: true,
            isFallback: true,
            analysisMode: 'fallback',
            sources: [],
          }),
          makeQARecord({
            id: 'qa-session-3',
            question: 'How does automatic renewal work?',
            confidence: 'moderately confident',
            sources: [
              {
                text: 'Renews for 12 months unless terminated 60 days prior.',
                section: 'Section 4.2',
                page: 3,
              },
            ],
          }),
        ],
      }),
    ),
  );

  assert.ok(html.includes('Conversation History'));
  assert.ok(html.includes('3 pairs'));
  assert.ok(html.includes('AI EXPLANATION (DOCUMENT-GROUNDED)'));
  assert.ok(html.includes('RULE-BASED FALLBACK RESPONSE (DOCUMENT-GROUNDED)'));
  assert.ok(html.includes('INFORMATION NOT PRESENT IN THIS DOCUMENT'));
  assert.ok(html.includes('Highly confident'));
  assert.ok(html.includes('Moderately confident'));
  assert.ok(html.includes('Limited information'));
  assert.ok(html.includes('Citation: Section 6.3 · Unverified p. 4'));
  assert.ok(html.includes('Citation: Section 4.2 · Unverified p. 3'));
});

test('qaVerdantEditorial - AnalysisReportView displays How Q&A Grounding Works rail when activeTab is qa', () => {
  const noop = () => {
    // intentional SSR stub callback
  };
  const record: AnalysisDocumentRecord = {
    id: 'an-1',
    documentId: 'doc-qa-1',
    userId: 'user-qa-1',
    timestamp: '2026-04-12T10:00:00.000Z',
    processingTimeMs: 1800,
    modelName: 'gemini-test-fixture',
    analysisMode: 'ai',
    isFallback: false,
    status: AnalysisStatus.COMPLETE,
    results: {
      summary: 'Synthetic summary.',
      clauses: [],
      obligations: [],
      importantDates: [],
      risks: [],
      guidance: { nextSteps: [], lawyerQuestions: [], clarifications: [] },
      disclaimer: 'For educational purposes only.',
      grounded: true,
    },
  };

  const html = renderToStaticMarkup(
    React.createElement(AnalysisReportView, {
      documentId: 'doc-qa-1',
      record,
      qaHistory: [],
      loading: false,
      analyzing: false,
      error: null,
      actionError: null,
      activeTab: 'qa',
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
      onRetryQuestion: noop,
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
    }),
  );

  assert.ok(html.includes('How Q&amp;A Grounding Works'));
  assert.ok(html.includes('CONFIDENCE LABELS (NOT LEGAL CERTAINTY)'));
});

test('qaVerdantEditorial - CSS defines composer, history cards, citation chips, and print hiding', () => {
  const css = fs.readFileSync(path.join(FRONTEND, 'styles', 'verdant-editorial.css'), 'utf8');
  assert.ok(css.includes('.ve-qa-panel'));
  assert.ok(css.includes('.ve-qa-composer'));
  assert.ok(css.includes('.ve-qa-textarea'));
  assert.ok(css.includes('.ve-qa-answer-box'));
  assert.ok(css.includes('.ve-qa-not-present'));
  assert.ok(css.includes('.ve-qa-cite-btn'));
  assert.ok(css.includes('.ve-qa-legend-list'));
});
