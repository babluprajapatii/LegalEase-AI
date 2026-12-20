'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth-context';
import { PublicHeader } from './PublicHeader';
import { PublicFooter } from './PublicFooter';
import { ReportSourceModal, type ReportCitation } from './ReportModals';
import { AttentionBadge } from './AttentionBadge';
import {
  IconArrowForward,
  IconCalendarDate,
  IconChevronNext,
  IconCopyBrief,
  IconForumQA,
  IconInfoCircle,
  IconOpenSourceQuote,
  IconPrintReport,
  IconUploadFile,
} from './VerdantIcons';

export interface SampleClauseSection {
  number: number;
  title: string;
  text: string;
}

export interface SampleFinding {
  section: number;
  category: string;
  attention: 'high' | 'review' | 'low';
  title: string;
  meaning: string;
  followUp: string;
  sourceTitle: string;
  sourceText: string;
}

export interface SampleDateItem {
  label: string;
  value: string;
  dateTime?: string;
  sectionRef: string;
  attention: 'high' | 'review' | 'low';
}

export interface SampleObligationItem {
  party: 'Tenant' | 'Landlord';
  summary: string;
  sectionRef: string;
}

export interface SampleAttorneyQuestion {
  id: string;
  question: string;
  sectionRef: string;
}

export interface SampleReportViewProps {
  findings: SampleFinding[];
  clauses: SampleClauseSection[];
  dates: SampleDateItem[];
  obligations: SampleObligationItem[];
  attorneyQuestions: SampleAttorneyQuestion[];
  headerSlot?: React.ReactNode;
  uploadHrefOverride?: string;
}

function SampleUploadLink() {
  const { user, loading } = useAuth();
  const uploadHref = !loading && user ? '/upload' : '/login?next=/upload';

  return (
    <Link
      href={uploadHref}
      className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
    >
      <IconUploadFile size={17} />
      <span>Upload Your Own Document</span>
    </Link>
  );
}

const REVIEW_QUIZ = {
  question:
    'Under Section 4 of the sample lease, when is the $2,500 security deposit due, and does the clause state a return timeline?',
  options: [
    {
      id: 'a',
      label: 'Due at move-out; a 30-day return timeline is stated',
    },
    {
      id: 'b',
      label: 'Due upon signing; no return timeline is stated in Section 4',
    },
  ],
};

export default function SampleReportView({
  findings,
  clauses,
  dates,
  obligations,
  attorneyQuestions,
  headerSlot,
  uploadHrefOverride,
}: SampleReportViewProps) {

  const [sourceModalCitation, setSourceModalCitation] = useState<ReportCitation | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string>('');
  const [selectedChoice, setSelectedChoice] = useState<string>('');
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  async function handleCopyQuestion(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setCopyStatus('Copied illustrative question to clipboard.');
    } catch {
      setCopiedId(null);
      setCopyStatus('Select the question text above to copy it manually.');
    }
  }

  function handlePrint() {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  const quizFeedback =
    selectedChoice === 'b'
      ? {
          badge: '○ MATCHES SAMPLE CLAUSE (ILLUSTRATIVE)',
          text: 'Correct for this sample: Section 4 requires the $2,500 Security Deposit upon execution of the Agreement, and does not specify when the deposit will be returned.',
        }
      : selectedChoice === 'a'
        ? {
            badge: '△ REVIEW EXCERPT (ILLUSTRATIVE)',
            text: 'Not quite — Section 4 states the $2,500 Security Deposit is due upon execution (at signing), and does not state a return timeline.',
          }
        : {
            badge: 'EXPLANATION (ILLUSTRATIVE)',
            text: 'Section 4 requires the $2,500 Security Deposit upon execution of the Agreement, and omits a return timeline or deduction schedule.',
          };

  return (
    <div className="ve-page">
      {headerSlot ?? <PublicHeader />}

      <main className="ve-sample-main" id="main-content">
        {/* Editorial Report Header */}
        <section aria-labelledby="sample-title" className="ve-sample-hero">
          <div className="ve-sample-hero-top">
            <div className="ve-compare-eyebrow-row">
              <span className="ve-dash-dot" aria-hidden="true" />
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                PUBLIC PRODUCT DEMONSTRATION &middot; NO LOGIN REQUIRED
              </span>
            </div>
            <span
              className="ve-report-meta-chip ve-mono-sm"
              style={{
                background: 'var(--ve-color-ai-surface)',
                color: 'var(--ve-color-on-ai-surface)',
              }}
            >
              STATIC ILLUSTRATIVE LEASE SAMPLE
            </span>
          </div>

          <div className="ve-sample-hero-row">
            <div className="ve-sample-hero-copy">
              <h1 id="sample-title" className="ve-headline-lg" style={{ margin: 0 }}>
                Sample Residential Lease Walkthrough
              </h1>
              <p className="ve-body-lg ve-dash-subtitle">
                Explore how LegalEase AI organizes plain-language findings, expandable clause
                excerpts, key dates, obligations, and consultation questions using a static
                illustrative residential lease. No login is required, and this example is not live
                AI output or legal advice.
              </p>
            </div>

            <div className="ve-sample-hero-actions ve-print-hide">
              <a
                href="#full-lease"
                className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
              >
                <IconOpenSourceQuote size={17} />
                <span>Read Full Lease</span>
              </a>
              <button
                type="button"
                onClick={handlePrint}
                className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
              >
                <IconPrintReport size={17} />
                <span>Print Report</span>
              </button>
              {uploadHrefOverride ? (
                <Link
                  href={uploadHrefOverride}
                  className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
                >
                  <IconUploadFile size={17} />
                  <span>Upload Your Own Document</span>
                </Link>
              ) : (
                <SampleUploadLink />
              )}
            </div>
          </div>

          {/* Illustrative Metadata Strip */}
          <div className="ve-sample-meta-grid">
            <div className="ve-sample-meta-cell">
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                SAMPLE DOCUMENT
              </span>
              <span className="ve-label-lg">sample-lease-agreement.txt</span>
            </div>
            <div className="ve-sample-meta-cell">
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                LEASE TERM
              </span>
              <span className="ve-label-lg">Jan 15, 2024 – Jan 14, 2025</span>
            </div>
            <div className="ve-sample-meta-cell">
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                ILLUSTRATIVE FINDINGS
              </span>
              <span className="ve-label-lg">{findings.length} Clauses Highlighted</span>
            </div>
            <div className="ve-sample-meta-cell">
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                ACCESS MODE
              </span>
              <span className="ve-label-lg" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
                Public Walkthrough
              </span>
            </div>
          </div>
        </section>

        {/* Educational Disclaimer */}
        <aside aria-label="Educational disclaimer" className="ve-report-banner is-info">
          <div className="ve-report-banner-body">
            <IconInfoCircle size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">Educational demonstration only</p>
              <p className="ve-body-lg">
                All findings, dates, obligations, and review questions below are static
                illustrative examples grounded in the sample lease text — not live AI analysis or
                legal advice. Consult a qualified attorney for advice about your situation.
              </p>
            </div>
          </div>
        </aside>

        {/* Two-Column Reading Layout */}
        <div className="ve-sample-columns">
          {/* Primary Column */}
          <div className="ve-sample-primary">
            {/* Plain-Language Executive Summary */}
            <section aria-labelledby="summary-heading" className="ve-report-card">
              <div className="ve-report-section-head">
                <h2 id="summary-heading" className="ve-headline-sm ve-report-section-title">
                  Plain-Language Executive Summary
                </h2>
                <span className="ve-report-meta-chip ve-mono-sm">ILLUSTRATIVE SUMMARY</span>
              </div>
              <p className="ve-body-lg" style={{ margin: 0 }}>
                This 12-month residential lease between Landlord Properties LLC and Jane Doe covers
                123 Main Street, Apartment 4B, Metro City, NY 10001 from January 15, 2024 through
                January 14, 2025. Rent and the security deposit are each $2,500. Start by checking
                the deposit terms, mid-month start date payment calculation, and 24-hour entry
                notice requirement.
              </p>
            </section>

            {/* Key Findings & Expandable Original Excerpts */}
            <section
              aria-labelledby="findings-heading"
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ve-space-base)' }}
            >
              <div className="ve-report-section-head">
                <h2 id="findings-heading" className="ve-headline-sm ve-report-section-title">
                  Key Findings &amp; Clauses to Review (Illustrative)
                </h2>
                <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                  Attention levels are not safety guarantees
                </span>
              </div>

              {findings.map((finding, idx) => (
                <article key={finding.section} className="ve-report-card">
                  <div className="ve-report-section-head">
                    <span
                      className="ve-mono-sm"
                      style={{ color: 'var(--ve-color-on-surface-muted)' }}
                    >
                      ILLUSTRATIVE FINDING 0{idx + 1} &middot; SECTION {finding.section} (
                      {finding.category})
                    </span>
                    <AttentionBadge level={finding.attention} />
                  </div>

                  <h3 className="ve-headline-sm" style={{ margin: 0 }}>
                    {finding.title}
                  </h3>
                  <p className="ve-body-lg" style={{ margin: 0 }}>
                    {finding.meaning}
                  </p>
                  <p
                    className="ve-label-lg"
                    style={{ margin: 0, color: 'var(--ve-color-on-surface-muted)' }}
                  >
                    Follow-up to consider: {finding.followUp}
                  </p>

                  <details className="ve-sample-details">
                    <summary className="ve-sample-summary ve-label-lg">
                      <span>View original clause · Section {finding.section}</span>
                      <span className="ve-sample-chevron" aria-hidden="true">
                        <IconChevronNext size={18} />
                      </span>
                    </summary>
                    <blockquote className="ve-sample-blockquote">
                      <strong
                        className="ve-mono-sm"
                        style={{
                          display: 'block',
                          marginBottom: 6,
                          color: 'var(--ve-color-on-surface-muted)',
                        }}
                      >
                        {finding.section}. {finding.sourceTitle}
                      </strong>
                      “{finding.sourceText}”
                    </blockquote>
                  </details>

                  <div className="ve-print-hide" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setSourceModalCitation({
                          title: `${finding.section}. ${finding.sourceTitle}`,
                          text: finding.sourceText,
                          section: `Section ${finding.section}`,
                          excerpt: true,
                        })
                      }
                      className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
                    >
                      <IconOpenSourceQuote size={16} />
                      <span>Open Source Evidence</span>
                    </button>
                  </div>
                </article>
              ))}
            </section>

            {/* Full Lease Reader */}
            <section
              id="full-lease"
              aria-labelledby="full-lease-heading"
              className="ve-report-card"
              style={{ scrollMarginTop: '88px' }}
            >
              <div className="ve-report-section-head">
                <div className="ve-settings-profile-row">
                  <div className="ve-settings-avatar" aria-hidden="true">
                    <IconOpenSourceQuote size={18} />
                  </div>
                  <div>
                    <h2 id="full-lease-heading" className="ve-headline-sm ve-report-section-title">
                      Full Sample Lease Agreement
                    </h2>
                    <p className="ve-mono-sm" style={{ margin: '2px 0 0', color: 'var(--ve-color-on-surface-muted)' }}>
                      STATIC DEMONSTRATION DOCUMENT &middot; 10 SECTIONS
                    </p>
                  </div>
                </div>

                <a
                  href="/samples/sample-lease-agreement.txt"
                  className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn ve-print-hide"
                >
                  <span>Read raw .txt file</span>
                  <IconArrowForward size={15} />
                </a>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ve-space-base)' }}>
                {clauses.map((clause) => (
                  <div key={clause.number} className="ve-sample-lease-section">
                    <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                      SECTION {clause.number} &middot; {clause.title}
                    </span>
                    <p className="ve-sample-lease-text">{clause.text}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Rail */}
          <aside
            aria-label="Dates, obligations, and review questions"
            className="ve-sample-aside"
          >
            {/* Important Dates */}
            <section aria-labelledby="dates-heading" className="ve-report-card">
              <div className="ve-report-section-head">
                <div className="ve-settings-profile-row">
                  <div className="ve-settings-avatar" aria-hidden="true">
                    <IconCalendarDate size={18} />
                  </div>
                  <h2 id="dates-heading" className="ve-headline-sm ve-report-section-title">
                    Dates &amp; Deadlines
                  </h2>
                </div>
              </div>

              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ve-space-sm)' }}>
                {dates.map((item) => (
                  <li key={item.label} className="ve-date-card">
                    <div className="ve-report-section-head">
                      <span className="ve-label-lg" style={{ fontWeight: 600 }}>
                        {item.label}
                      </span>
                      <AttentionBadge level={item.attention} />
                    </div>
                    <p className="ve-body-lg" style={{ margin: '4px 0 2px' }}>
                      {item.dateTime ? <time dateTime={item.dateTime}>{item.value}</time> : item.value}
                    </p>
                    <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                      Ref: {item.sectionRef}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Key Obligations */}
            <section aria-labelledby="obligations-heading" className="ve-report-card">
              <div className="ve-report-section-head">
                <h2 id="obligations-heading" className="ve-headline-sm ve-report-section-title">
                  Key Obligations
                </h2>
                <span className="ve-report-meta-chip ve-mono-sm">ILLUSTRATIVE</span>
              </div>

              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ve-space-sm)' }}>
                {obligations.map((ob) => (
                  <li key={ob.party} className="ve-date-card">
                    <div className="ve-report-section-head">
                      <span className="ve-label-lg" style={{ fontWeight: 600 }}>
                        {ob.party}
                      </span>
                      <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                        {ob.sectionRef}
                      </span>
                    </div>
                    <p className="ve-label-lg" style={{ margin: '4px 0 0', color: 'var(--ve-color-on-surface-muted)' }}>
                      {ob.summary}
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            {/* Suggested Review / Attorney Questions */}
            <section aria-labelledby="attorney-q-heading" className="ve-report-card">
              <div className="ve-report-section-head">
                <div className="ve-settings-profile-row">
                  <div className="ve-settings-avatar" aria-hidden="true">
                    <IconForumQA size={18} />
                  </div>
                  <h2 id="attorney-q-heading" className="ve-headline-sm ve-report-section-title">
                    Questions to Ask
                  </h2>
                </div>
                <span className="ve-report-meta-chip ve-mono-sm">ILLUSTRATIVE</span>
              </div>

              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--ve-space-sm)' }}>
                {attorneyQuestions.map((q) => (
                  <li key={q.id} className="ve-date-card">
                    <p className="ve-label-lg" style={{ margin: '0 0 8px' }}>
                      “{q.question}”
                    </p>
                    <div className="ve-report-section-head">
                      <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                        Ref: {q.sectionRef}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyQuestion(q.id, q.question)}
                        className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn ve-print-hide"
                      >
                        <IconCopyBrief size={15} />
                        <span>{copiedId === q.id ? 'Copied' : 'Copy question'}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <p
                role="status"
                aria-live="polite"
                className="ve-mono-sm"
                style={{ margin: 0, color: 'var(--ve-color-on-ai-surface)' }}
              >
                {copyStatus}
              </p>
            </section>

            {/* Interactive Review Question */}
            <section
              aria-labelledby="review-q-heading"
              className="ve-report-card ve-print-hide"
            >
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
                INTERACTIVE REVIEW QUESTION (ILLUSTRATIVE)
              </span>
              <h2 id="review-q-heading" className="ve-headline-sm" style={{ margin: 0 }}>
                {REVIEW_QUIZ.question}
              </h2>

              <fieldset className="ve-sample-quiz-fieldset">
                <legend className="sr-only">Choose an illustrative answer</legend>
                {REVIEW_QUIZ.options.map((opt) => (
                  <label key={opt.id} className="ve-sample-quiz-option">
                    <input
                      type="radio"
                      name="rq-sample"
                      value={opt.id}
                      checked={selectedChoice === opt.id}
                      onChange={() => setSelectedChoice(opt.id)}
                    />
                    <span className="ve-label-lg">{opt.label}</span>
                  </label>
                ))}
              </fieldset>

              <button
                type="button"
                onClick={() => setQuizSubmitted(true)}
                className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
                style={{ width: '100%' }}
              >
                Check understanding
              </button>

              {quizSubmitted ? (
                <div role="status" className="ve-report-banner is-info">
                  <div className="ve-report-banner-body">
                    <IconInfoCircle size={17} />
                    <div className="ve-report-banner-text">
                      <p className="ve-mono-sm" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
                        {quizFeedback.badge}
                      </p>
                      <p className="ve-label-lg">{quizFeedback.text}</p>
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
          </aside>
        </div>

        <p className="ve-report-print-disclaimer" style={{ display: 'none' }}>
          For educational purposes only. Static illustrative sample report generated from
          sample-lease-agreement.txt. Not legal advice; consult a qualified attorney for advice
          about your situation.
        </p>
      </main>

      <PublicFooter />

      <ReportSourceModal
        citation={sourceModalCitation}
        onClose={() => setSourceModalCitation(null)}
      />
    </div>
  );
}
