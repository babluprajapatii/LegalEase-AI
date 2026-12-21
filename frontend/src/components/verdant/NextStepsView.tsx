'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { DocumentMetadata } from '../../lib/api';
import type { AnalysisDocumentRecord } from '../../../../shared/types';
import { ReportSourceModal, type ReportCitation } from './ReportModals';
import {
  IconAlertFlag,
  IconArrowBack,
  IconCalendarDate,
  IconCompareArrows,
  IconCopyBrief,
  IconInfoCircle,
  IconOpenSourceQuote,
  IconRefresh,
  IconSpinner,
  IconVerifiedSeal,
} from './VerdantIcons';

export interface ChecklistItem {
  id: string;
  title: string;
  category: 'Action Item' | 'Obligation' | 'Deadline';
  section?: string;
  page?: number;
  detail?: string;
  sourceText?: string;
}

export interface NextStepsViewProps {
  documentId: string;
  record: AnalysisDocumentRecord | null;
  documentMeta?: DocumentMetadata | null;
  loading: boolean;
  error: string | null;
  completedItems: Record<string, boolean>;
  copiedFeedback: string | null;
  copyError: string | null;
  onToggleItem: (id: string) => void;
  onCopyChecklist: (items: ChecklistItem[]) => void;
  onCopyQuestion: (questionText: string) => void;
  onRetry: () => void;
}

export function buildChecklistItems(record: AnalysisDocumentRecord | null): ChecklistItem[] {
  if (!record?.results) {
    return [];
  }
  const { results } = record;
  const items: ChecklistItem[] = [
    ...(results.guidance?.nextSteps ?? []).map((step, index) => ({
      id: `step-${index}`,
      title: step,
      category: 'Action Item' as const,
      detail: 'Recommended review item from document guidance',
    })),
    ...(results.obligations ?? []).map((ob) => ({
      id: ob.id,
      title: `${ob.party}: ${ob.duty}${ob.deadline ? ` (Due: ${ob.deadline})` : ''}`,
      category: 'Obligation' as const,
      section: ob.section,
      page: ob.page,
      detail: ob.deadline ? `Party: ${ob.party} · Deadline: ${ob.deadline}` : `Party: ${ob.party}`,
      sourceText: ob.duty,
    })),
  ];
  return items;
}

export function calculateChecklistProgress(
  items: ChecklistItem[],
  completedMap: Record<string, boolean>,
): { completedCount: number; totalCount: number; percent: number } {
  const totalCount = items.length;
  if (totalCount === 0) {
    return { completedCount: 0, totalCount: 0, percent: 0 };
  }
  const completedCount = items.filter((item) => Boolean(completedMap[item.id])).length;
  const percent = Math.round((completedCount / totalCount) * 100);
  return { completedCount, totalCount, percent };
}

function formatItemLocation(section?: string, page?: number): string {
  const parts: string[] = [];
  if (section) parts.push(section);
  if (typeof page === 'number' && Number.isFinite(page) && page > 0) {
    parts.push(`Unverified page ${page}`);
  }
  return parts.join(' · ');
}

export default function NextStepsView({
  documentId,
  record,
  documentMeta,
  loading,
  error,
  completedItems,
  copiedFeedback,
  copyError,
  onToggleItem,
  onCopyChecklist,
  onCopyQuestion,
  onRetry,
}: NextStepsViewProps) {
  const [sourceCitation, setSourceCitation] = useState<ReportCitation | null>(null);

  // 1. Loading Skeleton State
  if (loading) {
    return (
      <div
        className="ve-ns-root"
        role="status"
        aria-busy="true"
        aria-label="Loading next steps checklist"
      >
        <div className="ve-report-header">
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '160px' }} />
          <div className="ve-skel-box ve-skel-line-lg" style={{ width: '48%' }} />
        </div>
        <div className="ve-report-card">
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '180px' }} />
          <div className="ve-skel-box ve-skel-line-lg" />
          <div className="ve-skel-box ve-skel-line-lg" />
          <div className="ve-skel-box ve-skel-line-lg" />
        </div>
      </div>
    );
  }

  // 2. Analysis Pending State
  if (record && (record.status === 'pending' || record.status === 'processing') && !error) {
    return (
      <div className="ve-ns-root">
        <div className="ve-report-breadcrumb">
          <Link href={`/documents/${documentId}`} className="ve-report-back-link ve-label-lg">
            <IconArrowBack size={16} />
            <span>Back to Analysis Report</span>
          </Link>
        </div>

        <section role="status" aria-busy="true" className="ve-dash-state-card">
          <div className="ve-dash-state-icon" aria-hidden="true">
            <IconSpinner size={24} className="ve-auth-spinner" />
          </div>
          <h1 className="ve-headline-sm">Analysis is still pending</h1>
          <p className="ve-body-lg">
            Your document&apos;s review checklist will appear once extraction and analysis complete.
          </p>
          <div className="ve-finding-actions">
            <button
              type="button"
              onClick={onRetry}
              className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
            >
              <IconRefresh size={16} />
              <span>Refresh Status</span>
            </button>
            <Link
              href={`/documents/${documentId}`}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              Back to Analysis Report
            </Link>
          </div>
        </section>
      </div>
    );
  }

  // 3. Network / Load Error State
  if (error || !record || !record.results) {
    return (
      <div className="ve-ns-root">
        <div className="ve-report-breadcrumb">
          <Link href={`/documents/${documentId}`} className="ve-report-back-link ve-label-lg">
            <IconArrowBack size={16} />
            <span>Back to Analysis Report</span>
          </Link>
        </div>

        <section role="alert" className="ve-dash-state-card">
          <div className="ve-dialog-icon" aria-hidden="true">
            <span className="ve-mono-sm">▲</span>
          </div>
          <h1 className="ve-headline-sm">Could not load next steps</h1>
          <p className="ve-body-lg">
            {error ||
              'A temporary error occurred while retrieving your review checklist. Your browser progress is preserved.'}
          </p>
          <div className="ve-finding-actions">
            <button
              type="button"
              onClick={onRetry}
              className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
            >
              <IconRefresh size={16} />
              <span>Retry</span>
            </button>
            <Link
              href={`/documents/${documentId}`}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              Back to Analysis Report
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const { results } = record;
  const displayTitle = documentMeta?.filename || 'Document Analysis Report';
  const checklistItems = buildChecklistItems(record);
  const { completedCount, totalCount, percent } = calculateChecklistProgress(
    checklistItems,
    completedItems,
  );
  const isAllComplete = totalCount > 0 && completedCount === totalCount;

  const isFallbackMode = Boolean(
    record.isFallback ||
      record.analysisMode === 'fallback' ||
      record.modelName?.includes('fallback'),
  );
  const nextStepsProviderStatus =
    record.providerStatus && record.providerStatus !== 'ok' ? record.providerStatus : null;
  const isLimitedAnalysis = Boolean(
    !results.grounded ||
      record.partialAnalysis ||
      (results.unverifiedCitationsCount && results.unverifiedCitationsCount > 0) ||
      record.status === 'failed' ||
      (results.uncertaintyNotes && results.uncertaintyNotes.length > 0),
  );

  const uniqueQuestions = Array.from(
    new Set([
      ...(results.guidance?.lawyerQuestions ?? []),
      ...(results.risks ?? []).map((r) => r.suggestedQuestion).filter(Boolean),
    ]),
  );

  const clarifications = results.guidance?.clarifications ?? [];
  const uncertaintyNotes = results.uncertaintyNotes ?? [];
  const missingInfo = results.unpresentInformation ?? [];
  const importantDates = results.importantDates ?? [];

  return (
    <div className="ve-ns-root">
      {/* Header & Actions */}
      <header className="ve-report-header">
        <div className="ve-report-breadcrumb">
          <Link href={`/documents/${documentId}`} className="ve-report-back-link ve-label-lg">
            <IconArrowBack size={16} />
            <span>Back to Analysis Report</span>
          </Link>
          <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
            Report ID · {record.documentId.slice(0, 12)}
          </span>
        </div>

        <div className="ve-report-title-row">
          <div className="ve-report-title-block">
            <div className="ve-compare-eyebrow-row">
              <span className="ve-dash-dot" aria-hidden="true" />
              <span className="ve-mono-sm ve-report-eyebrow">ATTORNEY CONSULTATION PREP</span>
            </div>
            <h1 className="ve-headline-lg ve-report-title">Next Steps · {displayTitle}</h1>
            <div className="ve-report-meta-strip">
              <span
                className={`ve-status-pill ve-mono-sm ${
                  isFallbackMode ? 've-status-pill--progress' : 've-status-pill--complete'
                }`}
              >
                {isFallbackMode ? '△ Deterministic Fallback' : '○ AI-Generated Checklist'}
              </span>
              <span
                className={`ve-status-pill ve-mono-sm ${
                  results.grounded ? 've-status-pill--complete' : 've-status-pill--progress'
                }`}
              >
                {results.grounded ? '○ Source Grounded' : '△ Limited Grounding'}
              </span>
            </div>
          </div>

          <div className="ve-report-actions">
            <Link
              href={`/compare?doc1=${documentId}`}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              <IconCompareArrows size={16} />
              <span>Compare Document</span>
            </Link>
            <button
              type="button"
              onClick={() => onCopyChecklist(checklistItems)}
              disabled={checklistItems.length === 0}
              className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
            >
              <IconCopyBrief size={16} />
              <span>Copy Checklist</span>
            </button>
          </div>
        </div>

        {copiedFeedback ? (
          <div role="status" aria-live="polite" className="ve-report-copy-pill ve-mono-sm">
            <IconVerifiedSeal size={15} />
            <span>{copiedFeedback}</span>
          </div>
        ) : null}

        {copyError ? (
          <div role="alert" className="ve-report-copy-pill is-error ve-mono-sm">
            <span>{copyError}</span>
          </div>
        ) : null}
      </header>

      {/* Educational Disclaimer & Mode Notices */}
      <section aria-label="Checklist notices" className="ve-report-banners">
        <aside className="ve-report-banner is-disclaimer">
          <div className="ve-report-banner-body">
            <IconInfoCircle size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">Educational Review Aid — Not Legal Advice</p>
              <p className="ve-body-lg">
                {results.disclaimer ||
                  'For educational purposes only. Items below are topics for review or attorney discussion — not personalized legal instructions.'}
              </p>
            </div>
          </div>
        </aside>

        {isFallbackMode ? (
          <div role="status" className="ve-report-banner is-warning">
            <div className="ve-report-banner-body">
              <IconAlertFlag size={18} />
              <div className="ve-report-banner-text">
                <p className="ve-label-lg">Deterministic Rule-Based Fallback Checklist</p>
                <p className="ve-body-lg">
                  Generated from deterministic pattern extraction ({record.modelName || 'fallback'}
                  {nextStepsProviderStatus ? ` · provider status: ${nextStepsProviderStatus}` : ''}
                  ). Review your original file directly to catch subtle clauses.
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
                  Some sections or dates could not be fully verified in extracted text. Inspect
                  Clarification &amp; Uncertainty before relying on these items.
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* 12-Col Main Reading Split */}
      <div className="ve-report-grid">
        <div className="ve-report-main">
          {/* Interactive Checklist Card */}
          <section aria-labelledby="ve-ns-checklist-heading" className="ve-report-card">
            <div className="ve-report-section-head">
              <div>
                <h2 id="ve-ns-checklist-heading" className="ve-headline-sm ve-report-section-title">
                  Reading &amp; Review Checklist
                </h2>
                <p className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)', margin: '4px 0 0' }}>
                  Progress is saved in this browser for your account and document (not cloud synced).
                </p>
              </div>

              <span
                id="ve-ns-progress-label"
                className={`ve-status-pill ve-mono-sm ${
                  isAllComplete ? 've-status-pill--complete' : 've-status-pill--analysis'
                }`}
              >
                {completedCount} of {totalCount} completed · {percent}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-labelledby="ve-ns-progress-label"
              className="ve-ns-progress-track"
            >
              <div className="ve-ns-progress-fill" style={{ width: `${percent}%` }} />
            </div>

            <p className="ve-label-lg ve-finding-why" style={{ margin: 0 }}>
              {isAllComplete
                ? 'All listed review items are checked. Checking items tracks reading progress only and does not confirm this document is complete, favorable, or safe to sign.'
                : 'Checking items tracks your reading progress only — it does not confirm that a document is favorable or safe to sign.'}
            </p>

            {checklistItems.length === 0 ? (
              <div className="ve-qa-empty-card">
                <h3 className="ve-headline-sm" style={{ margin: 0 }}>
                  No next-step items extracted
                </h3>
                <p className="ve-body-lg ve-finding-why">
                  No obligations or review guidance items were generated for this document. Return
                  to the analysis report to inspect extracted clauses directly.
                </p>
                <Link
                  href={`/documents/${documentId}`}
                  className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                >
                  Back to Analysis Report
                </Link>
              </div>
            ) : (
              <ul className="ve-ns-list">
                {checklistItems.map((item) => {
                  const isChecked = Boolean(completedItems[item.id]);
                  const locationText = formatItemLocation(item.section, item.page);
                  return (
                    <li
                      key={item.id}
                      className={`ve-ns-item${isChecked ? ' is-completed' : ''}`}
                    >
                      <label htmlFor={`ve-chk-${item.id}`} className="ve-ns-check-label">
                        <input
                          id={`ve-chk-${item.id}`}
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleItem(item.id)}
                          className="ve-ns-checkbox"
                        />
                        <span className="ve-ns-item-body">
                          <span className="ve-attention-counts">
                            <span
                              className={`ve-status-pill ve-mono-sm ${
                                isChecked
                                  ? 've-status-pill--complete'
                                  : 've-status-pill--progress'
                              }`}
                            >
                              {isChecked ? '○ Completed' : '△ Pending'}
                            </span>
                            <span className="ve-report-meta-chip ve-mono-sm">{item.category}</span>
                            {locationText ? (
                              <span className="ve-mono-sm ve-finding-loc">{locationText}</span>
                            ) : null}
                          </span>
                          <span className="ve-label-lg ve-ns-item-title">{item.title}</span>
                          {item.detail ? (
                            <span className="ve-mono-sm ve-finding-why">{item.detail}</span>
                          ) : null}
                        </span>
                      </label>

                      {item.sourceText || item.section ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSourceCitation({
                              title: item.category === 'Obligation' ? 'Obligation Source' : item.title,
                              text: item.sourceText || item.title,
                              section: item.section,
                              page: item.page,
                              excerpt: Boolean(item.sourceText),
                            })
                          }
                          className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                        >
                          <IconOpenSourceQuote size={15} />
                          <span>View Source</span>
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Important Dates to Confirm */}
          {importantDates.length > 0 ? (
            <section aria-labelledby="ve-ns-dates-heading" className="ve-report-card">
              <h2 id="ve-ns-dates-heading" className="ve-headline-sm ve-report-section-title">
                Deadlines &amp; Dates to Verify ({importantDates.length})
              </h2>
              <div className="ve-dates-list">
                {importantDates.map((dt) => (
                  <article key={dt.id} className="ve-date-card">
                    <div className="ve-date-card-head">
                      <span className="ve-date-pill ve-mono-sm">
                        <IconCalendarDate size={15} />
                        <span>{dt.date}</span>
                      </span>
                      <span className="ve-mono-sm ve-finding-loc">
                        {formatItemLocation(dt.section, dt.page) || 'Location unavailable'}
                      </span>
                    </div>
                    <p className="ve-body-lg ve-finding-copy">{dt.description}</p>
                    {dt.actionRequired ? (
                      <p className="ve-label-lg ve-finding-why">
                        Topic to confirm: {dt.actionRequired}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {/* Attorney Questions */}
          <section aria-labelledby="ve-ns-questions-heading" className="ve-report-card">
            <div className="ve-report-section-head">
              <div>
                <h2 id="ve-ns-questions-heading" className="ve-headline-sm ve-report-section-title">
                  Questions for a Qualified Attorney
                </h2>
                <p className="ve-body-lg ve-finding-why" style={{ margin: '4px 0 0' }}>
                  Copy specific questions to discuss during legal consultation.
                </p>
              </div>
            </div>

            {uniqueQuestions.length === 0 ? (
              <p className="ve-body-lg ve-finding-why">
                No specific consultation questions were generated for this report.
              </p>
            ) : (
              <ul className="ve-ns-list">
                {uniqueQuestions.map((qText, idx) => (
                  <li key={idx} className="ve-ns-question-row">
                    <div className="ve-ns-question-lead">
                      <span className="ve-ns-q-num ve-mono-sm" aria-hidden="true">
                        Q{idx + 1}
                      </span>
                      <p className="ve-body-lg ve-finding-copy">{qText}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCopyQuestion(qText)}
                      className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn"
                    >
                      <IconCopyBrief size={15} />
                      <span>Copy</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Sticky Contextual Right Rail */}
        <aside aria-label="Clarification and missing information" className="ve-report-rail">
          <section className="ve-report-card">
            <div className="ve-report-section-head">
              <h2 className="ve-headline-sm ve-report-section-title">Missing Information</h2>
              <span
                className={`ve-status-pill ve-mono-sm ${
                  missingInfo.length > 0 ? 've-status-pill--failed' : 've-status-pill--complete'
                }`}
              >
                {missingInfo.length > 0 ? '▲ Absent' : '○ None flagged'}
              </span>
            </div>
            {missingInfo.length === 0 ? (
              <p className="ve-label-lg ve-finding-why">
                No explicit omissions were flagged, though extracted text can still omit exhibits or
                handwritten schedules.
              </p>
            ) : (
              <ul className="ve-guidance-list ve-label-lg">
                {missingInfo.map((info, idx) => (
                  <li key={idx}>{info}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="ve-report-card">
            <div className="ve-report-section-head">
              <h2 className="ve-headline-sm ve-report-section-title">
                Clarification &amp; Uncertainty
              </h2>
              <span className="ve-status-pill ve-status-pill--progress ve-mono-sm">△ Verify</span>
            </div>
            {clarifications.length === 0 && uncertaintyNotes.length === 0 ? (
              <p className="ve-label-lg ve-finding-why">
                Verify all dates, defined terms, and party obligations directly against your signed
                document.
              </p>
            ) : (
              <ul className="ve-guidance-list ve-label-lg">
                {clarifications.map((c, idx) => (
                  <li key={`c-${idx}`}>{c}</li>
                ))}
                {uncertaintyNotes.map((u, idx) => (
                  <li key={`u-${idx}`}>{u}</li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <ReportSourceModal citation={sourceCitation} onClose={() => setSourceCitation(null)} />
    </div>
  );
}
