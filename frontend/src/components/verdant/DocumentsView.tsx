'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import type { DocumentMetadata } from '../../lib/api';
import { formatDocumentDate, formatFileSize } from './DashboardView';
import { getExtensionBadge } from './UploadView';
import {
  DOCUMENT_FILTER_OPTIONS,
  ProcessingStatus,
  matchesDocumentFilter,
  type FilterStatus,
} from '../../lib/document-filters';
import {
  IconUploadFile,
  IconSearchGlass,
  IconSearchOff,
  IconFolderOpen,
  IconDescriptionFile,
  IconTrashDelete,
  IconRefresh,
  IconCloseX,
  IconVerifiedSeal,
  IconSpinner,
} from './VerdantIcons';

export interface DocumentsViewProps {
  documents: DocumentMetadata[];
  loading: boolean;
  fetchError: string | null;
  searchQuery: string;
  filter: FilterStatus;
  feedback: string | null;
  deleteError: string | null;
  deleteDocTarget: DocumentMetadata | null;
  deleteDialogError: string | null;
  deleting: boolean;
  isHistoryRoute?: boolean;
  onSearchChange: (value: string) => void;
  onFilterChange: (nextFilter: FilterStatus) => void;
  onClearFilters: () => void;
  onRetry: () => void;
  onDismissFeedback: () => void;
  onDismissDeleteError: () => void;
  onRequestDelete: (doc: DocumentMetadata, triggerEl?: HTMLElement | null) => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

export interface LibraryStatusPresentation {
  label: string;
  detail: string;
  symbol: string;
  pillClass: string;
  isFailed?: boolean;
}

export function getLibraryStatusPresentation(doc: DocumentMetadata): LibraryStatusPresentation {
  const status = (doc.processingStatus || '').toLowerCase();
  const hasAnalysisIds = Array.isArray(doc.analysisIds) && doc.analysisIds.length > 0;

  switch (status) {
    case ProcessingStatus.COMPLETE:
      if (hasAnalysisIds) {
        return {
          label: 'Analyzed · Report ready',
          detail: 'AI analysis report available',
          symbol: '○',
          pillClass: 've-status-pill ve-status-pill--complete',
        };
      }
      return {
        label: 'Processed · Ready for report',
        detail: 'Text extracted — open View Analysis for report',
        symbol: '○',
        pillClass: 've-status-pill ve-status-pill--complete',
      };
    case ProcessingStatus.ANALYSIS:
      return {
        label: 'Running AI analysis',
        detail: 'AI report generation in progress',
        symbol: '△',
        pillClass: 've-status-pill ve-status-pill--analysis',
      };
    case ProcessingStatus.EXTRACTING:
      return {
        label: 'Extracting text',
        detail: 'Report unavailable until extraction completes',
        symbol: '△',
        pillClass: 've-status-pill ve-status-pill--progress',
      };
    case ProcessingStatus.VALIDATING:
      return {
        label: 'Validating',
        detail: 'Checking file signature before extraction',
        symbol: '△',
        pillClass: 've-status-pill ve-status-pill--progress',
      };
    case ProcessingStatus.UPLOADING:
      return {
        label: 'Uploading',
        detail: 'Report unavailable until upload finishes',
        symbol: '△',
        pillClass: 've-status-pill ve-status-pill--progress',
      };
    case ProcessingStatus.FAILED:
      return {
        label: 'Failed',
        detail: doc.errorMessage || 'Processing failed · Report unavailable',
        symbol: '▲',
        pillClass: 've-status-pill ve-status-pill--failed',
        isFailed: true,
      };
    default:
      return {
        label: doc.processingStatus || 'Processing',
        detail: 'Status updating',
        symbol: '△',
        pillClass: 've-status-pill ve-status-pill--progress',
      };
  }
}

function getLibraryCountLabel(
  loading: boolean,
  fetchError: string | null,
  totalCount: number,
  filteredCount: number,
  hasActiveFilterOrSearch: boolean,
): string {
  if (loading) {
    return 'Loading documents…';
  }
  if (fetchError) {
    return 'Unable to load documents';
  }
  if (totalCount === 0) {
    return '0 documents';
  }
  if (hasActiveFilterOrSearch) {
    return filteredCount === 0
      ? '0 matching documents'
      : `Showing ${filteredCount} of ${totalCount} ${totalCount === 1 ? 'document' : 'documents'}`;
  }
  return `Showing ${totalCount} ${totalCount === 1 ? 'document' : 'documents'}`;
}

/**
 * Pure presentation layer for Verdant Editorial /documents and /history.
 * Uses real ProcessingStatus enum values, authentic ownership metadata, accessible filter tabs,
 * responsive desktop-table / mobile-card layout, and explicit confirmation dialog before delete.
 */
export default function DocumentsView({
  documents,
  loading,
  fetchError,
  searchQuery,
  filter,
  feedback,
  deleteError,
  deleteDocTarget,
  deleteDialogError,
  deleting,
  isHistoryRoute = false,
  onSearchChange,
  onFilterChange,
  onClearFilters,
  onRetry,
  onDismissFeedback,
  onDismissDeleteError,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: DocumentsViewProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasSearch = normalizedQuery.length > 0;
  const hasActiveFilterOrSearch = hasSearch || filter !== 'all';

  const filteredDocs = documents.filter((doc) => {
    const matchesSearch = !hasSearch || doc.filename.toLowerCase().includes(normalizedQuery);
    return matchesSearch && matchesDocumentFilter(doc.processingStatus, filter);
  });

  const countLabel = getLibraryCountLabel(
    loading,
    fetchError,
    documents.length,
    filteredDocs.length,
    hasActiveFilterOrSearch,
  );

  const handleFilterKeyDown = useCallback(
    (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
      const total = DOCUMENT_FILTER_OPTIONS.length;
      let nextIndex: number | null = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % total;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + total) % total;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = total - 1;

      if (nextIndex !== null) {
        event.preventDefault();
        const option = DOCUMENT_FILTER_OPTIONS[nextIndex];
        onFilterChange(option.value);
        tabRefs.current[nextIndex]?.focus();
      }
    },
    [onFilterChange],
  );

  // Modal dialog focus management and Escape key handling
  useEffect(() => {
    if (!deleteDocTarget) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const rafId = window.requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) {
        event.preventDefault();
        onCancelDelete();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [deleteDocTarget, deleting, onCancelDelete]);

  const handleDialogKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialogRef.current) {
      return;
    }
    const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);

  const showTableHead = !loading && !fetchError && documents.length > 0;

  return (
    <div className="ve-docs-inner">
      {/* Masthead */}
      <header className="ve-dash-masthead">
        <div className="ve-dash-masthead-copy">
          <div className="ve-dash-greeting-row">
            <span className="ve-dash-dot" aria-hidden="true" />
            <h1 className="ve-headline-lg">
              {isHistoryRoute ? 'Document History' : 'Documents'}
            </h1>
            <span className="ve-upload-pill ve-mono-sm">
              {isHistoryRoute ? 'CHRONOLOGICAL LOG' : 'DOCUMENT LIBRARY'}
            </span>
          </div>
          <p className="ve-body-lg ve-dash-subtitle">
            {isHistoryRoute
              ? 'Chronological history of uploaded agreements, processing statuses, and analysis reports.'
              : 'Review uploaded files, track real processing stages, and open analysis reports.'}
          </p>
        </div>

        <Link href="/upload" className="ve-dash-primary-btn ve-label-lg">
          <IconUploadFile size={18} />
          <span>Upload Document</span>
        </Link>
      </header>

      {/* Search & Enum Status Filters */}
      <section aria-label="Search and filter documents" className="ve-docs-controls">
        <div className="ve-docs-controls-top">
          <div role="tablist" aria-label="Filter by status" className="ve-docs-filters">
            {DOCUMENT_FILTER_OPTIONS.map((option, index) => {
              const selected = filter === option.value;
              return (
                <button
                  key={option.value}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  data-filter={option.value}
                  onClick={() => onFilterChange(option.value)}
                  onKeyDown={(e) => handleFilterKeyDown(index, e)}
                  className={`ve-docs-filter-btn ve-label-lg${selected ? ' is-active' : ''}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="ve-docs-search-wrap">
            <label htmlFor="all-documents-search" className="ve-skip-link">
              Search documents by filename
            </label>
            <span className="ve-dash-search-icon" aria-hidden="true">
              <IconSearchGlass size={18} />
            </span>
            <input
              id="all-documents-search"
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search by filename…"
              className="ve-docs-search-input ve-body-lg"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="ve-docs-search-clear"
              >
                <IconCloseX size={16} />
              </button>
            ) : null}
          </div>
        </div>

        <p id="docs-count-label" className="ve-docs-count ve-mono-sm">
          {countLabel}
        </p>
      </section>

      {/* Inline Delete Feedback Banners */}
      {feedback ? (
        <div role="status" aria-live="polite" className="ve-docs-banner is-success">
          <div className="ve-docs-banner-copy ve-body-lg">
            <IconVerifiedSeal size={18} />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={onDismissFeedback}
            className="ve-docs-banner-dismiss"
          >
            <IconCloseX size={18} />
          </button>
        </div>
      ) : null}

      {deleteError ? (
        <div role="alert" className="ve-docs-banner is-error">
          <div className="ve-docs-banner-copy ve-body-lg">
            <span aria-hidden="true" className="ve-mono-sm">
              ▲
            </span>
            <span>{deleteError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error notification"
            onClick={onDismissDeleteError}
            className="ve-docs-banner-dismiss"
          >
            <IconCloseX size={18} />
          </button>
        </div>
      ) : null}

      {/* Main Document List Surface */}
      <section aria-label="Document list" className="ve-docs-surface">
        {showTableHead ? (
          <div className="ve-docs-table-head ve-mono-sm">
            <div>DOCUMENT</div>
            <div>STATUS &amp; REPORT AVAILABILITY</div>
            <div className="ve-docs-head-actions">ACTIONS</div>
          </div>
        ) : null}

        {/* 1. Loading Skeletons */}
        {loading ? (
          <div role="status" aria-busy="true" aria-label="Loading documents">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="ve-docs-row">
                <div className="ve-docs-doc-cell">
                  <div className="ve-doc-file-icon ve-skel-box" aria-hidden="true" />
                  <div className="ve-skel-rows">
                    <div className="ve-skel-box ve-skel-line-lg" />
                    <div className="ve-skel-box ve-skel-line-sm" />
                  </div>
                </div>
                <div className="ve-docs-status-cell">
                  <div className="ve-skel-box ve-skel-pill" />
                </div>
                <div className="ve-docs-row-actions">
                  <div className="ve-skel-box ve-skel-btn" />
                  <div className="ve-skel-box ve-skel-btn" />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* 2. Fetch Error with Retry */}
        {!loading && fetchError ? (
          <div role="alert" className="ve-docs-empty-panel">
            <div className="ve-dialog-icon" aria-hidden="true">
              <span className="ve-mono-sm">▲</span>
            </div>
            <h2 className="ve-headline-sm">Could not load your documents</h2>
            <p className="ve-body-lg">{fetchError}</p>
            <button
              type="button"
              onClick={onRetry}
              className="ve-dash-secondary-btn ve-label-lg"
            >
              <IconRefresh size={16} />
              <span>Retry</span>
            </button>
          </div>
        ) : null}

        {/* 3. Empty First-Run Library */}
        {!loading && !fetchError && documents.length === 0 ? (
          <div className="ve-docs-empty-panel">
            <div className="ve-dash-state-icon is-sage" aria-hidden="true">
              <IconFolderOpen size={20} />
            </div>
            <h2 className="ve-headline-sm">Your document library is empty</h2>
            <p className="ve-body-lg">
              Upload a PDF, DOCX, or TXT contract to extract text and review plain-language clause explanations.
            </p>
            <Link href="/upload" className="ve-dash-primary-btn ve-label-lg">
              <IconUploadFile size={18} />
              <span>Upload Document</span>
            </Link>
          </div>
        ) : null}

        {/* 4. No Matching Search or Status Filter Results */}
        {!loading && !fetchError && documents.length > 0 && filteredDocs.length === 0 ? (
          <div className="ve-docs-empty-panel">
            <div className="ve-dash-state-icon is-muted" aria-hidden="true">
              <IconSearchOff size={20} />
            </div>
            <h2 className="ve-headline-sm">No matching documents</h2>
            <p className="ve-body-lg">
              {hasSearch
                ? `No documents match “${searchQuery.trim()}” in the selected status filter.`
                : 'No documents match the selected status filter.'}
            </p>
            <button
              type="button"
              onClick={onClearFilters}
              className="ve-dash-secondary-btn ve-label-lg"
            >
              Clear filters
            </button>
          </div>
        ) : null}

        {/* 5. Populated Rows */}
        {!loading && !fetchError && filteredDocs.length > 0 ? (
          <div>
            {filteredDocs.map((doc) => {
              const statusInfo = getLibraryStatusPresentation(doc);
              const ext = getExtensionBadge(doc.filename);
              return (
                <article key={doc.id} className="ve-docs-row">
                  <div className="ve-docs-doc-cell">
                    <span
                      className={`ve-doc-file-icon${statusInfo.isFailed ? ' is-failed' : ''}`}
                      aria-hidden="true"
                    >
                      <IconDescriptionFile size={20} />
                    </span>
                    <div className="ve-doc-file-text">
                      <span className="ve-doc-filename ve-label-lg">{doc.filename}</span>
                      <span className="ve-doc-meta ve-mono-sm">
                        {ext} · {formatFileSize(doc.size)} · {formatDocumentDate(doc.uploadDate)}
                        {typeof doc.pageCount === 'number' && doc.pageCount > 0
                          ? ` · ${doc.pageCount} ${doc.pageCount === 1 ? 'page' : 'pages'}`
                          : ''}
                      </span>
                    </div>
                  </div>

                  <div className="ve-docs-status-cell">
                    <span
                      role="status"
                      aria-label={`Status: ${statusInfo.label}`}
                      className={`${statusInfo.pillClass} ve-label-lg`}
                    >
                      <span aria-hidden="true">{statusInfo.symbol}</span>
                      <span>{statusInfo.label}</span>
                    </span>
                    <span
                      className={`ve-docs-status-note ve-mono-sm${statusInfo.isFailed ? ' is-failed' : ''}`}
                    >
                      {statusInfo.detail}
                    </span>
                  </div>

                  <div className="ve-docs-row-actions">
                    <Link
                      href={`/documents/${doc.id}`}
                      aria-label={`View analysis for ${doc.filename}`}
                      className="ve-doc-view-btn ve-label-lg"
                    >
                      View Analysis
                    </Link>
                    <button
                      type="button"
                      aria-label={`Delete ${doc.filename}`}
                      onClick={(event) => onRequestDelete(doc, event.currentTarget)}
                      className="ve-docs-delete-btn ve-label-lg"
                    >
                      <IconTrashDelete size={16} />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Accessible Delete Confirmation Modal Dialog */}
      {deleteDocTarget ? (
        <div
          className="ve-dialog-backdrop"
          onClick={() => {
            if (!deleting) onCancelDelete();
          }}
        >
          <div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            aria-describedby="delete-dialog-desc"
            className="ve-dialog"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={handleDialogKeyDown}
          >
            <div className="ve-dialog-head">
              <div className="ve-dialog-icon" aria-hidden="true">
                <IconTrashDelete size={20} />
              </div>
              <div className="ve-dialog-copy">
                <h2 id="delete-dialog-title" className="ve-headline-sm">
                  Delete document?
                </h2>
                <p id="delete-dialog-desc" className="ve-body-lg">
                  Are you sure you want to permanently remove{' '}
                  <span className="ve-dialog-filename ve-mono-sm">
                    {deleteDocTarget.filename}
                  </span>{' '}
                  and any associated analysis or Q&amp;A history? This action cannot be undone.
                </p>
              </div>
            </div>

            {deleteDialogError ? (
              <div role="alert" className="ve-dialog-error ve-label-lg">
                <span aria-hidden="true" className="ve-mono-sm">
                  ▲{' '}
                </span>
                <span>{deleteDialogError}</span>
              </div>
            ) : null}

            <div className="ve-dialog-actions">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={deleting}
                onClick={onCancelDelete}
                className="ve-dash-secondary-btn ve-label-lg"
              >
                Cancel
              </button>
              <button
                id="confirm-delete-btn"
                type="button"
                disabled={deleting}
                aria-busy={deleting}
                onClick={onConfirmDelete}
                className="ve-danger-btn ve-label-lg"
              >
                {deleting ? <IconSpinner size={16} className="ve-auth-spinner" /> : null}
                <span>
                  {deleting
                    ? 'Deleting…'
                    : deleteDialogError
                      ? 'Retry Delete'
                      : 'Delete Permanently'}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
