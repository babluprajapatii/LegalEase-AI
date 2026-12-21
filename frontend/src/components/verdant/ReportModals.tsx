'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import type { ExplainClauseOutput } from '../../../../shared/types';
import {
  IconCloseX,
  IconOpenSourceQuote,
  IconRefresh,
  IconSparkExplain,
  IconSpinner,
} from './VerdantIcons';

export interface ReportCitation {
  title: string;
  text: string;
  section?: string;
  page?: number;
  excerpt?: boolean;
}

export interface ExplainTarget {
  clauseName: string;
  originalText?: string;
}

function useAccessibleModal(
  isOpen: boolean,
  onClose: () => void,
  dialogRef: React.RefObject<HTMLDivElement | null>,
  initialFocusRef: React.RefObject<HTMLElement | null>,
) {
  const previousActiveRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const initialFocusElementRef = useRef(initialFocusRef);

  onCloseRef.current = onClose;
  initialFocusElementRef.current = initialFocusRef;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    previousActiveRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const rafId = window.requestAnimationFrame(() => {
      initialFocusElementRef.current.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const previous = previousActiveRef.current;
      if (previous && previous.isConnected) {
        previous.focus();
      }
    };
  }, [isOpen]);

  return useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Tab' || !dialogRef.current) {
        return;
      }
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) {
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [dialogRef],
  );
}

export function ReportSourceModal({
  citation,
  onClose,
}: {
  citation: ReportCitation | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const handleKeyDown = useAccessibleModal(Boolean(citation), onClose, dialogRef, closeBtnRef);

  if (!citation) {
    return null;
  }

  const pageLabel =
    typeof citation.page === 'number' && Number.isFinite(citation.page) && citation.page > 0
      ? `Page ${citation.page} (unverified from extracted text)`
      : 'Page location unavailable';

  return (
    <div
      className="ve-dialog-backdrop ve-print-hidden"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ve-source-modal-title"
        aria-describedby="ve-source-modal-desc"
        className="ve-dialog ve-dialog--wide"
        onKeyDown={handleKeyDown}
      >
        <div className="ve-dialog-header-row">
          <div className="ve-dialog-head">
            <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
              <IconOpenSourceQuote size={18} />
            </div>
            <div className="ve-dialog-copy">
              <span className="ve-mono-sm ve-report-eyebrow">SOURCE EVIDENCE</span>
              <h2 id="ve-source-modal-title" className="ve-headline-sm">
                {citation.title}
              </h2>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="ve-dialog-close-icon"
            aria-label="Close source dialog"
            onClick={onClose}
          >
            <IconCloseX size={18} />
          </button>
        </div>

        <div id="ve-source-modal-desc" className="ve-report-meta-strip">
          {citation.section ? (
            <span className="ve-report-meta-chip ve-mono-sm">Section: {citation.section}</span>
          ) : null}
          <span className="ve-report-meta-chip ve-mono-sm">{pageLabel}</span>
        </div>

        {citation.excerpt ? (
          <div className="ve-modal-section">
            <p className="ve-label-lg">
              Verbatim reported excerpt from extracted text. Verify against your original document.
            </p>
            <blockquote className="ve-excerpt-quote ve-excerpt-md">{citation.text}</blockquote>
          </div>
        ) : (
          <div className="ve-modal-section">
            <p className="ve-label-lg">
              Report summary finding. An exact verbatim clause excerpt is unavailable for this item.
            </p>
            <p className="ve-body-lg ve-finding-copy">{citation.text}</p>
          </div>
        )}

        <div className="ve-dialog-actions">
          <button
            type="button"
            className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReportExplainModal({
  target,
  loading,
  error,
  explanation,
  onRetry,
  onClose,
}: {
  target: ExplainTarget | null;
  loading: boolean;
  error: string | null;
  explanation: ExplainClauseOutput | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const handleKeyDown = useAccessibleModal(Boolean(target), onClose, dialogRef, closeBtnRef);

  if (!target) {
    return null;
  }

  const isFallback = Boolean(
    explanation &&
      (explanation.isFallback ||
        explanation.analysisMode === 'fallback' ||
        explanation.modelName?.includes('fallback')),
  );

  const excerptToDisplay = explanation?.originalText || target.originalText;

  return (
    <div
      className="ve-dialog-backdrop ve-print-hidden"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ve-explain-modal-title"
        className="ve-dialog ve-dialog--wide"
        onKeyDown={handleKeyDown}
      >
        <div className="ve-dialog-header-row">
          <div className="ve-dialog-head">
            <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
              <IconSparkExplain size={18} />
            </div>
            <div className="ve-dialog-copy">
              <span className="ve-mono-sm ve-report-eyebrow">PLAIN-LANGUAGE EXPLANATION</span>
              <h2 id="ve-explain-modal-title" className="ve-headline-sm">
                {explanation?.clauseName || target.clauseName}
              </h2>
              {!loading && explanation ? (
                <div className="ve-report-meta-strip">
                  <span
                    className={`ve-status-pill ve-mono-sm ${
                      isFallback ? 've-status-pill--progress' : 've-status-pill--complete'
                    }`}
                  >
                    {isFallback ? '△ Rule-Based Fallback' : '○ AI Explanation'}
                  </span>
                  {isFallback && explanation.providerStatus && explanation.providerStatus !== 'ok' ? (
                    <span className="ve-report-meta-chip ve-mono-sm">
                      Status: {explanation.providerStatus}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="ve-dialog-close-icon"
            aria-label="Close clause explanation"
            onClick={onClose}
          >
            <IconCloseX size={18} />
          </button>
        </div>

        {loading ? (
          <div role="status" aria-busy="true" className="ve-modal-loading">
            <IconSpinner size={20} className="ve-auth-spinner" />
            <div className="ve-modal-section">
              <p className="ve-label-lg">Generating plain-language explanation…</p>
              <p className="ve-mono-sm ve-finding-why">
                Reviewing clause wording against extracted context.
              </p>
            </div>
          </div>
        ) : null}

        {!loading && error ? (
          <div role="alert" className="ve-dialog-error">
            <p className="ve-label-lg">Could not generate clause explanation</p>
            <p className="ve-body-lg">{error}</p>
          </div>
        ) : null}

        {excerptToDisplay ? (
          <div className="ve-modal-section">
            <h3 className="ve-mono-sm ve-report-eyebrow">REPORTED EXCERPT</h3>
            <blockquote className="ve-excerpt-quote ve-excerpt-md">{excerptToDisplay}</blockquote>
            {explanation?.citationVerified === false ? (
              <p className="ve-mono-sm ve-finding-loc" style={{ margin: '4px 0 0' }}>
                △ Excerpt could not be matched verbatim against extracted text.
              </p>
            ) : null}
          </div>
        ) : null}

        {!loading && !error && explanation ? (
          <>
            <div className="ve-modal-section">
              <h3 className="ve-mono-sm ve-report-eyebrow">PLAIN ENGLISH SUMMARY</h3>
              <p className="ve-body-lg ve-finding-copy">{explanation.plainExplanation}</p>
            </div>

            <div className="ve-modal-section">
              <h3 className="ve-mono-sm ve-report-eyebrow">WHY IT MATTERS</h3>
              <p className="ve-body-lg ve-finding-copy">{explanation.whyItMatters}</p>
            </div>

            {explanation.whatToClarify && explanation.whatToClarify.length > 0 ? (
              <div className="ve-modal-section">
                <h3 className="ve-mono-sm ve-report-eyebrow">WHAT TO CLARIFY OR CHECK</h3>
                <ul className="ve-guidance-list ve-body-lg">
                  {explanation.whatToClarify.map((point, index) => (
                    <li key={index}>{point}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {explanation.sourceReference ? (
              <p className="ve-mono-sm ve-finding-why">
                Source reference: {explanation.sourceReference}
              </p>
            ) : null}

            <div className="ve-report-banner is-disclaimer">
              <p className="ve-mono-sm" style={{ margin: 0 }}>
                {explanation.disclaimer}
              </p>
            </div>
          </>
        ) : null}

        <div className="ve-dialog-actions">
          {!loading && error ? (
            <button
              type="button"
              className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
              onClick={onRetry}
            >
              <IconRefresh size={16} />
              <span>Retry</span>
            </button>
          ) : null}
          <button
            type="button"
            className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
