import React from 'react';
import Link from 'next/link';
import type { DocumentMetadata } from '../../lib/api';
import {
  IconUploadFile,
  IconFolderOpen,
  IconDescriptionFile,
  IconSwapArrows,
  IconTrashDelete,
  IconArrowForward,
  IconArrowBack,
  IconRefresh,
  IconLockShield,
  IconSpinner,
} from './VerdantIcons';

export type UploadUiStage =
  | 'idle'
  | 'selected'
  | 'invalid'
  | 'uploading'
  | 'extracting'
  | 'analyzing'
  | 'complete'
  | 'failed';

export type UploadTransferMode = 'initiating' | 'direct' | 'gcs' | 'fallback';

export interface SelectedUploadFileInfo {
  name: string;
  size: number;
  type?: string;
}

export interface UploadViewProps {
  stage: UploadUiStage;
  dragOver: boolean;
  selectedFile: SelectedUploadFileInfo | null;
  isSampleFile: boolean;
  error: string | null;
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  transferMode: UploadTransferMode;
  loadingSample: boolean;
  resultDoc: DocumentMetadata | null;
  resultDocId: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onDragEnter: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBrowseClick: () => void;
  onUseSample: () => void;
  onRemoveFile: () => void;
  onStartUpload: () => void;
  onRetryUpload: () => void;
  onReset: () => void;
}

export function formatUploadBytes(bytes: number): string {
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

export function getExtensionBadge(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return 'DOC';
  const ext = filename.slice(idx + 1).toUpperCase();
  if (ext === 'PDF' || ext === 'DOCX' || ext === 'TXT') {
    return ext;
  }
  return 'DOC';
}

function getPipelineStepState(
  stage: UploadUiStage,
  step: 1 | 2 | 3,
): 'idle' | 'active' | 'done' {
  if (stage === 'idle' || stage === 'invalid') {
    return step === 1 ? 'active' : 'idle';
  }
  if (stage === 'selected') {
    return step === 1 ? 'done' : 'idle';
  }
  if (stage === 'uploading') {
    if (step === 1) return 'done';
    if (step === 2) return 'active';
    return 'idle';
  }
  if (stage === 'extracting') {
    if (step <= 2) return 'done';
    return 'active';
  }
  if (stage === 'analyzing' || stage === 'complete') {
    return 'done';
  }
  if (stage === 'failed') {
    return step === 1 ? 'done' : 'idle';
  }
  return 'idle';
}

function renderStepClass(state: 'idle' | 'active' | 'done'): string {
  if (state === 'done') return 've-upload-step ve-mono-sm is-done';
  if (state === 'active') return 've-upload-step ve-mono-sm is-active';
  return 've-upload-step ve-mono-sm';
}

/**
 * Pure presentation layer for the Verdant Editorial /upload flow.
 * Supports all truthful stages cleanly: idle, drag, selected preview, validation error,
 * upload progress / fallback transfer, text extraction, optional analysis state, complete, and retryable error.
 */
export default function UploadView({
  stage,
  dragOver,
  selectedFile,
  isSampleFile,
  error,
  progress,
  loadedBytes,
  totalBytes,
  transferMode,
  loadingSample,
  resultDoc,
  resultDocId,
  fileInputRef,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onFileInputChange,
  onBrowseClick,
  onUseSample,
  onRemoveFile,
  onStartUpload,
  onRetryUpload,
  onReset,
}: UploadViewProps) {
  const showDropzone =
    stage === 'idle' || stage === 'selected' || stage === 'invalid' || stage === 'failed';
  const showSelectedChip =
    Boolean(selectedFile) &&
    (stage === 'selected' || stage === 'failed');
  const isBusy =
    stage === 'uploading' || stage === 'extracting' || stage === 'analyzing';
  const canSubmit = stage === 'selected' && Boolean(selectedFile);

  const step1State = getPipelineStepState(stage, 1);
  const step2State = getPipelineStepState(stage, 2);
  const step3State = getPipelineStepState(stage, 3);

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const isIndeterminateUpload =
    transferMode === 'initiating' || transferMode === 'fallback';

  return (
    <div className="ve-upload-shell">
      <Link href="/dashboard" className="ve-upload-back-link ve-label-lg">
        <IconArrowBack size={16} />
        <span>Back to Dashboard</span>
      </Link>

      {/* Masthead */}
      <header className="ve-dash-masthead">
        <div className="ve-dash-masthead-copy">
          <div className="ve-dash-greeting-row">
            <span className="ve-dash-dot" aria-hidden="true" />
            <h1 className="ve-headline-lg">Upload a document</h1>
            <span className="ve-upload-pill ve-mono-sm">ONE FILE AT A TIME</span>
          </div>
          <p className="ve-body-lg ve-dash-subtitle">
            Upload one contract, lease, or policy to extract its text for educational clause comprehension.
          </p>
        </div>
      </header>

      {/* Upload Workspace Card */}
      <section aria-label="Document upload" className="ve-upload-card">
        {/* 3-Stage Pipeline Indicator */}
        <div className="ve-upload-steps-bar">
          <div className="ve-upload-steps-list" aria-label="Upload workflow stages">
            <span className={renderStepClass(step1State)}>1. Validate</span>
            <span className="ve-upload-step-arrow ve-mono-sm" aria-hidden="true">
              →
            </span>
            <span className={renderStepClass(step2State)}>2. Upload</span>
            <span className="ve-upload-step-arrow ve-mono-sm" aria-hidden="true">
              →
            </span>
            <span className={renderStepClass(step3State)}>3. Extract text</span>
          </div>
          <span className="ve-upload-steps-limit ve-mono-sm">
            Max 10 MB · PDF, DOCX, TXT
          </span>
        </div>

        {/* Hidden native file input triggered by accessible controls */}
        <input
          ref={fileInputRef}
          id="file-input"
          type="file"
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="ve-skip-link"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFileInputChange}
        />

        {/* Dropzone (Idle / Drag / Replaceable on Selected or Error) */}
        {showDropzone ? (
          <div
            id="upload-zone"
            data-drag={dragOver ? 'true' : 'false'}
            className="ve-upload-dropzone"
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('button, a')) return;
              onBrowseClick();
            }}
          >
            {/* Pure CSS Layered Mini-Document Stack */}
            <div className="ve-upload-mini-doc" aria-hidden="true">
              <div className="ve-upload-mini-back" />
              <div className="ve-upload-mini-front">
                <div className="ve-upload-mini-dots">
                  <span className="ve-upload-mini-dot-bronze" />
                  <span className="ve-upload-mini-dot-sage" />
                </div>
                <div className="ve-upload-mini-lines">
                  <span className="ve-upload-mini-line" />
                  <span className="ve-upload-mini-line is-short" />
                </div>
                <IconUploadFile size={15} className="ve-upload-mini-icon" />
              </div>
            </div>

            <div className="ve-upload-drop-copy">
              <p id="dropzone-title" className="ve-headline-sm">
                {dragOver ? 'Release to attach your document' : 'Drop your document here'}
              </p>
              <p className="ve-body-lg ve-upload-drop-sub">
                Non-empty file required · Text extraction runs before clause comprehension
              </p>
            </div>

            <div
              className="ve-upload-formats"
              aria-label="Supported file formats and size limit"
            >
              <span className="ve-upload-format-chip ve-mono-sm">PDF</span>
              <span className="ve-upload-format-chip ve-mono-sm">DOCX</span>
              <span className="ve-upload-format-chip ve-mono-sm">TXT</span>
              <span className="ve-upload-format-chip is-limit ve-mono-sm">Max 10 MB</span>
            </div>

            <div className="ve-upload-drop-actions">
              <button
                id="browse-files-btn"
                type="button"
                onClick={onBrowseClick}
                className="ve-dash-primary-btn ve-label-lg"
              >
                <IconFolderOpen size={18} />
                <span>Browse files</span>
              </button>
              <button
                id="sample-doc-btn"
                type="button"
                onClick={onUseSample}
                disabled={loadingSample}
                className="ve-dash-secondary-btn ve-label-lg"
              >
                <IconDescriptionFile size={18} />
                <span>{loadingSample ? 'Loading sample…' : 'Use sample document'}</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Selected Valid File Preview Chip */}
        {showSelectedChip && selectedFile ? (
          <div id="file-chip" className="ve-upload-file-chip">
            <div className="ve-upload-file-info">
              <span className="ve-upload-ext-badge ve-mono-sm" aria-hidden="true">
                {getExtensionBadge(selectedFile.name)}
              </span>
              <div className="ve-upload-file-meta-col">
                <span id="chip-filename" className="ve-upload-filename ve-label-lg">
                  {selectedFile.name}
                </span>
                <span id="chip-meta" className="ve-upload-filemeta ve-mono-sm">
                  {formatUploadBytes(selectedFile.size)} · Validated format
                  {isSampleFile ? ' · Sample lease' : ''}
                </span>
              </div>
            </div>

            <div className="ve-upload-chip-actions">
              <button
                id="replace-file-btn"
                type="button"
                onClick={onBrowseClick}
                className="ve-dash-secondary-btn ve-label-lg"
              >
                <IconSwapArrows size={16} />
                <span>Replace</span>
              </button>
              <button
                id="remove-file-btn"
                type="button"
                onClick={onRemoveFile}
                aria-label="Remove selected file"
                className="ve-upload-remove-btn ve-label-lg"
              >
                <IconTrashDelete size={16} />
                <span>Remove</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Invalid Validation Error Alert */}
        {stage === 'invalid' && error ? (
          <div id="upload-invalid" role="alert" className="ve-upload-status-card is-error">
            <div className="ve-upload-status-title-err ve-label-lg">
              <span aria-hidden="true" className="ve-mono-sm">
                ▲
              </span>
              <span>File cannot be uploaded</span>
            </div>
            <p className="ve-body-lg">{error}</p>
            <div className="ve-upload-status-actions">
              <button
                type="button"
                onClick={onReset}
                className="ve-dash-secondary-btn ve-label-lg"
              >
                Choose another file
              </button>
            </div>
          </div>
        ) : null}

        {/* Honest Upload Transfer Progress */}
        {stage === 'uploading' && selectedFile ? (
          <div
            id="upload-progress"
            role="status"
            aria-live="polite"
            className="ve-upload-progress-card"
          >
            <div className="ve-upload-progress-top ve-mono-sm">
              <span>
                {transferMode === 'initiating'
                  ? `Preparing secure transfer for ${selectedFile.name}…`
                  : transferMode === 'fallback'
                    ? `Uploading ${selectedFile.name} via backend fallback…`
                    : `Uploading ${selectedFile.name}…`}
              </span>
              {transferMode === 'gcs' || transferMode === 'direct' ? (
                <span className="ve-upload-pct">
                  {clampedProgress}% ({formatUploadBytes(loadedBytes)} /{' '}
                  {formatUploadBytes(totalBytes || selectedFile.size)})
                </span>
              ) : (
                <span className="ve-upload-pct">{formatUploadBytes(selectedFile.size)}</span>
              )}
            </div>

            <div
              className="ve-upload-bar-track"
              role="progressbar"
              aria-label="Document upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={
                transferMode === 'gcs' || transferMode === 'direct' ? clampedProgress : undefined
              }
            >
              <div
                className={`ve-upload-bar-fill${isIndeterminateUpload ? ' is-indeterminate' : ''}`}
                style={
                  isIndeterminateUpload
                    ? undefined
                    : { transform: `scaleX(${clampedProgress / 100})` }
                }
              />
            </div>

            <span className="ve-upload-progress-note ve-mono-sm">
              Step 2 of 3 ·{' '}
              {transferMode === 'fallback'
                ? 'Sending directly to verification service because storage PUT is unavailable'
                : 'Transferring file for format and text extraction'}
            </span>
          </div>
        ) : null}

        {/* Validating & Extracting Text (Indeterminate CSS Scan) */}
        {stage === 'extracting' ? (
          <div
            id="upload-extracting"
            role="status"
            aria-live="polite"
            className="ve-upload-extract-card"
          >
            <div className="ve-upload-scan-doc" aria-hidden="true">
              <span className="ve-upload-mini-line" />
              <span className="ve-upload-mini-line is-short" />
              <span className="ve-upload-mini-line" />
              <span className="ve-upload-mini-line is-short" />
              <span className="ve-upload-scan-beam" />
            </div>

            <div className="ve-upload-extract-copy">
              <div className="ve-upload-extract-title ve-label-lg">
                <IconSpinner size={18} className="ve-auth-spinner" />
                <span>Validating &amp; extracting text…</span>
              </div>
              <p className="ve-body-lg">
                Verifying file signature, reading document structure, and indexing pages.
              </p>
              <span className="ve-upload-extract-note ve-mono-sm">
                Text extraction is separate from AI clause comprehension.
              </span>
            </div>
          </div>
        ) : null}

        {/* Analysis Processing State (Distinct from Text Extraction) */}
        {stage === 'analyzing' ? (
          <div
            id="upload-analyzing"
            role="status"
            aria-live="polite"
            className="ve-upload-extract-card"
          >
            <div className="ve-upload-scan-doc" aria-hidden="true">
              <span className="ve-upload-mini-line" />
              <span className="ve-upload-mini-line is-short" />
              <span className="ve-upload-mini-line" />
              <span className="ve-upload-mini-line is-short" />
              <span className="ve-upload-scan-beam" />
            </div>

            <div className="ve-upload-extract-copy">
              <div className="ve-upload-extract-title ve-label-lg">
                <IconSpinner size={18} className="ve-auth-spinner" />
                <span>Running clause comprehension…</span>
              </div>
              <p className="ve-body-lg">
                Generating plain-language summaries and source-grounded explanations.
              </p>
              <span className="ve-upload-extract-note ve-mono-sm">
                If Vertex AI is unavailable, rule-based fallback output is clearly labeled on the report.
              </span>
            </div>
          </div>
        ) : null}

        {/* Complete Text Extraction + Open Report View */}
        {stage === 'complete' ? (
          <div
            id="upload-complete"
            role="status"
            aria-live="polite"
            className="ve-upload-status-card is-complete"
          >
            <div className="ve-upload-status-top">
              <div className="ve-upload-status-title-ok ve-label-lg">
                <span aria-hidden="true" className="ve-mono-sm">
                  ○
                </span>
                <span>Text extracted — ready for analysis</span>
              </div>
              <span className="ve-upload-complete-badge ve-mono-sm">
                Extraction complete · AI pending
              </span>
            </div>

            <p className="ve-body-lg">
              {selectedFile ? `${selectedFile.name} passed ` : 'Your document passed '}
              validation and text extraction
              {typeof resultDoc?.pageCount === 'number' && resultDoc.pageCount > 0
                ? ` (${resultDoc.pageCount} ${resultDoc.pageCount === 1 ? 'page' : 'pages'}${typeof resultDoc.wordCount === 'number' ? `, ${resultDoc.wordCount.toLocaleString('en-US')} words` : ''})`
                : ''}
              . Open the report view to run AI clause comprehension (or labeled rule-based fallback analysis).
            </p>

            <div className="ve-upload-status-actions">
              {resultDocId ? (
                <Link
                  href={`/documents/${resultDocId}`}
                  className="ve-dash-primary-btn ve-label-lg"
                >
                  <span>View Analysis</span>
                  <IconArrowForward size={18} />
                </Link>
              ) : null}
              <button
                type="button"
                onClick={onReset}
                className="ve-dash-secondary-btn ve-label-lg"
              >
                Upload Another Document
              </button>
            </div>
          </div>
        ) : null}

        {/* Upload / Processing Failure with Retry */}
        {stage === 'failed' && error ? (
          <div id="upload-failed" role="alert" className="ve-upload-status-card is-error">
            <div className="ve-upload-status-title-err ve-label-lg">
              <span aria-hidden="true" className="ve-mono-sm">
                ▲
              </span>
              <span>Processing error — upload did not complete</span>
            </div>
            <p className="ve-body-lg">{error}</p>
            <div className="ve-upload-status-actions">
              {selectedFile ? (
                <button
                  id="retry-upload-btn"
                  type="button"
                  onClick={onRetryUpload}
                  className="ve-dash-primary-btn ve-label-lg"
                >
                  <IconRefresh size={16} />
                  <span>Retry Upload</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onReset}
                className="ve-dash-secondary-btn ve-label-lg"
              >
                Choose another file
              </button>
            </div>
          </div>
        ) : null}

        {/* Primary Action Trigger */}
        {stage !== 'complete' && stage !== 'failed' ? (
          <button
            id="upload-btn"
            type="button"
            disabled={!canSubmit}
            onClick={onStartUpload}
            className="ve-upload-submit-btn ve-label-lg"
          >
            {isBusy ? <IconSpinner size={18} className="ve-auth-spinner" /> : null}
            <span>
              {stage === 'uploading'
                ? 'Uploading document…'
                : stage === 'extracting'
                  ? 'Extracting text…'
                  : stage === 'analyzing'
                    ? 'Running analysis…'
                    : 'Upload & Extract Text'}
            </span>
          </button>
        ) : null}

        {/* Privacy & Educational Use Disclosure */}
        <div className="ve-upload-privacy">
          <IconLockShield size={16} className="ve-upload-privacy-icon" />
          <p className="ve-mono-sm">
            Handled per our{' '}
            <Link href="/privacy" className="ve-upload-privacy-link">
              Privacy Policy
            </Link>
            . Uploaded files are processed temporarily in memory and not retained; encrypted
            extracted text is stored solely for your account. Educational comprehension tool only —
            not an attorney or legal advice.
          </p>
        </div>
      </section>
    </div>
  );
}
