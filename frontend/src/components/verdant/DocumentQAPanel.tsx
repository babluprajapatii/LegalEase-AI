'use client';

import React from 'react';
import type { QAConfidence, QASessionRecord } from '../../../../shared/types';
import type { ReportCitation } from './ReportModals';
import {
  IconAlertFlag,
  IconCloseX,
  IconDescriptionFile,
  IconForumQA,
  IconOpenSourceQuote,
  IconRefresh,
  IconSendArrow,
  IconSpinner,
} from './VerdantIcons';

export const DEFAULT_QA_SUGGESTIONS: readonly string[] = [
  'What are my key obligations?',
  'When does this agreement renew or expire?',
  'What fees or financial penalties are mentioned?',
  'Can either party terminate early?',
];

export interface DocumentQAPanelProps {
  documentName: string;
  suggestedQuestions?: string[];
  qaHistory: QASessionRecord[];
  qaHistoryLoading?: boolean;
  qaHistoryError?: string | null;
  onRetryHistory?: () => void;
  question: string;
  askingQA: boolean;
  qaDisabled?: boolean;
  qaDisabledReason?: string | null;
  qaError: string | null;
  onQuestionChange: (value: string) => void;
  onAskQuestion: (event: React.FormEvent) => void;
  onSelectSuggestedQuestion: (suggested: string) => void;
  onRetryQuestion?: () => void;
  onDismissQAError?: () => void;
  onOpenSource: (citation: ReportCitation) => void;
}

export function getConfidencePresentation(confidence: QAConfidence): {
  symbol: string;
  label: string;
  badgeClass: string;
} {
  if (confidence === 'highly confident') {
    return {
      symbol: '○',
      label: 'Highly confident',
      badgeClass: 've-badge ve-badge-risk-low',
    };
  }
  if (confidence === 'moderately confident') {
    return {
      symbol: '△',
      label: 'Moderately confident',
      badgeClass: 've-badge ve-badge-risk-review',
    };
  }
  return {
    symbol: '▲',
    label: 'Limited information',
    badgeClass: 've-badge ve-badge-risk-high',
  };
}

function formatSourceChipLabel(section?: string, page?: number): string {
  const parts: string[] = [];
  if (section) {
    parts.push(section);
  }
  if (typeof page === 'number' && Number.isFinite(page) && page > 0) {
    parts.push(`Unverified p. ${page}`);
  }
  return parts.length > 0 ? `Citation: ${parts.join(' · ')}` : 'View Source Excerpt';
}

export default function DocumentQAPanel({
  documentName,
  suggestedQuestions,
  qaHistory,
  qaHistoryLoading = false,
  qaHistoryError = null,
  onRetryHistory,
  question,
  askingQA,
  qaDisabled = false,
  qaDisabledReason = null,
  qaError,
  onQuestionChange,
  onAskQuestion,
  onSelectSuggestedQuestion,
  onRetryQuestion,
  onDismissQAError,
  onOpenSource,
}: DocumentQAPanelProps) {
  const suggestions =
    suggestedQuestions && suggestedQuestions.length > 0
      ? suggestedQuestions
      : DEFAULT_QA_SUGGESTIONS;

  const isComposerLocked = askingQA || qaDisabled;

  const handleTextareaKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!isComposerLocked && question.trim()) {
        onAskQuestion(event as unknown as React.FormEvent);
      }
    }
  };

  return (
    <div className="ve-report-card ve-qa-panel">
      {/* Active Document Context Banner */}
      <div className="ve-qa-context-card">
        <div className="ve-qa-context-head">
          <div className="ve-qa-context-lead">
            <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
              <IconDescriptionFile size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <p className="ve-mono-sm ve-report-eyebrow">ACTIVE DOCUMENT CONTEXT</p>
              <h2 className="ve-headline-sm ve-qa-context-title">{documentName}</h2>
            </div>
          </div>
          <span className="ve-qa-grounding-pill ve-mono-sm">
            <span className="ve-dash-dot" aria-hidden="true" />
            <span>Document-Grounded Only</span>
          </span>
        </div>
        <p className="ve-body-lg ve-finding-why" style={{ margin: 0 }}>
          Questions are answered solely from extracted text in this document for educational
          comprehension — never from external legal databases or general legal advice.
        </p>
      </div>

      {/* Suggested Questions Relevant to Document */}
      <div className="ve-qa-suggestions ve-print-hidden">
        <span className="ve-mono-sm ve-report-eyebrow">SUGGESTED QUESTIONS FOR THIS DOCUMENT</span>
        <div className="ve-qa-suggest-grid">
          {suggestions.map((item) => (
            <button
              key={item}
              type="button"
              disabled={isComposerLocked}
              onClick={() => onSelectSuggestedQuestion(item)}
              className="ve-qa-suggest-btn ve-label-lg"
            >
              <IconForumQA size={15} />
              <span>{item}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Question Composer */}
      <form onSubmit={onAskQuestion} className="ve-qa-composer ve-print-hidden" noValidate>
        <label htmlFor="ve-qa-question-input" className="ve-label-lg">
          Ask a question grounded in {documentName}
        </label>
        <textarea
          id="ve-qa-question-input"
          rows={2}
          maxLength={2000}
          value={question}
          disabled={isComposerLocked}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={handleTextareaKeyDown}
          placeholder="Ask about a clause, obligation, fee, or notice deadline…"
          className="ve-qa-textarea ve-body-lg"
        />
        <div className="ve-qa-composer-foot">
          <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
            Grounded in extracted text only · Press Enter to send (Shift+Enter for new line)
          </span>
          <button
            type="submit"
            disabled={isComposerLocked || !question.trim()}
            className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
          >
            {askingQA ? (
              <>
                <IconSpinner size={16} className="ve-auth-spinner" />
                <span>Asking…</span>
              </>
            ) : (
              <>
                <IconSendArrow size={15} />
                <span>Ask Question</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Temporarily Disabled Notice */}
      {qaDisabled ? (
        <div role="status" className="ve-report-banner is-warning">
          <div className="ve-report-banner-body">
            <IconAlertFlag size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">△ Q&amp;A temporarily disabled</p>
              <p className="ve-body-lg">
                {qaDisabledReason ||
                  'Text extraction for this document is still in progress. Question answering unlocks once extracted excerpts are ready.'}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Generating Answer State */}
      {askingQA ? (
        <div role="status" aria-live="polite" aria-busy="true" className="ve-qa-loading-card">
          <div className="ve-report-banner-body">
            <IconSpinner size={18} className="ve-auth-spinner" />
            <span className="ve-label-lg" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
              Checking extracted excerpts in {documentName}…
            </span>
          </div>
          <div className="ve-skel-box ve-skel-line-lg" />
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '58%' }} />
          <p className="ve-mono-sm" style={{ margin: 0, color: 'var(--ve-color-on-surface-muted)' }}>
            Duplicate submissions are paused while grounding the answer.
          </p>
        </div>
      ) : null}

      {/* Network or Processing Error + Retry */}
      {qaError ? (
        <div role="alert" className="ve-report-banner is-danger">
          <div className="ve-report-banner-body">
            <IconAlertFlag size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">▲ Could not generate a grounded answer</p>
              <p className="ve-body-lg">{qaError}</p>
              {onRetryQuestion ? (
                <div className="ve-finding-actions" style={{ paddingTop: '8px' }}>
                  <button
                    type="button"
                    disabled={askingQA}
                    onClick={onRetryQuestion}
                    className="ve-btn ve-btn-primary ve-label-lg ve-report-inline-btn"
                  >
                    <IconRefresh size={15} />
                    <span>Retry Question</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          {onDismissQAError ? (
            <button
              type="button"
              onClick={onDismissQAError}
              aria-label="Dismiss Q&A error"
              className="ve-docs-banner-dismiss"
            >
              <IconCloseX size={18} />
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Loading Conversation History State */}
      {qaHistoryLoading ? (
        <div role="status" aria-busy="true" className="ve-qa-loading-card">
          <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
            LOADING CONVERSATION HISTORY…
          </span>
          <div className="ve-skel-box ve-skel-line-lg" />
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '50%' }} />
        </div>
      ) : null}

      {/* History Fetch Error */}
      {!qaHistoryLoading && qaHistoryError ? (
        <div role="alert" className="ve-report-banner is-warning">
          <div className="ve-report-banner-body">
            <IconAlertFlag size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">Could not load previous questions</p>
              <p className="ve-body-lg">{qaHistoryError}</p>
              {onRetryHistory ? (
                <div className="ve-finding-actions" style={{ paddingTop: '8px' }}>
                  <button
                    type="button"
                    onClick={onRetryHistory}
                    className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                  >
                    <IconRefresh size={15} />
                    <span>Retry History</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Empty Conversation State */}
      {!qaHistoryLoading && !qaHistoryError && qaHistory.length === 0 ? (
        <div className="ve-qa-empty-card">
          <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
            <IconForumQA size={20} />
          </div>
          <h3 className="ve-headline-sm" style={{ margin: 0 }}>
            No questions asked yet
          </h3>
          <p className="ve-body-lg ve-finding-why" style={{ maxWidth: '540px' }}>
            Select a suggested question above or ask your own question about {documentName}. Every
            answer cites extracted excerpts or clearly states when information is missing.
          </p>
        </div>
      ) : null}

      {/* Conversation History */}
      {!qaHistoryLoading && qaHistory.length > 0 ? (
        <section aria-label="Question and answer history" className="ve-qa-history-section">
          <div className="ve-qa-history-head">
            <h3 className="ve-headline-sm" style={{ margin: 0 }}>
              Conversation History
            </h3>
            <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
              {qaHistory.length} {qaHistory.length === 1 ? 'pair' : 'pairs'}
            </span>
          </div>

          <div className="ve-finding-list">
            {qaHistory.map((qa) => {
              const qaFallback = Boolean(
                qa.isFallback ||
                  qa.analysisMode === 'fallback' ||
                  qa.modelName?.includes('fallback'),
              );
              const conf = getConfidencePresentation(qa.confidence);

              return (
                <article key={qa.id} className="ve-qa-card">
                  {/* Question Message */}
                  <div className="ve-qa-question-head">
                    <div className="ve-qa-question-row">
                      <span className="ve-qa-q-badge ve-mono-sm" aria-hidden="true">
                        Q
                      </span>
                      <h4 className="ve-body-lg ve-qa-question-title">{qa.question}</h4>
                    </div>
                    <div className="ve-attention-counts">
                      {qaFallback ? (
                        <span className="ve-status-pill ve-status-pill--progress ve-mono-sm">
                          △ Rule-based fallback
                        </span>
                      ) : null}
                      {qaFallback && qa.providerStatus && qa.providerStatus !== 'ok' ? (
                        <span className="ve-report-meta-chip ve-mono-sm">
                          Status: {qa.providerStatus}
                        </span>
                      ) : null}
                      <span className={conf.badgeClass}>
                        <span aria-hidden="true">{conf.symbol}</span>
                        <span>{conf.label}</span>
                      </span>
                    </div>
                  </div>

                  {/* Document-Grounded Answer */}
                  <div className={`ve-qa-answer-box${qaFallback ? ' is-fallback' : ''}`}>
                    <span
                      className="ve-mono-sm"
                      style={{
                        color: qaFallback
                          ? 'var(--ve-color-risk-review)'
                          : 'var(--ve-color-on-ai-surface)',
                      }}
                    >
                      {qaFallback
                        ? 'RULE-BASED FALLBACK RESPONSE (DOCUMENT-GROUNDED)'
                        : 'AI EXPLANATION (DOCUMENT-GROUNDED)'}
                    </span>
                    <p className="ve-body-lg ve-qa-answer-copy">{qa.answer}</p>
                  </div>

                  {/* Explicit Information Not Present Callout */}
                  {qa.isNotPresent ? (
                    <div className="ve-qa-not-present">
                      <span className="ve-mono-sm" style={{ color: 'var(--ve-color-risk-high)' }}>
                        ▲ INFORMATION NOT PRESENT IN THIS DOCUMENT
                      </span>
                      <p className="ve-body-lg ve-qa-answer-copy">
                        The extracted text of {documentName} does not clearly state this detail.
                        Confirm against the full signed file or with a qualified attorney.
                      </p>
                    </div>
                  ) : null}

                  {/* Grounded Source Excerpts + Clickable Citation Dialog Buttons */}
                  {qa.sources && qa.sources.length > 0 ? (
                    <div className="ve-qa-sources-list">
                      <span className="ve-mono-sm ve-report-eyebrow">ORIGINAL SOURCE EXCERPTS</span>
                      {qa.sources.map((src, sIdx) => (
                        <React.Fragment key={sIdx}>
                          <blockquote className="ve-excerpt-quote ve-excerpt-md">
                            {src.text}
                          </blockquote>
                          {src.citationVerified === false ? (
                            <span className="ve-mono-sm ve-finding-loc">
                              △ Unverified excerpt — confirm against original file
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSource({
                                title: src.section
                                  ? `Citation: ${src.section}`
                                  : `Source Excerpt (${qa.question})`,
                                text: src.text,
                                section: src.section,
                                page: src.page,
                                excerpt: true,
                              })
                            }
                            className="ve-qa-cite-btn ve-mono-sm ve-print-hidden"
                          >
                            <IconOpenSourceQuote size={15} />
                            <span>{formatSourceChipLabel(src.section, src.page)}</span>
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Persistent Educational Notice */}
      <p className="ve-qa-panel-footer ve-mono-sm">
        Educational tool only · Answers reflect only text present in {documentName} and are not
        legal advice.
      </p>
    </div>
  );
}
