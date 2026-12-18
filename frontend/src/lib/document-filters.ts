export enum ProcessingStatus {
  UPLOADING = 'uploading',
  VALIDATING = 'validating',
  EXTRACTING = 'extracting',
  ANALYSIS = 'analysis',
  COMPLETE = 'complete',
  FAILED = 'failed',
}

export type FilterStatus = 'all' | 'analyzed' | 'processing' | 'uploading' | 'failed';

export const DOCUMENT_FILTER_OPTIONS: ReadonlyArray<{ value: FilterStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'analyzed', label: 'Analyzed' },
  { value: 'processing', label: 'Processing' },
  { value: 'uploading', label: 'Uploading' },
  { value: 'failed', label: 'Failed' },
];

/**
 * Matches backend ProcessingStatus enum values ('uploading', 'validating', 'extracting',
 * 'analysis', 'complete', 'failed') as well as legacy status labels cleanly.
 */
export function matchesDocumentFilter(status: string, filter: FilterStatus): boolean {
  const normalized = (status || '').toLowerCase();
  switch (filter) {
    case 'all':
      return true;
    case 'analyzed':
      return (
        normalized === ProcessingStatus.COMPLETE ||
        normalized === 'completed' ||
        normalized === 'analyzed'
      );
    case 'processing':
      return (
        normalized === ProcessingStatus.VALIDATING ||
        normalized === ProcessingStatus.EXTRACTING ||
        normalized === ProcessingStatus.ANALYSIS ||
        normalized === 'processing'
      );
    case 'uploading':
      return normalized === ProcessingStatus.UPLOADING || normalized === 'uploaded';
    case 'failed':
      return normalized === ProcessingStatus.FAILED;
    default:
      return true;
  }
}
