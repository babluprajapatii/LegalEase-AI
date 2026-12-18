import React from 'react';
import Link from 'next/link';
import type { DocumentMetadata } from '../../lib/api';
import {
  IconUploadFile,
  IconCompareArrows,
  IconArrowForward,
  IconSearchGlass,
  IconDescriptionFile,
  IconFolderOpen,
  IconSearchOff,
  IconRefresh,
  IconInfoCircle,
} from './VerdantIcons';

export interface DashboardViewProps {
  displayName: string;
  documents: DocumentMetadata[];
  loading: boolean;
  fetchError: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onRetry: () => void;
}

interface StatusPresentation {
  label: string;
  symbol: string;
  className: string;
}

const PROCESSING_STATUS_MAP: Record<DocumentMetadata['processingStatus'], StatusPresentation> = {
  complete: {
    label: 'Analyzed',
    symbol: '○',
    className: 've-status-pill ve-status-pill--complete',
  },
  failed: {
    label: 'Failed',
    symbol: '▲',
    className: 've-status-pill ve-status-pill--failed',
  },
  uploading: {
    label: 'Uploading',
    symbol: '△',
    className: 've-status-pill ve-status-pill--progress',
  },
  validating: {
    label: 'Validating',
    symbol: '△',
    className: 've-status-pill ve-status-pill--progress',
  },
  extracting: {
    label: 'Extracting',
    symbol: '△',
    className: 've-status-pill ve-status-pill--progress',
  },
  analysis: {
    label: 'Analyzing',
    symbol: '△',
    className: 've-status-pill ve-status-pill--progress',
  },
};

export function getDashboardStatusPresentation(
  status: DocumentMetadata['processingStatus'],
): StatusPresentation {
  return PROCESSING_STATUS_MAP[status] ?? PROCESSING_STATUS_MAP.analysis;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDocumentDate(isoOrDate: Date | string): string {
  const parsed = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'Uploaded recently';
  }
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function buildDocumentSubtitle(doc: DocumentMetadata): string {
  const parts: string[] = [];
  if (typeof doc.pageCount === 'number' && doc.pageCount > 0) {
    parts.push(`${doc.pageCount} ${doc.pageCount === 1 ? 'page' : 'pages'}`);
  }
  parts.push(formatFileSize(doc.size));
  parts.push(formatDocumentDate(doc.uploadDate));
  return parts.join(' · ');
}

function getCountLabel(
  loading: boolean,
  fetchError: string | null,
  totalDocs: number,
  filteredCount: number,
  hasSearch: boolean,
): string {
  if (loading) {
    return 'Loading…';
  }
  if (fetchError) {
    return 'Unavailable';
  }
  if (totalDocs === 0) {
    return '0 files';
  }
  if (hasSearch) {
    return `${filteredCount} matching`;
  }
  return `${totalDocs} ${totalDocs === 1 ? 'file' : 'files'}`;
}

/**
 * Pure presentation layer for the Verdant Editorial dashboard workspace.
 * Always renders authentic user/document state with no fabricated sample documents.
 */
export default function DashboardView({
  displayName,
  documents,
  loading,
  fetchError,
  searchQuery,
  onSearchChange,
  onClearSearch,
  onRetry,
}: DashboardViewProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasSearch = normalizedQuery.length > 0;
  const filteredDocs = hasSearch
    ? documents.filter((doc) => doc.filename.toLowerCase().includes(normalizedQuery))
    : documents;
  const recentDocs = filteredDocs.slice(0, 5);
  const countLabel = getCountLabel(
    loading,
    fetchError,
    documents.length,
    filteredDocs.length,
    hasSearch,
  );

  return (
    <>
      {/* Welcome Masthead */}
      <header className="ve-dash-masthead">
        <div className="ve-dash-masthead-copy">
          <div className="ve-dash-greeting-row">
            <span className="ve-dash-dot" aria-hidden="true" />
            <h1 className="ve-headline-lg">Welcome, {displayName}</h1>
          </div>
          <p className="ve-body-lg ve-dash-subtitle">
            Upload a document to inspect plain-language clauses or compare two drafts side by side.
          </p>
        </div>

        <span className="ve-dash-disclaimer-pill ve-mono-sm">
          <IconInfoCircle size={15} className="ve-dash-disclaimer-icon" />
          <span>Educational tool · Not legal advice</span>
        </span>
      </header>

      {/* Two Primary Quick Actions: Upload Document & Compare Documents */}
      <section aria-label="Quick actions" className="ve-dash-actions">
        <Link href="/upload" className="ve-dash-action-card">
          <div className="ve-dash-action-lead">
            <span className="ve-dash-action-icon is-primary" aria-hidden="true">
              <IconUploadFile size={20} />
            </span>
            <div className="ve-dash-action-body">
              <span className="ve-headline-sm">Upload Document</span>
              <span className="ve-body-lg ve-dash-action-desc">
                Add a PDF, DOCX, or TXT file for grounded clause comprehension.
              </span>
              <span className="ve-mono-sm ve-dash-action-tag">PDF · DOCX · TXT</span>
            </div>
          </div>
          <IconArrowForward size={20} className="ve-dash-action-arrow" />
        </Link>

        <Link href="/compare" className="ve-dash-action-card">
          <div className="ve-dash-action-lead">
            <span className="ve-dash-action-icon is-secondary" aria-hidden="true">
              <IconCompareArrows size={20} />
            </span>
            <div className="ve-dash-action-body">
              <span className="ve-headline-sm">Compare Documents</span>
              <span className="ve-body-lg ve-dash-action-desc">
                Review differences between two versions of an agreement side by side.
              </span>
              <span className="ve-mono-sm ve-dash-action-tag">PAIRED VERSION DIFF</span>
            </div>
          </div>
          <IconArrowForward size={20} className="ve-dash-action-arrow" />
        </Link>
      </section>

      {/* Recent Documents Section */}
      <section aria-labelledby="recent-heading" className="ve-dash-recent">
        <div className="ve-dash-recent-header">
          <div className="ve-dash-recent-title-group">
            <h2 id="recent-heading" className="ve-headline-sm">
              Recent documents
            </h2>
            <span className="ve-dash-count-pill ve-mono-sm">{countLabel}</span>
          </div>

          <div className="ve-dash-search-wrap">
            <label htmlFor="doc-search" className="ve-skip-link">
              Search recent documents
            </label>
            <span className="ve-dash-search-icon" aria-hidden="true">
              <IconSearchGlass size={18} />
            </span>
            <input
              id="doc-search"
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search by filename…"
              className="ve-dash-search-input ve-body-lg"
            />
          </div>
        </div>

        {/* 1. Loading Skeletons */}
        {loading ? (
          <div
            className="ve-doc-list"
            role="status"
            aria-busy="true"
            aria-label="Loading documents"
          >
            {[0, 1, 2].map((index) => (
              <div key={index} className="ve-doc-row">
                <div className="ve-doc-row-main">
                  <div className="ve-doc-file-icon ve-skel-box" aria-hidden="true" />
                  <div className="ve-skel-rows">
                    <div className="ve-skel-box ve-skel-line-lg" />
                    <div className="ve-skel-box ve-skel-line-sm" />
                  </div>
                </div>
                <div className="ve-doc-row-actions">
                  <div className="ve-skel-box ve-skel-pill" />
                  <div className="ve-skel-box ve-skel-btn" />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* 2. Fetch Error with Retry */}
        {!loading && fetchError ? (
          <div role="alert" className="ve-dash-state-card is-error">
            <div className="ve-dash-error-title ve-headline-sm">
              <span aria-hidden="true" className="ve-mono-sm">
                ▲
              </span>
              <span>Unable to load your documents</span>
            </div>
            <p className="ve-body-lg ve-dash-error-copy">{fetchError}</p>
            <button
              type="button"
              onClick={onRetry}
              className="ve-dash-primary-btn ve-label-lg"
            >
              <IconRefresh size={16} />
              <span>Retry</span>
            </button>
          </div>
        ) : null}

        {/* 3. Empty First-Run State */}
        {!loading && !fetchError && documents.length === 0 ? (
          <div className="ve-dash-state-card">
            <div className="ve-dash-state-icon is-sage" aria-hidden="true">
              <IconFolderOpen size={22} />
            </div>
            <div className="ve-dash-state-copy">
              <h3 className="ve-headline-sm">No documents yet</h3>
              <p className="ve-body-lg">
                Upload a PDF, DOCX, or TXT file to start reading plain-language clause summaries.
              </p>
            </div>
            <Link href="/upload" className="ve-dash-primary-btn ve-label-lg">
              <IconUploadFile size={18} />
              <span>Upload Document</span>
            </Link>
          </div>
        ) : null}

        {/* 4. No Matching Search Results */}
        {!loading && !fetchError && documents.length > 0 && recentDocs.length === 0 ? (
          <div className="ve-dash-state-card">
            <div className="ve-dash-state-icon is-muted" aria-hidden="true">
              <IconSearchOff size={22} />
            </div>
            <div className="ve-dash-state-copy">
              <h3 className="ve-headline-sm">No matching documents</h3>
              <p className="ve-body-lg">
                No documents match &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
            </div>
            <button
              type="button"
              onClick={onClearSearch}
              className="ve-dash-secondary-btn ve-label-lg"
            >
              Clear search
            </button>
          </div>
        ) : null}

        {/* 5. Populated Recent Documents List */}
        {!loading && !fetchError && recentDocs.length > 0 ? (
          <>
            <div className="ve-doc-list">
              {recentDocs.map((doc) => {
                const status = getDashboardStatusPresentation(doc.processingStatus);
                return (
                  <div key={doc.id} className="ve-doc-row">
                    <div className="ve-doc-row-main">
                      <span className="ve-doc-file-icon" aria-hidden="true">
                        <IconDescriptionFile size={20} />
                      </span>
                      <div className="ve-doc-file-text">
                        <span className="ve-doc-filename ve-label-lg">{doc.filename}</span>
                        <span className="ve-doc-meta ve-mono-sm">
                          {buildDocumentSubtitle(doc)}
                        </span>
                      </div>
                    </div>

                    <div className="ve-doc-row-actions">
                      <span className={`${status.className} ve-label-lg`}>
                        <span aria-hidden="true">{status.symbol}</span>
                        <span>{status.label}</span>
                      </span>
                      <Link
                        href={`/documents/${doc.id}`}
                        className="ve-doc-view-btn ve-label-lg"
                        aria-label={`View ${doc.filename}`}
                      >
                        <span>View</span>
                        <IconArrowForward size={16} />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {documents.length > 5 && !hasSearch ? (
              <div>
                <Link href="/documents" className="ve-dash-secondary-btn ve-label-lg">
                  <span>View all {documents.length} documents</span>
                  <IconArrowForward size={16} />
                </Link>
              </div>
            ) : null}
          </>
        ) : null}
      </section>
    </>
  );
}
