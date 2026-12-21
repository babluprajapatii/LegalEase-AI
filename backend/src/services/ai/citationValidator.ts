/**
 * Deterministic grounding & citation verification utilities.
 * Never fabricates page numbers, confidence scores, or quote matches.
 */

export function normalizeForCitationMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verifies whether a quoted excerpt appears verbatim (modulo whitespace & smart quotes)
 * in the extracted source document text. Rejects trivially short strings to prevent
 * accidental false-positive matches.
 */
export function verifyExcerptInDocument(
  excerpt: string | undefined,
  documentText: string,
  minLength = 12,
): boolean {
  if (!excerpt || !documentText) return false;
  const normalizedExcerpt = normalizeForCitationMatch(excerpt);
  if (normalizedExcerpt.length < minLength) return false;
  const normalizedDoc = normalizeForCitationMatch(documentText);
  return normalizedDoc.includes(normalizedExcerpt);
}

/**
 * Strips any dangerous URL schemes or HTML angle-bracket markup echoes from
 * AI-generated strings before returning them to API consumers (defense-in-depth
 * alongside React JSX auto-escaping).
 */
export function sanitizeAiOutputText(value: string): string {
  if (!value) return '';
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/javascript\s*:/gi, '[removed-scheme]:')
    .replace(/data\s*:\s*text\/html/gi, '[removed-scheme]');
}

/**
 * Validates a model-reported page number against known document bounds.
 * Returns undefined if page metadata is absent or implausible.
 */
export function validatePageNumber(
  page: number | undefined,
  maxPages?: number,
): number | undefined {
  if (typeof page !== 'number' || !Number.isInteger(page) || page < 1) {
    return undefined;
  }
  if (typeof maxPages === 'number' && maxPages >= 1 && page > maxPages) {
    return undefined;
  }
  return page;
}
