'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { DocumentMetadata } from '../../lib/api';
import type {
  AnalysisDocumentRecord,
  ClauseItem,
  ExplainClauseOutput,
  QASessionRecord,
  RiskLevel,
} from '../../../../shared/types';
import { formatDocumentDate, formatFileSize } from './DashboardView';
import { getExtensionBadge } from './UploadView';
import {
  ReportExplainModal,
  ReportSourceModal,
  type ExplainTarget,
  type ReportCitation,
} from './ReportModals';
import {
  IconAlertFlag,
  IconArrowBack,
  IconCalendarDate,
  IconChecklistNext,
  IconChevronNext,
  IconCloseX,
  IconCompareArrows,
  IconCopyBrief,
  IconFolderOpen,
  IconInfoCircle,
  IconOpenSourceQuote,
  IconPrintReport,
  IconRefresh,
  IconSparkExplain,
  IconSpinner,
  IconVerifiedSeal,
} from './VerdantIcons';

export type ReportTab = 'summary' | 'clauses' | 'obligations' | 'dates' | 'guidance' | 'qa';

export const REPORT_TABS: ReadonlyArray<{ id: ReportTab; label: string }> = [
  { id: 'summary', label: 'Summary' },
  { id: 'clauses', label: 'Clauses' },
  { id: 'obligations', label: 'Obligations' },
  { id: 'dates', label: 'Dates' },
  { id: 'guidance', label: 'Guidance' },
  { id: 'qa', label: 'Q&A' },
];

export const SUGGESTED_QA_QUESTIONS: readonly string[] = [
  'What are my key obligations?',
  'When does this agreement renew or expire?',
  'What fees or financial penalties are mentioned?',
  'Can either party terminate early?',
];

export interface AnalysisReportViewProps {
  documentId: string;
  record: AnalysisDocumentRecord | null;
  documentMeta?: DocumentMetadata | null;
  qaHistory: QASessionRecord[];
  loading: boolean;
  analyzing: boolean;
  error: string | null;
  actionError: string | null;
  activeTab: ReportTab;
  onTabChange: (tab: ReportTab) => void;
  onRetryFetch: () => void;
  onReanalyze: () => void;
  onDismissActionError: () => void;
  copyState: 'idle' | 'copied' | 'error';
  onCopyReviewBrief: () => void;
  onExportPrint: () => void;
  question: string;
  askingQA: boolean;
  qaError: string | null;
  onQuestionChange: (value: string) => void;
  onAskQuestion: (event: React.FormEvent) => void;
  onSelectSuggestedQuestion: (suggested: string) => void;
  onDismissQAError?: () => void;
  sourceCitation: ReportCitation | null;
  onOpenSource: (citation: ReportCitation) => void;
  onCloseSource: () => void;
  explainTarget: ExplainTarget | null;
  explainingLoading: boolean;
  explainError: string | null;
  explanation: ExplainClauseOutput | null;
  onExplainClause: (clauseName: string, originalText?: string) => void;
  onRetryExplain: () => void;
  onCloseExplain: () => void;
}

export function classifyReportError(errorMessage: string | null): 'not-found' | 'network' | 'failed' {
  if (!errorMessage) {
    return 'failed';
  }
  const normalized = errorMessage.toLowerCase();
  if (normalized.includes('not found') || normalized.includes('404')) {
    return 'not-found';
  }
  if (
    normalized.includes('network') ||
    normalized.includes('fetch') ||
    normalized.includes('unable to reach') ||
    normalized.includes('connection') ||
    normalized.includes('timeout') ||
    normalized.includes('waking up') ||
    normalized.includes('temporarily busy')
  ) {
    return 'network';
  }
  return 'failed';
}

function getRiskLabel(level: RiskLevel): { symbol: string; label: string; badgeClass: string; toneClass: string } {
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
      label: 'Needs review',
      badgeClass: 've-badge ve-badge-risk-review',
      toneClass: 'is-medium',
    };
  }
  return {
    symbol: '○',
    label: 'Low priority',
    badgeClass: 've-badge ve-badge-risk-low',
    toneClass: 'is-low',
  };
}

function findMatchingClause(clauses: ClauseItem[], clauseName: string): ClauseItem | undefined {
  const normalized = clauseName.toLowerCase();
  return clauses.find(
    (clause) =>
      clause.name.toLowerCase().includes(normalized) ||
      normalized.includes(clause.name.toLowerCase()),
  );
}

function formatLocationLabel(section?: string, page?: number): string {
  const parts: string[] = [];
  if (section) {
    parts.push(section);
  }
  if (typeof page === 'number' && Number.isFinite(page) && page > 0) {
    parts.push(`Unverified page ${page}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Section location unspecified';
}

export default function AnalysisReportView({
  documentId,
  record,
  documentMeta,
  qaHistory,
  loading,
  analyzing,
  error,
  actionError,
  activeTab,
  onTabChange,
  onRetryFetch,
  onReanalyze,
  onDismissActionError,
  copyState,
  onCopyReviewBrief,
  onExportPrint,
  question,
  askingQA,
  qaError,
  onQuestionChange,
  onAskQuestion,
  onSelectSuggestedQuestion,
  onDismissQAError,
  sourceCitation,
  onOpenSource,
  onCloseSource,
  explainTarget,
  explainingLoading,
  explainError,
  explanation,
  onExplainClause,
  onRetryExplain,
  onCloseExplain,
}: AnalysisReportViewProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [highlightedClauseId, setHighlightedClauseId] = useState<string | null>(null);

  const handleTabKeyDown = useCallback(
    (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
      const total = REPORT_TABS.length;
      let nextIndex: number | null = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % total;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + total) % total;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = total - 1;

      if (nextIndex !== null) {
        event.preventDefault();
        const nextTab = REPORT_TABS[nextIndex];
        onTabChange(nextTab.id);
        tabRefs.current[nextIndex]?.focus();
      }
    },
    [onTabChange],
  );

  useEffect(() => {
    if (!highlightedClauseId || activeTab !== 'clauses') {
      return;
    }
    const targetEl = document.getElementById(`ve-clause-${highlightedClauseId}`);
    if (targetEl) {
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      targetEl.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [highlightedClauseId, activeTab]);

  const handleJumpToClause = useCallback(
    (clauseId: string) => {
      setHighlightedClauseId(clauseId);
      onTabChange('clauses');
    },
    [onTabChange],
  );

  // 1. Pending / In-Progress Initial Analysis State
  if (analyzing && !record) {
    return (
      <div className="ve-report-root">
        <div className="ve-report-breadcrumb">
          <Link href="/documents" className="ve-report-back-link ve-label-lg">
            <IconArrowBack size={16} />
            <span>Back to Documents</span>
          </Link>
        </div>

        <section role="status" aria-busy="true" className="ve-dash-state-card">
          <div className="ve-dash-state-icon" aria-hidden="true">
            <IconSpinner size={24} className="ve-auth-spinner" />
          </div>
          <h1 className="ve-headline-sm">Analyzing your document…</h1>
          <p className="ve-body-lg">
            Extracting clauses, deadlines, obligations, and plain-language summaries from your
            uploaded text. This can take up to 30 seconds.
          </p>
        </section>
      </div>
    );
  }

  // 2. Loading Skeleton State
  if (loading) {
    return (
      <div className="ve-report-root" role="status" aria-busy="true" aria-label="Loading analysis report">
        <div className="ve-report-header">
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '160px' }} />
          <div className="ve-skel-box ve-skel-line-lg" style={{ width: '62%' }} />
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '280px' }} />
        </div>
        <div className="ve-report-grid">
          <div className="ve-report-main">
            <div className="ve-report-card">
              <div className="ve-skel-box ve-skel-line-sm" style={{ width: '110px' }} />
              <div className="ve-skel-box ve-skel-line-lg" />
              <div className="ve-skel-box ve-skel-line-lg" />
              <div className="ve-skel-box ve-skel-line-sm" style={{ width: '48%' }} />
            </div>
            <div className="ve-report-card">
              <div className="ve-skel-box ve-skel-line-sm" style={{ width: '140px' }} />
              <div className="ve-skel-box ve-skel-line-lg" />
              <div className="ve-skel-box ve-skel-line-lg" />
            </div>
          </div>
          <div className="ve-report-rail">
            <div className="ve-report-card">
              <div className="ve-skel-box ve-skel-line-sm" style={{ width: '120px' }} />
              <div className="ve-skel-box ve-skel-pill" style={{ width: '100%' }} />
              <div className="ve-skel-box ve-skel-pill" style={{ width: '100%' }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Error & Not-Found States
  if (error || !record || !record.results) {
    const errorKind = classifyReportError(error);
    const isNotFound = errorKind === 'not-found';
    const isPendingRecord = record && (record.status === 'pending' || record.status === 'processing');

    if (isPendingRecord && !error) {
      return (
        <div className="ve-report-root">
          <div className="ve-report-breadcrumb">
            <Link href="/documents" className="ve-report-back-link ve-label-lg">
              <IconArrowBack size={16} />
              <span>Back to Documents</span>
            </Link>
          </div>
          <section role="status" className="ve-dash-state-card">
            <div className="ve-dash-state-icon" aria-hidden="true">
              <IconSpinner size={24} className="ve-auth-spinner" />
            </div>
            <h1 className="ve-headline-sm">Analysis is still pending</h1>
            <p className="ve-body-lg">
              This document&apos;s report has not finished processing yet. Refresh status or trigger
              analysis again below.
            </p>
            <div className="ve-finding-actions">
              <button type="button" onClick={onRetryFetch} className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn">
                <IconRefresh size={16} />
                <span>Refresh status</span>
              </button>
              <Link href="/documents" className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn">
                Back to Documents
              </Link>
            </div>
          </section>
        </div>
      );
    }

    return (
      <div className="ve-report-root">
        <div className="ve-report-breadcrumb">
          <Link href="/documents" className="ve-report-back-link ve-label-lg">
            <IconArrowBack size={16} />
            <span>Back to Documents</span>
          </Link>
        </div>

        <section role="alert" className="ve-dash-state-card">
          <div className="ve-dialog-icon" aria-hidden="true">
            {isNotFound ? <IconFolderOpen size={20} /> : <span className="ve-mono-sm">▲</span>}
          </div>
          <h1 className="ve-headline-sm">
            {isNotFound
              ? 'Document not found'
              : errorKind === 'network'
                ? 'Connection issue loading report'
                : 'Analysis unavailable'}
          </h1>
          <p className="ve-body-lg">
            {error ||
              (isNotFound
                ? 'This document could not be found in your workspace or you do not have permission to view it.'
                : 'The analysis report could not be loaded cleanly. Please try again.')}
          </p>
          <div className="ve-finding-actions">
            {!isNotFound ? (
              <button
                type="button"
                onClick={onRetryFetch}
                className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
              >
                <IconRefresh size={16} />
                <span>Retry Analysis</span>
              </button>
            ) : (
              <Link href="/upload" className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn">
                Upload Document
              </Link>
            )}
            <Link href="/documents" className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn">
              Back to Documents
            </Link>
          </div>
        </section>
      </div>
    );
  }

  // Loaded Report Data
  const results = record.results;
  const risks = results.risks || [];
  const clauses = results.clauses || [];
  const obligations = results.obligations || [];
  const dates = results.importantDates || [];
  const guidance = results.guidance || { nextSteps: [], lawyerQuestions: [], clarifications: [] };
  const uncertaintyNotes = results.uncertaintyNotes || [];
  const unpresentInfo = results.unpresentInformation || [];

  const isFallbackMode = Boolean(
    record.isFallback ||
      record.analysisMode === 'fallback' ||
      record.modelName?.includes('fallback'),
  );
  const isLimitedAnalysis = Boolean(
    !results.grounded || record.status === 'failed' || uncertaintyNotes.length > 0,
  );

  const highCount = risks.filter((item) => item.riskLevel === 'high').length;
  const reviewCount = risks.filter((item) => item.riskLevel === 'medium').length;
  const lowCount = risks.filter((item) => item.riskLevel === 'low').length;

  const displayTitle = documentMeta?.filename || 'Document Analysis Report';
  const formatBadge = documentMeta?.filename
    ? getExtensionBadge(documentMeta.filename)
    : null;
  const topRisks = risks.slice(0, 3);
  const topDates = dates.slice(0, 3);

  const tabCounts: Record<ReportTab, number | null> = {
    summary: null,
    clauses: clauses.length,
    obligations: obligations.length,
    dates: dates.length,
    guidance: null,
    qa: qaHistory.length,
  };

  return (
    <div className="ve-report-root">
      {/* Header & Toolbar */}
      <header className="ve-report-header">
        <div className="ve-report-breadcrumb">
          <Link href="/documents" className="ve-report-back-link ve-label-lg">
            <IconArrowBack size={16} />
            <span>Back to Documents</span>
          </Link>
          <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
            Report ID · {record.documentId.slice(0, 12)}
          </span>
        </div>

        <div className="ve-report-title-row">
          <div className="ve-report-title-block">
            <h1 className="ve-headline-lg ve-report-title">{displayTitle}</h1>
            <div className="ve-report-meta-strip">
              <span
                className={`ve-status-pill ve-mono-sm ${
                  isFallbackMode ? 've-status-pill--progress' : 've-status-pill--complete'
                }`}
              >
                {isFallbackMode ? '△ Deterministic Fallback' : '○ AI-Generated Report'}
              </span>
              <span
                className={`ve-status-pill ve-mono-sm ${
                  results.grounded ? 've-status-pill--complete' : 've-status-pill--progress'
                }`}
              >
                {results.grounded ? '○ Source Grounded' : '△ Limited Grounding'}
              </span>
              {formatBadge ? (
                <span className="ve-report-meta-chip ve-mono-sm">{formatBadge}</span>
              ) : null}
              {documentMeta && typeof documentMeta.size === 'number' ? (
                <span className="ve-report-meta-chip ve-mono-sm">
                  {formatFileSize(documentMeta.size)}
                </span>
              ) : null}
              <span className="ve-report-meta-chip ve-mono-sm">
                Analyzed {formatDocumentDate(record.timestamp)}
              </span>
              {record.processingTimeMs ? (
                <span className="ve-report-meta-chip ve-mono-sm">
                  {(record.processingTimeMs / 1000).toFixed(1)}s
                </span>
              ) : null}
            </div>
          </div>

          <div className="ve-report-actions">
            <Link
              href={`/documents/${documentId}/next-steps`}
              className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn ve-report-action-primary"
            >
              <IconChecklistNext size={16} />
              <span>Next Steps</span>
            </Link>
            <Link
              href={`/compare?doc1=${documentId}`}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              <IconCompareArrows size={16} />
              <span>Compare</span>
            </Link>
            <button
              type="button"
              onClick={onReanalyze}
              disabled={analyzing}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              {analyzing ? <IconSpinner size={16} className="ve-auth-spinner" /> : <IconRefresh size={16} />}
              <span>{analyzing ? 'Re-analyzing…' : 'Re-analyze'}</span>
            </button>
            <button
              type="button"
              onClick={onExportPrint}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              <IconPrintReport size={16} />
              <span>Export Report</span>
            </button>
            <button
              type="button"
              onClick={onCopyReviewBrief}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              <IconCopyBrief size={16} />
              <span>{copyState === 'copied' ? 'Copied' : 'Copy review brief'}</span>
            </button>
          </div>
        </div>

        {copyState === 'copied' ? (
          <div role="status" aria-live="polite" className="ve-report-copy-pill ve-mono-sm">
            <IconVerifiedSeal size={15} />
            <span>Review brief copied to clipboard.</span>
          </div>
        ) : null}

        {copyState === 'error' ? (
          <div role="alert" className="ve-report-copy-pill is-error ve-mono-sm">
            <span>Clipboard copy is unavailable in this browser. Select text manually or print.</span>
          </div>
        ) : null}
      </header>

      {/* Disclaimer, Mode & Error Callouts */}
      <section aria-label="Report notices" className="ve-report-banners">
        <div className="ve-report-banner is-disclaimer">
          <div className="ve-report-banner-body">
            <IconInfoCircle size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">Educational Comprehension Aid — Not Legal Advice</p>
              <p className="ve-body-lg">
                {results.disclaimer ||
                  'For educational purposes only. LegalEase AI does not provide legal advice, create an attorney-client relationship, or certify any contract.'}
              </p>
            </div>
          </div>
        </div>

        {isFallbackMode ? (
          <div role="status" className="ve-report-banner is-warning">
            <div className="ve-report-banner-body">
              <IconAlertFlag size={18} />
              <div className="ve-report-banner-text">
                <p className="ve-label-lg">Deterministic Rule-Based Fallback Active</p>
                <p className="ve-body-lg">
                  Live AI generation was unavailable, so this report uses automated pattern matching
                  ({record.modelName || 'deterministic-fallback'}). Verify important terms directly
                  in your original document.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {isLimitedAnalysis ? (
          <div className="ve-report-banner is-warning">
            <div className="ve-report-banner-body">
              <IconAlertFlag size={18} />
              <div className="ve-report-banner-text">
                <p className="ve-label-lg">Limited Evidence or Uncertain Sections</p>
                <p className="ve-body-lg">
                  {!results.grounded
                    ? 'Source grounding checks indicated incomplete citation coverage. Double-check quoted clauses against the uploaded file.'
                    : 'Some requested items or formatting details were unclear in extracted text. Inspect the Reading Caveats panel.'}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {actionError ? (
          <div role="alert" className="ve-report-banner is-danger">
            <div className="ve-report-banner-body">
              <IconAlertFlag size={18} />
              <div className="ve-report-banner-text">
                <p className="ve-label-lg">Action could not complete</p>
                <p className="ve-body-lg">{actionError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissActionError}
              aria-label="Dismiss error message"
              className="ve-docs-banner-dismiss"
            >
              <IconCloseX size={18} />
            </button>
          </div>
        ) : null}
      </section>

      {/* Main 12-Col Reading Split */}
      <div className="ve-report-grid">
        <div className="ve-report-main">
          {/* In Short Overview Card */}
          <section aria-labelledby="ve-in-short-heading" className="ve-report-card">
            <div className="ve-report-section-head">
              <div>
                <p className="ve-mono-sm ve-report-eyebrow">IN SHORT</p>
                <h2 id="ve-in-short-heading" className="ve-headline-sm ve-report-section-title">
                  Plain-Language Summary
                </h2>
              </div>
            </div>

            <p className="ve-body-lg ve-report-summary-copy">{results.summary}</p>

            {topDates.length > 0 ? (
              <div className="ve-report-dates-mini" aria-label="Highlighted deadlines">
                {topDates.map((item) => (
                  <div key={item.id} className="ve-report-date-mini-card">
                    <span className="ve-mono-sm ve-report-date-mini-date">{item.date}</span>
                    <p className="ve-label-lg ve-report-date-mini-desc">{item.description}</p>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="ve-attention-strip">
              <span className="ve-mono-sm ve-report-eyebrow">READING ATTENTION</span>
              <div className="ve-attention-counts">
                {risks.length > 0 ? (
                  <>
                    <span className="ve-attention-pill is-high ve-mono-sm">▲ {highCount} High</span>
                    <span className="ve-attention-pill is-medium ve-mono-sm">
                      △ {reviewCount} Review
                    </span>
                    <span className="ve-attention-pill is-low ve-mono-sm">○ {lowCount} Low</span>
                  </>
                ) : (
                  <span className="ve-attention-pill is-neutral ve-mono-sm">
                    ○ 0 review flags detected — verify clauses manually
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Review These First Priority Card */}
          <section aria-labelledby="ve-review-first-heading" className="ve-report-card">
            <div className="ve-report-section-head">
              <div>
                <p className="ve-mono-sm ve-report-eyebrow">PRIORITY SCREENING</p>
                <h2 id="ve-review-first-heading" className="ve-headline-sm ve-report-section-title">
                  Review These First
                </h2>
              </div>
              <Link
                href={`/documents/${documentId}/next-steps`}
                className="ve-nav-link ve-label-lg ve-print-hidden"
              >
                <span>Open Next Steps</span>
                <IconChevronNext size={16} />
              </Link>
            </div>

            {topRisks.length === 0 ? (
              <div className="ve-finding-card is-low">
                <p className="ve-label-lg ve-finding-title">No automated review flags returned</p>
                <p className="ve-body-lg ve-finding-copy">
                  No priority review flags were returned by screening. An absence of flags is not a
                  safety guarantee — carefully inspect all extracted clauses, obligations, dates,
                  and source text before relying on this document.
                </p>
              </div>
            ) : (
              <div className="ve-finding-list">
                {topRisks.map((risk) => {
                  const style = getRiskLabel(risk.riskLevel);
                  const matched = findMatchingClause(clauses, risk.clauseName);
                  return (
                    <article key={risk.id} className={`ve-finding-card ${style.toneClass}`}>
                      <div className="ve-finding-top">
                        <div className="ve-finding-title-wrap">
                          <h3 className="ve-body-lg ve-finding-title">{risk.clauseName}</h3>
                          <span className="ve-mono-sm ve-finding-loc">
                            {formatLocationLabel(risk.section, risk.page)}
                          </span>
                        </div>
                        <span className={style.badgeClass}>
                          <span aria-hidden="true">{style.symbol}</span>
                          <span>{style.label}</span>
                        </span>
                      </div>

                      <p className="ve-body-lg ve-finding-copy">{risk.description}</p>
                      <p className="ve-label-lg ve-finding-why">{risk.whyAttention}</p>

                      {matched?.originalText ? (
                        <blockquote className="ve-excerpt-quote ve-excerpt-md">
                          {matched.originalText}
                        </blockquote>
                      ) : null}

                      {risk.suggestedQuestion ? (
                        <p className="ve-finding-question ve-label-lg" style={{ margin: 0 }}>
                          Question to ask: {risk.suggestedQuestion}
                        </p>
                      ) : null}

                      <div className="ve-finding-actions ve-print-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenSource({
                              title: risk.clauseName,
                              text: matched?.originalText || risk.description,
                              section: matched?.section || risk.section,
                              page: matched?.page || risk.page,
                              excerpt: Boolean(matched?.originalText),
                            })
                          }
                          className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                        >
                          <IconOpenSourceQuote size={15} />
                          <span>View Source</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onExplainClause(risk.clauseName, matched?.originalText)}
                          className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                        >
                          <IconSparkExplain size={15} />
                          <span>Explain Clause</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 6-Tab Workspace Controls */}
          <nav aria-label="Analysis report sections" className="ve-print-hidden">
            <div role="tablist" aria-label="Report inspection views" className="ve-report-tablist">
              {REPORT_TABS.map((tab, index) => {
                const selected = activeTab === tab.id;
                const count = tabCounts[tab.id];
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`ve-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`ve-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onTabChange(tab.id)}
                    onKeyDown={(event) => handleTabKeyDown(index, event)}
                    className={`ve-report-tab ve-label-lg${selected ? ' is-active' : ''}`}
                  >
                    <span>{tab.label}</span>
                    {count !== null ? (
                      <span className="ve-report-tab-count ve-mono-sm">{count}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Active Tab Panels */}
          {activeTab === 'summary' ? (
            <section
              id="ve-panel-summary"
              role="tabpanel"
              aria-labelledby="ve-tab-summary"
              className="ve-report-tabpanel"
            >
              <div className="ve-report-card">
                <h2 className="ve-headline-sm ve-report-section-title">Document Grounding Audit</h2>
                <div className="ve-report-stats-grid">
                  <div className="ve-report-stat-box">
                    <span className="ve-mono-sm ve-report-stat-label">CITATION COVERAGE</span>
                    <span className="ve-body-lg ve-report-stat-value">
                      {results.grounded ? 'Source Verified Excerpts' : 'Partial / Limited Verification'}
                    </span>
                  </div>
                  <div className="ve-report-stat-box">
                    <span className="ve-mono-sm ve-report-stat-label">CLAUSES EXTRACTED</span>
                    <span className="ve-body-lg ve-report-stat-value">{clauses.length}</span>
                  </div>
                  <div className="ve-report-stat-box">
                    <span className="ve-mono-sm ve-report-stat-label">OBLIGATIONS IDENTIFIED</span>
                    <span className="ve-body-lg ve-report-stat-value">{obligations.length}</span>
                  </div>
                  <div className="ve-report-stat-box">
                    <span className="ve-mono-sm ve-report-stat-label">IMPORTANT DATES</span>
                    <span className="ve-body-lg ve-report-stat-value">{dates.length}</span>
                  </div>
                </div>
              </div>

              {risks.length > 0 ? (
                <div className="ve-report-card">
                  <h2 className="ve-headline-sm ve-report-section-title">All Attention Areas ({risks.length})</h2>
                  <div className="ve-finding-list">
                    {risks.map((risk) => {
                      const style = getRiskLabel(risk.riskLevel);
                      const matched = findMatchingClause(clauses, risk.clauseName);
                      return (
                        <article key={risk.id} className={`ve-finding-card ${style.toneClass}`}>
                          <div className="ve-finding-top">
                            <div className="ve-finding-title-wrap">
                              <h3 className="ve-body-lg ve-finding-title">{risk.clauseName}</h3>
                              <span className="ve-mono-sm ve-finding-loc">
                                {formatLocationLabel(risk.section, risk.page)}
                              </span>
                            </div>
                            <span className={style.badgeClass}>
                              <span aria-hidden="true">{style.symbol}</span>
                              <span>{style.label}</span>
                            </span>
                          </div>
                          <p className="ve-body-lg ve-finding-copy">{risk.description}</p>
                          <p className="ve-label-lg ve-finding-why">{risk.whyAttention}</p>
                          <div className="ve-finding-actions ve-print-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenSource({
                                  title: risk.clauseName,
                                  text: matched?.originalText || risk.description,
                                  section: risk.section,
                                  page: risk.page,
                                  excerpt: Boolean(matched?.originalText),
                                })
                              }
                              className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                            >
                              <IconOpenSourceQuote size={15} />
                              <span>View Source</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {unpresentInfo.length > 0 ? (
                <div className="ve-report-card">
                  <h2 className="ve-headline-sm ve-report-section-title">
                    Missing or Unspecified Information
                  </h2>
                  <ul className="ve-guidance-list ve-body-lg">
                    {unpresentInfo.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {activeTab === 'clauses' ? (
            <section
              id="ve-panel-clauses"
              role="tabpanel"
              aria-labelledby="ve-tab-clauses"
              className="ve-report-tabpanel"
            >
              <div className="ve-report-card">
                <h2 className="ve-headline-sm ve-report-section-title">
                  Extracted Clauses ({clauses.length})
                </h2>
                {clauses.length === 0 ? (
                  <p className="ve-body-lg ve-finding-why">
                    No distinct clauses were segmented during extraction. Try Q&amp;A or re-analyze
                    the document.
                  </p>
                ) : (
                  <div className="ve-finding-list">
                    {clauses.map((clause) => {
                      const style = getRiskLabel(clause.riskLevel);
                      const isHighlighted = highlightedClauseId === clause.id;
                      return (
                        <article
                          key={clause.id}
                          id={`ve-clause-${clause.id}`}
                          className={`ve-finding-card ${style.toneClass}${
                            isHighlighted ? ' is-highlighted' : ''
                          }`}
                        >
                          <div className="ve-finding-top">
                            <div className="ve-finding-title-wrap">
                              <h3 className="ve-body-lg ve-finding-title">{clause.name}</h3>
                              <span className="ve-mono-sm ve-finding-loc">
                                {formatLocationLabel(clause.section, clause.page)}
                              </span>
                            </div>
                            <span className={style.badgeClass}>
                              <span aria-hidden="true">{style.symbol}</span>
                              <span>{style.label}</span>
                            </span>
                          </div>

                          <p className="ve-body-lg ve-finding-copy">{clause.description}</p>
                          {clause.whyAttention ? (
                            <p className="ve-label-lg ve-finding-why">{clause.whyAttention}</p>
                          ) : null}

                          {clause.originalText ? (
                            <blockquote className="ve-excerpt-quote ve-excerpt-md">
                              {clause.originalText}
                            </blockquote>
                          ) : null}

                          <div className="ve-finding-actions ve-print-hidden">
                            <button
                              type="button"
                              onClick={() => onExplainClause(clause.name, clause.originalText)}
                              className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                            >
                              <IconSparkExplain size={15} />
                              <span>Explain Clause</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenSource({
                                  title: clause.name,
                                  text: clause.originalText || clause.description,
                                  section: clause.section,
                                  page: clause.page,
                                  excerpt: Boolean(clause.originalText),
                                })
                              }
                              className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                            >
                              <IconOpenSourceQuote size={15} />
                              <span>View Source Text</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : null}

          {activeTab === 'obligations' ? (
            <section
              id="ve-panel-obligations"
              role="tabpanel"
              aria-labelledby="ve-tab-obligations"
              className="ve-report-tabpanel"
            >
              <div className="ve-report-card">
                <h2 className="ve-headline-sm ve-report-section-title">
                  Obligations &amp; Duties ({obligations.length})
                </h2>
                {obligations.length === 0 ? (
                  <p className="ve-body-lg ve-finding-why">
                    No explicit obligations were extracted for this document.
                  </p>
                ) : (
                  <>
                    <div className="ve-obligations-table-wrap">
                      <table className="ve-obligations-table">
                        <thead>
                          <tr>
                            <th scope="col" className="ve-mono-sm">PARTY</th>
                            <th scope="col" className="ve-mono-sm">OBLIGATION / DUTY</th>
                            <th scope="col" className="ve-mono-sm">SECTION</th>
                            <th scope="col" className="ve-mono-sm">DEADLINE</th>
                            <th scope="col" className="ve-mono-sm ve-print-hidden">SOURCE</th>
                          </tr>
                        </thead>
                        <tbody>
                          {obligations.map((ob) => (
                            <tr key={ob.id}>
                              <td className="ve-label-lg">{ob.party}</td>
                              <td className="ve-body-lg">{ob.duty}</td>
                              <td className="ve-mono-sm">{ob.section || 'General'}</td>
                              <td className="ve-label-lg">
                                {ob.deadline || 'No deadline identified'}
                              </td>
                              <td className="ve-print-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenSource({
                                      title: `${ob.party} Obligation`,
                                      text: ob.duty,
                                      section: ob.section,
                                      page: ob.page,
                                    })
                                  }
                                  className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                                >
                                  Source
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="ve-obligations-mobile-list">
                      {obligations.map((ob) => (
                        <article key={ob.id} className="ve-finding-card is-low">
                          <div className="ve-finding-top">
                            <h3 className="ve-body-lg ve-finding-title">{ob.party}</h3>
                            <span className="ve-mono-sm ve-finding-loc">
                              {formatLocationLabel(ob.section, ob.page)}
                            </span>
                          </div>
                          <p className="ve-body-lg ve-finding-copy">{ob.duty}</p>
                          <p className="ve-label-lg ve-finding-why">
                            Deadline: {ob.deadline || 'No deadline identified'}
                          </p>
                          <div className="ve-finding-actions ve-print-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenSource({
                                  title: `${ob.party} Obligation`,
                                  text: ob.duty,
                                  section: ob.section,
                                  page: ob.page,
                                })
                              }
                              className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                            >
                              View Source
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </section>
          ) : null}

          {activeTab === 'dates' ? (
            <section
              id="ve-panel-dates"
              role="tabpanel"
              aria-labelledby="ve-tab-dates"
              className="ve-report-tabpanel"
            >
              <div className="ve-report-card">
                <h2 className="ve-headline-sm ve-report-section-title">
                  Key Dates &amp; Deadlines ({dates.length})
                </h2>
                {dates.length === 0 ? (
                  <p className="ve-body-lg ve-finding-why">
                    No explicit dates or renewal deadlines were found in extracted text.
                  </p>
                ) : (
                  <div className="ve-dates-list">
                    {dates.map((item) => (
                      <article key={item.id} className="ve-date-card">
                        <div className="ve-date-card-head">
                          <span className="ve-date-pill ve-mono-sm">
                            <IconCalendarDate size={15} />
                            <span>{item.date}</span>
                          </span>
                          <span className="ve-mono-sm ve-finding-loc">
                            {formatLocationLabel(item.section, item.page)}
                          </span>
                        </div>
                        <p className="ve-body-lg ve-finding-copy">{item.description}</p>
                        {item.actionRequired ? (
                          <p className="ve-label-lg ve-finding-why">
                            Action noted: {item.actionRequired}
                          </p>
                        ) : null}
                        <div className="ve-finding-actions ve-print-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSource({
                                title: item.date,
                                text: item.description,
                                section: item.section,
                                page: item.page,
                              })
                            }
                            className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                          >
                            <IconOpenSourceQuote size={15} />
                            <span>View Citation</span>
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ) : null}

          {activeTab === 'guidance' ? (
            <section
              id="ve-panel-guidance"
              role="tabpanel"
              aria-labelledby="ve-tab-guidance"
              className="ve-report-tabpanel"
            >
              <div className="ve-report-card">
                <div className="ve-report-section-head">
                  <h2 className="ve-headline-sm ve-report-section-title">Recommended Next Steps</h2>
                  <Link
                    href={`/documents/${documentId}/next-steps`}
                    className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn ve-print-hidden"
                  >
                    <IconChecklistNext size={15} />
                    <span>Interactive Checklist</span>
                  </Link>
                </div>
                {guidance.nextSteps.length === 0 ? (
                  <p className="ve-body-lg ve-finding-why">No next steps recorded.</p>
                ) : (
                  <ul className="ve-guidance-list ve-body-lg">
                    {guidance.nextSteps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="ve-report-card">
                <h2 className="ve-headline-sm ve-report-section-title">Questions for an Attorney</h2>
                {guidance.lawyerQuestions.length === 0 ? (
                  <p className="ve-body-lg ve-finding-why">No attorney questions listed.</p>
                ) : (
                  <ul className="ve-guidance-list ve-body-lg">
                    {guidance.lawyerQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                )}
              </div>

              {guidance.clarifications.length > 0 ? (
                <div className="ve-report-card">
                  <h2 className="ve-headline-sm ve-report-section-title">
                    Clarifications Needed
                  </h2>
                  <ul className="ve-guidance-list ve-body-lg">
                    {guidance.clarifications.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {activeTab === 'qa' ? (
            <section
              id="ve-panel-qa"
              role="tabpanel"
              aria-labelledby="ve-tab-qa"
              className="ve-report-tabpanel"
            >
              <div className="ve-report-card ve-qa-form-card">
                <div>
                  <p className="ve-mono-sm ve-report-eyebrow">DOCUMENT-GROUNDED ASSISTANT</p>
                  <h2 className="ve-headline-sm ve-report-section-title">
                    Document Q&amp;A Assistant
                  </h2>
                </div>

                <form onSubmit={onAskQuestion} className="ve-qa-form">
                  <label htmlFor="ve-qa-question-input" className="ve-skip-link">
                    Ask a question about this document
                  </label>
                  <input
                    id="ve-qa-question-input"
                    type="text"
                    value={question}
                    onChange={(event) => onQuestionChange(event.target.value)}
                    placeholder="Ask a question grounded strictly in this document…"
                    className="ve-qa-input ve-body-lg"
                  />
                  <button
                    type="submit"
                    disabled={askingQA || !question.trim()}
                    className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
                  >
                    {askingQA ? (
                      <>
                        <IconSpinner size={16} className="ve-auth-spinner" />
                        <span>Asking…</span>
                      </>
                    ) : (
                      <span>Ask</span>
                    )}
                  </button>
                </form>

                {qaError ? (
                  <div role="alert" className="ve-dialog-error">
                    <div className="ve-report-section-head">
                      <p className="ve-body-lg" style={{ margin: 0 }}>
                        {qaError}
                      </p>
                      {onDismissQAError ? (
                        <button
                          type="button"
                          onClick={onDismissQAError}
                          aria-label="Dismiss Q&A error"
                          className="ve-docs-banner-dismiss"
                        >
                          <IconCloseX size={16} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {qaHistory.length === 0 ? (
                  <div className="ve-qa-suggestions">
                    <p className="ve-body-lg ve-finding-why">
                      Document Q&amp;A answers strictly from extracted text and identifies missing
                      details honestly.
                    </p>
                    <div className="ve-qa-suggest-grid">
                      {SUGGESTED_QA_QUESTIONS.map((suggested) => (
                        <button
                          key={suggested}
                          type="button"
                          onClick={() => onSelectSuggestedQuestion(suggested)}
                          disabled={askingQA}
                          className="ve-qa-suggest-btn ve-label-lg"
                        >
                          {suggested}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              {qaHistory.length > 0 ? (
                <div className="ve-finding-list">
                  {qaHistory.map((qa) => {
                    const qaFallback = Boolean(qa.isFallback || qa.analysisMode === 'fallback');
                    const isLimitedConfidence = qa.confidence === 'limited information';
                    return (
                      <article key={qa.id} className="ve-qa-card">
                        <div className="ve-qa-question-head">
                          <h3 className="ve-body-lg ve-qa-question-title">Q: {qa.question}</h3>
                          <div className="ve-attention-counts">
                            {qaFallback ? (
                              <span className="ve-status-pill ve-status-pill--progress ve-mono-sm">
                                △ Rule-based fallback
                              </span>
                            ) : null}
                            <span
                              className={`ve-status-pill ve-mono-sm ${
                                isLimitedConfidence
                                  ? 've-status-pill--progress'
                                  : 've-status-pill--complete'
                              }`}
                            >
                              {isLimitedConfidence
                                ? '△ Limited information'
                                : '○ Review the evidence'}
                            </span>
                            {qa.isNotPresent ? (
                              <span className="ve-status-pill ve-status-pill--failed ve-mono-sm">
                                Not clearly stated in document
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <p className="ve-body-lg ve-qa-answer-copy">{qa.answer}</p>

                        {qa.sources && qa.sources.length > 0 ? (
                          <div className="ve-qa-sources-list">
                            <span className="ve-mono-sm ve-report-eyebrow">GROUNDED SOURCES</span>
                            {qa.sources.map((src, sIdx) => (
                              <blockquote key={sIdx} className="ve-excerpt-quote ve-excerpt-md">
                                {src.text}
                                <span
                                  className="ve-mono-sm ve-finding-loc"
                                  style={{ display: 'block', marginTop: '4px' }}
                                >
                                  {formatLocationLabel(src.section, src.page)}
                                </span>
                              </blockquote>
                            ))}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* Sticky Contextual Right Rail */}
        <aside aria-label="Clause index and reading caveats" className="ve-report-rail">
          <section className="ve-report-card">
            <div className="ve-report-section-head">
              <h2 className="ve-mono-sm ve-report-eyebrow">CLAUSE INDEX ({clauses.length})</h2>
            </div>

            {clauses.length === 0 ? (
              <p className="ve-label-lg ve-finding-why">No indexed clauses extracted.</p>
            ) : (
              <div className="ve-rail-index-list">
                {clauses.map((clause) => {
                  const dotTone =
                    clause.riskLevel === 'high'
                      ? 'is-high'
                      : clause.riskLevel === 'medium'
                        ? 'is-medium'
                        : 'is-low';
                  return (
                    <button
                      key={clause.id}
                      type="button"
                      onClick={() => handleJumpToClause(clause.id)}
                      className="ve-rail-index-btn ve-label-lg ve-print-hidden"
                    >
                      <span className="ve-rail-index-label">
                        <span className={`ve-rail-dot ${dotTone}`} aria-hidden="true" />
                        <span className="ve-rail-index-name">{clause.name}</span>
                      </span>
                      <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                        {typeof clause.page === 'number' && clause.page > 0
                          ? `~p.${clause.page}`
                          : clause.section || 'Clause'}
                      </span>
                    </button>
                  );
                })}
                {/* Printable static clause list when Print hides interactive buttons */}
                <ul className="ve-guidance-list ve-mono-sm ve-print-only">
                  {clauses.map((clause) => (
                    <li key={clause.id}>
                      {clause.name} ({formatLocationLabel(clause.section, clause.page)})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="ve-report-card">
            <h2 className="ve-mono-sm ve-report-eyebrow">READING CAVEATS</h2>
            <p className="ve-label-lg ve-finding-why">
              {isFallbackMode
                ? 'Generated using deterministic fallback heuristics. Some nuance may be missed.'
                : 'AI summaries can omit subtle exceptions. Verify numbers, dates, and definitions directly against your file.'}
            </p>
            {uncertaintyNotes.length > 0 ? (
              <ul className="ve-guidance-list ve-label-lg">
                {uncertaintyNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            ) : null}
            {unpresentInfo.length > 0 ? (
              <div className="ve-modal-section">
                <span className="ve-mono-sm ve-report-eyebrow">NOT EXPLICITLY PRESENT</span>
                <ul className="ve-guidance-list ve-label-lg">
                  {unpresentInfo.slice(0, 4).map((info, idx) => (
                    <li key={idx}>{info}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </aside>
      </div>

      {/* Print-Only Footer Disclaimer */}
      <div className="ve-report-print-disclaimer">
        <strong>LegalEase AI Educational Comprehension Report:</strong>{' '}
        {results.disclaimer ||
          'For educational purposes only. This report is not legal advice and does not substitute for consultation with a qualified attorney.'}{' '}
        Mode: {isFallbackMode ? 'Deterministic Rule-Based Fallback' : 'AI-Generated Analysis'}.
        Page numbers labeled as unverified are estimated from extracted plain text.
      </div>

      {/* Accessible Modals */}
      <ReportSourceModal citation={sourceCitation} onClose={onCloseSource} />
      <ReportExplainModal
        target={explainTarget}
        loading={explainingLoading}
        error={explainError}
        explanation={explanation}
        onRetry={onRetryExplain}
        onClose={onCloseExplain}
      />
    </div>
  );
}
