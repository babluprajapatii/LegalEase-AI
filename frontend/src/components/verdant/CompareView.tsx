'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { DocumentMetadata } from '../../lib/api';
import type {
  ChangeType,
  ComparisonDifference,
  ComparisonRecord,
  RiskLevel,
} from '../../../../shared/types';
import { formatDocumentDate, formatFileSize } from './DashboardView';
import { getExtensionBadge } from './UploadView';
import { ReportSourceModal, type ReportCitation } from './ReportModals';
import {
  IconAlertFlag,
  IconCompareArrows,
  IconFolderOpen,
  IconInfoCircle,
  IconOpenSourceQuote,
  IconRefresh,
  IconSpinner,
  IconSwapArrows,
  IconUploadFile,
} from './VerdantIcons';

export interface CompareViewProps {
  documents: DocumentMetadata[];
  loadingDocs: boolean;
  fetchError: string | null;
  selectedDocA: string;
  selectedDocB: string;
  comparing: boolean;
  comparisonResult: ComparisonRecord | null;
  error: string | null;
  comparisonsHistory: ComparisonRecord[];
  historyLoading: boolean;
  historyError: string | null;
  onSelectDocA: (id: string) => void;
  onSelectDocB: (id: string) => void;
  onSwapDocs: () => void;
  onRunComparison: () => void;
  onRetryDocs: () => void;
  onRetryComparison: () => void;
  onRetryHistory: () => void;
  onSelectHistoryItem: (record: ComparisonRecord) => void;
}

export function getChangeBadge(changeType: ChangeType | 'unchanged'): {
  symbol: string;
  label: string;
  className: string;
} {
  switch (changeType) {
    case 'added':
      return {
        symbol: '+',
        label: '+ Added',
        className: 've-status-pill ve-status-pill--complete ve-mono-sm',
      };
    case 'removed':
      return {
        symbol: '−',
        label: '− Removed',
        className: 've-status-pill ve-status-pill--failed ve-mono-sm',
      };
    case 'modified':
      return {
        symbol: '~',
        label: '~ Modified',
        className: 've-status-pill ve-status-pill--progress ve-mono-sm',
      };
    default:
      return {
        symbol: '○',
        label: '○ Unchanged',
        className: 've-attention-pill is-neutral ve-mono-sm',
      };
  }
}

export function getRiskBadgePresentation(level: RiskLevel): {
  symbol: string;
  label: string;
  badgeClass: string;
  toneClass: string;
} {
  if (level === 'high') {
    return {
      symbol: '▲',
      label: 'High attention',
      badgeClass: 've-badge ve-badge-risk-high',
      toneClass: 'is-high',
    };
  }
  if (level === 'medium') {
    return {
      symbol: '△',
      label: 'Review attention',
      badgeClass: 've-badge ve-badge-risk-review',
      toneClass: 'is-medium',
    };
  }
  return {
    symbol: '○',
    label: 'Low attention',
    badgeClass: 've-badge ve-badge-risk-low',
    toneClass: 'is-low',
  };
}

function formatDocMetaLine(doc: DocumentMetadata | undefined): string {
  if (!doc) return '';
  const ext = getExtensionBadge(doc.filename);
  const size = formatFileSize(doc.size);
  const status = doc.processingStatus ? doc.processingStatus.toUpperCase() : 'UNKNOWN';
  return `${ext} · ${size} · Status: ${status}`;
}

export default function CompareView({
  documents,
  loadingDocs,
  fetchError,
  selectedDocA,
  selectedDocB,
  comparing,
  comparisonResult,
  error,
  comparisonsHistory,
  historyLoading,
  historyError,
  onSelectDocA,
  onSelectDocB,
  onSwapDocs,
  onRunComparison,
  onRetryDocs,
  onRetryComparison,
  onRetryHistory,
  onSelectHistoryItem,
}: CompareViewProps) {
  const [sourceCitation, setSourceCitation] = useState<ReportCitation | null>(null);
  const [highlightedDiffId, setHighlightedDiffId] = useState<string | null>(null);

  const docAObj = documents.find((d) => d.id === selectedDocA);
  const docBObj = documents.find((d) => d.id === selectedDocB);
  const isDuplicateSelection = Boolean(selectedDocA && selectedDocB && selectedDocA === selectedDocB);
  const hasIncompleteSelection = Boolean(
    (docAObj && docAObj.processingStatus !== 'complete') ||
      (docBObj && docBObj.processingStatus !== 'complete'),
  );

  const handleJumpToDiff = (diffId: string) => {
    setHighlightedDiffId(diffId);
    const el = document.getElementById(`ve-diff-${diffId}`);
    if (el) {
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
    }
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onRunComparison();
  };

  const results = comparisonResult?.results;
  const isFallbackMode = Boolean(
    results &&
      (results.isFallback ||
        results.analysisMode === 'fallback' ||
        results.modelName?.includes('fallback')),
  );
  const compareProviderStatus =
    results?.providerStatus && results.providerStatus !== 'ok' ? results.providerStatus : null;
  const diffs: ComparisonDifference[] = results?.differences ?? [];
  const reviewFirstDiffs = diffs.filter(
    (d) => d.riskImpact === 'high' || d.riskImpact === 'medium',
  );

  return (
    <div className="ve-compare-root">
      {/* Masthead */}
      <header className="ve-compare-masthead">
        <div className="ve-compare-masthead-copy">
          <div className="ve-compare-eyebrow-row">
            <span className="ve-dash-dot" aria-hidden="true" />
            <span className="ve-mono-sm ve-report-eyebrow">SIDE-BY-SIDE CLAUSE COMPARISON</span>
          </div>
          <h1 className="ve-headline-lg" style={{ margin: 0 }}>
            Compare Documents
          </h1>
          <p className="ve-body-lg ve-dash-subtitle">
            Review clause-level differences, plain-language impacts, and attention priorities
            between an original document and a revised draft.
          </p>
        </div>
      </header>

      {/* Loading Documents Skeleton */}
      {loadingDocs ? (
        <section
          role="status"
          aria-busy="true"
          aria-label="Loading documents for comparison"
          className="ve-report-card"
        >
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '210px' }} />
          <div className="ve-compare-ab-grid">
            <div className="ve-skel-box" style={{ height: '64px', borderRadius: '10px' }} />
            <div className="ve-skel-box" style={{ height: '64px', borderRadius: '10px' }} />
          </div>
        </section>
      ) : null}

      {/* Document List Fetch Error */}
      {!loadingDocs && fetchError ? (
        <section role="alert" className="ve-dash-state-card">
          <div className="ve-dialog-icon" aria-hidden="true">
            <span className="ve-mono-sm">▲</span>
          </div>
          <h2 className="ve-headline-sm">Could not load your documents</h2>
          <p className="ve-body-lg">{fetchError}</p>
          <button
            type="button"
            onClick={onRetryDocs}
            className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
          >
            <IconRefresh size={16} />
            <span>Retry</span>
          </button>
        </section>
      ) : null}

      {/* Empty (< 1 document) or Insufficient (1 document) State */}
      {!loadingDocs && !fetchError && documents.length < 2 ? (
        <section className="ve-dash-state-card">
          <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
            <IconFolderOpen size={20} />
          </div>
          <h2 className="ve-headline-sm">
            {documents.length === 0
              ? 'No documents available to compare'
              : 'Upload at least two documents to compare'}
          </h2>
          <p className="ve-body-lg" style={{ maxWidth: '540px' }}>
            {documents.length === 0
              ? 'Your workspace does not have any uploaded documents yet. Upload two PDF, DOCX, or TXT files to compare clauses side-by-side.'
              : 'You currently have 1 document in your workspace. Upload a second document or revised draft to run a comparison.'}
          </p>
          <Link href="/upload" className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn">
            <IconUploadFile size={16} />
            <span>Upload Document</span>
          </Link>
        </section>
      ) : null}

      {/* Document Selection & Controls (>= 2 documents) */}
      {!loadingDocs && !fetchError && documents.length >= 2 ? (
        <section aria-labelledby="ve-compare-select-heading" className="ve-report-card">
          <h2
            id="ve-compare-select-heading"
            className="ve-headline-sm ve-report-section-title"
          >
            Select Documents to Compare
          </h2>

          <form onSubmit={handleFormSubmit} className="ve-compare-form" noValidate>
            <div className="ve-compare-field">
              <label htmlFor="doc-a-select" className="ve-label-lg ve-compare-label">
                <span className="ve-compare-doc-badge is-a ve-mono-sm" aria-hidden="true">
                  A
                </span>
                <span>Original Document A</span>
              </label>
              <select
                id="doc-a-select"
                value={selectedDocA}
                disabled={comparing}
                onChange={(event) => onSelectDocA(event.target.value)}
                className="ve-compare-select ve-body-lg"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename} ({doc.processingStatus})
                  </option>
                ))}
              </select>
              <span className="ve-mono-sm ve-compare-doc-meta">{formatDocMetaLine(docAObj)}</span>
            </div>

            <button
              type="button"
              onClick={onSwapDocs}
              disabled={comparing || !selectedDocA || !selectedDocB}
              aria-label="Swap Document A and Document B"
              title="Swap Document A and Document B"
              className="ve-compare-swap-btn"
            >
              <IconSwapArrows size={18} />
            </button>

            <div className="ve-compare-field">
              <label htmlFor="doc-b-select" className="ve-label-lg ve-compare-label">
                <span className="ve-compare-doc-badge is-b ve-mono-sm" aria-hidden="true">
                  B
                </span>
                <span>Revised Document B</span>
              </label>
              <select
                id="doc-b-select"
                value={selectedDocB}
                disabled={comparing}
                onChange={(event) => onSelectDocB(event.target.value)}
                className="ve-compare-select ve-body-lg"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename} ({doc.processingStatus})
                  </option>
                ))}
              </select>
              <span className="ve-mono-sm ve-compare-doc-meta">{formatDocMetaLine(docBObj)}</span>
            </div>

            <div className="ve-compare-submit-wrap">
              <button
                type="submit"
                disabled={comparing || isDuplicateSelection || !selectedDocA || !selectedDocB}
                aria-busy={comparing}
                className="ve-btn ve-btn-primary ve-label-lg ve-compare-submit-btn"
              >
                {comparing ? (
                  <>
                    <IconSpinner size={16} className="ve-auth-spinner" />
                    <span>Running Comparison…</span>
                  </>
                ) : (
                  <>
                    <IconCompareArrows size={16} />
                    <span>Compare Documents</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {isDuplicateSelection ? (
            <div role="alert" className="ve-report-banner is-danger">
              <div className="ve-report-banner-body">
                <IconAlertFlag size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">Select two different documents to compare.</p>
                </div>
              </div>
            </div>
          ) : null}

          {hasIncompleteSelection && !isDuplicateSelection ? (
            <div role="status" className="ve-report-banner is-warning">
              <div className="ve-report-banner-body">
                <IconAlertFlag size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">△ Incomplete Document Processing</p>
                  <p className="ve-body-lg">
                    One or both selected documents have not finished full processing yet. Clause
                    alignment may be partial until extraction completes.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Educational Disclaimer */}
      <aside aria-label="Educational disclaimer" className="ve-report-banner is-disclaimer">
        <div className="ve-report-banner-body">
          <IconInfoCircle size={18} />
          <div className="ve-report-banner-text">
            <p className="ve-body-lg">
              For educational purposes only. This is not legal advice; consult a qualified attorney
              for advice about your situation.
            </p>
          </div>
        </div>
      </aside>

      {/* Comparison In Progress */}
      {comparing ? (
        <section role="status" aria-busy="true" className="ve-report-card">
          <div className="ve-report-banner-body">
            <IconSpinner size={18} className="ve-auth-spinner" />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">
                Comparing {docAObj?.filename || 'Document A'} and{' '}
                {docBObj?.filename || 'Document B'}…
              </p>
              <p className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                Aligning added, removed, and modified clauses. Controls are disabled until complete.
              </p>
            </div>
          </div>
          <div className="ve-compare-ab-grid">
            <div className="ve-skel-box" style={{ height: '104px', borderRadius: '12px' }} />
            <div className="ve-skel-box" style={{ height: '104px', borderRadius: '12px' }} />
          </div>
        </section>
      ) : null}

      {/* Comparison Request Error + Retry */}
      {!comparing && error ? (
        <section role="alert" className="ve-report-banner is-danger">
          <div className="ve-report-banner-body">
            <IconAlertFlag size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">▲ Could not complete document comparison</p>
              <p className="ve-body-lg">{error}</p>
              {!isDuplicateSelection && selectedDocA && selectedDocB ? (
                <div className="ve-finding-actions" style={{ paddingTop: '8px' }}>
                  <button
                    type="button"
                    onClick={onRetryComparison}
                    className="ve-btn ve-btn-primary ve-label-lg ve-report-inline-btn"
                  >
                    <IconRefresh size={15} />
                    <span>Retry Comparison</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* Comparison Results */}
      {!comparing && comparisonResult && results ? (
        <div className="ve-compare-root">
          {/* Compatibility Warning & Fallback / AI Indicator Banners */}
          {isFallbackMode ? (
            <div role="status" className="ve-report-banner is-warning">
              <div className="ve-report-banner-body">
                <IconAlertFlag size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">Deterministic Rule-Based Fallback Comparison</p>
                  <p className="ve-body-lg">
                    Live AI comparison was unavailable, so automated pattern matching (
                    {results.modelName || 'deterministic-fallback'}
                    {compareProviderStatus ? ` · provider status: ${compareProviderStatus}` : ''})
                    compared these excerpts. Verify clause changes against your original files.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {results.partialAnalysis ? (
            <div role="status" className="ve-report-banner is-warning">
              <div className="ve-report-banner-body">
                <IconAlertFlag size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">△ Partial Comparison Analysis</p>
                  <p className="ve-body-lg">
                    One or both documents exceeded the comparison window or returned partial
                    coverage. Review omitted sections directly in the source files.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {results.typeCompatibilityWarning ? (
            <div role="status" className="ve-report-banner is-warning">
              <div className="ve-report-banner-body">
                <IconAlertFlag size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">△ Limited Analysis · Compatibility Notice</p>
                  <p className="ve-body-lg">{results.typeCompatibilityWarning}</p>
                </div>
              </div>
            </div>
          ) : null}

          {/* Plain-Language Overall Summary + Counters */}
          <section aria-labelledby="ve-compare-summary-heading" className="ve-report-card">
            <div className="ve-report-section-head">
              <div>
                <p className="ve-mono-sm ve-report-eyebrow">
                  {comparisonResult.documentTitle1} vs. {comparisonResult.documentTitle2}
                </p>
                <h2
                  id="ve-compare-summary-heading"
                  className="ve-headline-sm ve-report-section-title"
                >
                  Plain-Language Summary of Changes
                </h2>
              </div>

              <div className="ve-attention-counts">
                <span
                  className={`ve-status-pill ve-mono-sm ${
                    isFallbackMode ? 've-status-pill--progress' : 've-status-pill--complete'
                  }`}
                >
                  {isFallbackMode ? '△ Rule-Based Fallback' : '○ AI Comparison'}
                </span>
                <span className="ve-status-pill ve-status-pill--complete ve-mono-sm">
                  + Added {results.addedCount}
                </span>
                <span className="ve-status-pill ve-status-pill--failed ve-mono-sm">
                  − Removed {results.removedCount}
                </span>
                <span className="ve-status-pill ve-status-pill--progress ve-mono-sm">
                  ~ Modified {results.modifiedCount}
                </span>
              </div>
            </div>

            <p className="ve-body-lg ve-report-summary-copy">{results.summary}</p>

            {reviewFirstDiffs.length > 0 ? (
              <div className="ve-qa-context-card">
                <span className="ve-mono-sm ve-report-eyebrow">CHANGES TO REVIEW FIRST</span>
                <div className="ve-qa-suggest-grid">
                  {reviewFirstDiffs.map((diff) => {
                    const risk = getRiskBadgePresentation(diff.riskImpact);
                    return (
                      <button
                        key={diff.id}
                        type="button"
                        onClick={() => handleJumpToDiff(diff.id)}
                        className="ve-compare-jump-chip ve-label-lg"
                      >
                        <span aria-hidden="true">{risk.symbol}</span>
                        <span>
                          {diff.title}
                          {diff.section ? ` (${diff.section})` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>

          {/* No Significant Differences State */}
          {diffs.length === 0 ? (
            <section className="ve-report-card">
              <h2 className="ve-headline-sm ve-report-section-title">
                No significant differences identified
              </h2>
              <p className="ve-body-lg ve-finding-copy">
                Automated comparison found no material clause differences between these two
                extracted texts. Always review the full original files directly before signing or
                relying on an absence of flagged changes.
              </p>
            </section>
          ) : (
            <section aria-label="Section-by-section clause differences" className="ve-finding-list">
              <div className="ve-report-section-head">
                <h2 className="ve-headline-sm ve-report-section-title">
                  Section-by-Section Differences
                </h2>
                <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                  {diffs.length} {diffs.length === 1 ? 'difference' : 'differences'} aligned
                </span>
              </div>

              {diffs.map((diff) => {
                const change = getChangeBadge(diff.changeType);
                const risk = getRiskBadgePresentation(diff.riskImpact);
                const isHighlighted = highlightedDiffId === diff.id;

                return (
                  <article
                    key={diff.id}
                    id={`ve-diff-${diff.id}`}
                    className={`ve-report-card${isHighlighted ? ' is-highlighted' : ''}`}
                    style={
                      isHighlighted
                        ? {
                            borderColor: 'var(--ve-color-primary)',
                            boxShadow: '0 0 0 2px rgba(24, 61, 50, 0.14)',
                          }
                        : undefined
                    }
                  >
                    <div className="ve-finding-top">
                      <div className="ve-finding-title-wrap">
                        <div className="ve-attention-counts">
                          <span className={change.className}>{change.label}</span>
                          <span className="ve-report-meta-chip ve-mono-sm">{diff.category}</span>
                          {diff.section ? (
                            <span className="ve-mono-sm ve-finding-loc">{diff.section}</span>
                          ) : null}
                        </div>
                        <h3 className="ve-headline-sm ve-finding-title" style={{ marginTop: '6px' }}>
                          {diff.title}
                        </h3>
                      </div>

                      <span className={risk.badgeClass}>
                        <span aria-hidden="true">{risk.symbol}</span>
                        <span>{risk.label}</span>
                      </span>
                    </div>

                    <div className="ve-compare-ab-grid">
                      {/* Original Document A */}
                      <div className="ve-compare-side-card">
                        <div className="ve-compare-side-head">
                          <span className="ve-mono-sm ve-report-eyebrow">ORIGINAL DOCUMENT A</span>
                          {diff.docAText ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSourceCitation({
                                  title: `${diff.title} — ${comparisonResult.documentTitle1}`,
                                  text: diff.docAText || '',
                                  section: diff.section,
                                  excerpt: true,
                                })
                              }
                              className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                            >
                              <IconOpenSourceQuote size={14} />
                              <span>Source A</span>
                            </button>
                          ) : null}
                        </div>
                        {diff.docAText ? (
                          <blockquote className="ve-excerpt-quote ve-excerpt-md ve-compare-excerpt">
                            {diff.changeType === 'removed' ? (
                              <mark className="ve-compare-mark-a">{diff.docAText}</mark>
                            ) : (
                              diff.docAText
                            )}
                          </blockquote>
                        ) : (
                          <p className="ve-body-lg ve-finding-why" style={{ fontStyle: 'italic' }}>
                            Clause not present in Original Document A excerpt.
                          </p>
                        )}
                        {diff.docACitationVerified === false ? (
                          <span className="ve-mono-sm ve-finding-loc">
                            △ Excerpt unverified in Document A
                          </span>
                        ) : null}
                      </div>

                      {/* Revised Document B */}
                      <div className="ve-compare-side-card">
                        <div className="ve-compare-side-head">
                          <span
                            className="ve-mono-sm"
                            style={{ color: 'var(--ve-color-on-ai-surface)' }}
                          >
                            REVISED DOCUMENT B
                          </span>
                          {diff.docBText ? (
                            <button
                              type="button"
                              onClick={() =>
                                setSourceCitation({
                                  title: `${diff.title} — ${comparisonResult.documentTitle2}`,
                                  text: diff.docBText || '',
                                  section: diff.section,
                                  excerpt: true,
                                })
                              }
                              className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                            >
                              <IconOpenSourceQuote size={14} />
                              <span>Source B</span>
                            </button>
                          ) : null}
                        </div>
                        {diff.docBText ? (
                          <blockquote className="ve-excerpt-quote ve-excerpt-md ve-compare-excerpt">
                            {diff.changeType === 'added' ? (
                              <mark className="ve-compare-mark-b">{diff.docBText}</mark>
                            ) : (
                              diff.docBText
                            )}
                          </blockquote>
                        ) : (
                          <p className="ve-body-lg ve-finding-why" style={{ fontStyle: 'italic' }}>
                            Provision omitted or removed in Revised Document B.
                          </p>
                        )}
                        {diff.docBCitationVerified === false ? (
                          <span className="ve-mono-sm ve-finding-loc">
                            △ Excerpt unverified in Document B
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="ve-qa-answer-box">
                      <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
                        EXPLANATION &amp; RISK IMPACT
                      </span>
                      <p className="ve-body-lg ve-qa-answer-copy">{diff.explanation}</p>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {results.nextSteps && results.nextSteps.length > 0 ? (
            <section className="ve-report-card">
              <h2 className="ve-headline-sm ve-report-section-title">Recommended Follow-Up</h2>
              <ul className="ve-guidance-list ve-body-lg">
                {results.nextSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}>
            {results.disclaimer}
          </p>
        </div>
      ) : null}

      {/* Previous Comparisons History */}
      <section aria-labelledby="ve-compare-history-heading" className="ve-report-card">
        <div className="ve-report-section-head">
          <h2 id="ve-compare-history-heading" className="ve-headline-sm ve-report-section-title">
            Previous Comparisons
          </h2>
          {!historyLoading && !historyError ? (
            <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
              {comparisonsHistory.length} saved
            </span>
          ) : null}
        </div>

        {historyLoading ? (
          <div role="status" aria-busy="true" className="ve-qa-loading-card">
            <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
              LOADING PREVIOUS COMPARISONS…
            </span>
            <div className="ve-skel-box ve-skel-line-lg" />
            <div className="ve-skel-box ve-skel-line-sm" style={{ width: '48%' }} />
          </div>
        ) : null}

        {!historyLoading && historyError ? (
          <div role="alert" className="ve-report-banner is-warning">
            <div className="ve-report-banner-body">
              <IconAlertFlag size={18} />
              <div className="ve-report-banner-text">
                <p className="ve-label-lg">Could not load previous comparisons</p>
                <p className="ve-body-lg">{historyError}</p>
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
              </div>
            </div>
          </div>
        ) : null}

        {!historyLoading && !historyError && comparisonsHistory.length === 0 ? (
          <p className="ve-body-lg ve-finding-why">
            No previous comparisons saved yet. Select two documents above and run a comparison to
            save it here.
          </p>
        ) : null}

        {!historyLoading && !historyError && comparisonsHistory.length > 0 ? (
          <div className="ve-finding-list">
            {comparisonsHistory.slice(0, 6).map((item) => {
              const isSelected = comparisonResult?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`ve-compare-history-row${isSelected ? ' is-active' : ''}`}
                >
                  <div className="ve-compare-history-copy">
                    <span className="ve-label-lg ve-compare-history-title">
                      {item.documentTitle1} vs. {item.documentTitle2}
                    </span>
                    <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                      {formatDocumentDate(item.timestamp)} · +{item.results.addedCount} / −
                      {item.results.removedCount} / ~{item.results.modifiedCount}
                      {item.results.isFallback ? ' · Rule-based fallback' : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectHistoryItem(item)}
                    className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                  >
                    {isSelected ? 'Viewing' : 'Open'}
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      <ReportSourceModal citation={sourceCitation} onClose={() => setSourceCitation(null)} />
    </div>
  );
}
