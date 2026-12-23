export const DEFAULT_MAX_CHUNK_BYTES = 200 * 1024; // 200 KiB UTF-8 plaintext
export const DEFAULT_MAX_TOTAL_TEXT_BYTES = 1024 * 1024; // 1 MiB UTF-8 plaintext

export interface PlaintextChunk {
  chunkIndex: number;
  text: string;
  byteLength: number;
  charCount: number;
  wordCount: number;
}

export interface ChunkedTextResult {
  chunks: PlaintextChunk[];
  totalBytes: number;
  totalChars: number;
}

function countWordsSimple(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Splits extracted document text into UTF-8 byte-bounded chunks on Unicode
 * code-point boundaries (never splitting multi-byte UTF-8 characters or
 * UTF-16 surrogate pairs). Never silently truncates: throws
 * `extraction_limit_exceeded` if total UTF-8 bytes exceed `maxTotalBytes`.
 */
export function splitTextByUtf8Bytes(
  text: string,
  options: { maxChunkBytes?: number; maxTotalBytes?: number } = {},
): ChunkedTextResult {
  const maxChunkBytes = options.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_TEXT_BYTES;

  if (maxChunkBytes < 4 || maxTotalBytes < maxChunkBytes) {
    throw new Error('Invalid chunking byte limits');
  }

  const totalBytes = Buffer.byteLength(text, 'utf-8');
  if (totalBytes > maxTotalBytes) {
    throw new Error(
      `extraction_limit_exceeded: Extracted text is ${totalBytes} UTF-8 bytes, exceeding the maximum allowed limit of ${maxTotalBytes} bytes (1 MiB). Please split the document and upload a smaller section.`,
    );
  }

  if (totalBytes === 0) {
    return { chunks: [], totalBytes: 0, totalChars: 0 };
  }

  const chunks: PlaintextChunk[] = [];
  let parts: string[] = [];
  let currentBytes = 0;
  let currentChars = 0;
  let totalChars = 0;

  for (const codePoint of text) {
    const chBytes = Buffer.byteLength(codePoint, 'utf-8');
    if (currentBytes > 0 && currentBytes + chBytes > maxChunkBytes) {
      const joined = parts.join('');
      chunks.push({
        chunkIndex: chunks.length,
        text: joined,
        byteLength: currentBytes,
        charCount: currentChars,
        wordCount: countWordsSimple(joined),
      });
      parts = [];
      currentBytes = 0;
      currentChars = 0;
    }

    parts.push(codePoint);
    currentBytes += chBytes;
    currentChars += codePoint.length;
    totalChars += codePoint.length;
  }

  if (parts.length > 0) {
    const joined = parts.join('');
    chunks.push({
      chunkIndex: chunks.length,
      text: joined,
      byteLength: currentBytes,
      charCount: currentChars,
      wordCount: countWordsSimple(joined),
    });
  }

  return { chunks, totalBytes, totalChars };
}
