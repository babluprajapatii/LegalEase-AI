const pdfParse = require('pdf-parse');
import mammoth from 'mammoth';
import { logger } from '../utils/logging';

export interface ExtractedDocument {
  text: string;
  pageCount: number;
  wordCount: number;
  chunks: DocumentChunk[];
}

export interface DocumentChunk {
  chunkIndex: number;
  text: string;
  wordCount: number;
}

const MAX_DOCX_ZIP_ENTRIES = 500;
const MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MiB guard vs zip bombs
const MAX_DOCX_COMPRESSION_RATIO = 100;

/**
 * Walks ZIP End of Central Directory + Central Directory records purely in Node.js
 * to reject decompression bombs before passing untrusted DOCX buffers to mammoth.
 */
export function inspectDocxZipSafety(buffer: Buffer): void {
  if (buffer.length < 22) {
    throw new Error('DOCX_CORRUPT: Corrupted zip: buffer too small to contain EOCD');
  }

  const maxSearchStart = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= maxSearchStart; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("DOCX_CORRUPT: Corrupted zip: can't find end of central directory");
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (entryCount > MAX_DOCX_ZIP_ENTRIES) {
    throw new Error(
      `DOCX_LIMIT_EXCEEDED: Archive contains ${entryCount} entries (max ${MAX_DOCX_ZIP_ENTRIES})`,
    );
  }
  if (centralDirOffset + centralDirSize > buffer.length) {
    throw new Error('DOCX_CORRUPT: Invalid zip central directory bounds');
  }

  let cursor = centralDirOffset;
  let totalUncompressed = 0;
  let totalCompressed = 0;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('DOCX_CORRUPT: Invalid zip central directory header');
    }
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);

    totalUncompressed += uncompressedSize;
    totalCompressed += compressedSize;

    if (totalUncompressed > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new Error(
        `DOCX_LIMIT_EXCEEDED: Expanded DOCX content exceeds ${MAX_DOCX_UNCOMPRESSED_BYTES} bytes limit`,
      );
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (
    totalCompressed > 0 &&
    totalUncompressed > 1024 * 1024 &&
    totalUncompressed / totalCompressed > MAX_DOCX_COMPRESSION_RATIO
  ) {
    throw new Error(
      'DOCX_LIMIT_EXCEEDED: Suspicious compression ratio detected; possible decompression bomb',
    );
  }
}

export class ExtractionService {
  /**
   * Inspects magic bytes to verify file integrity matches claimed content type.
   */
  validateFileSignature(buffer: Buffer, contentType: string): boolean {
    if (!buffer || buffer.length === 0) return false;

    if (contentType === 'application/pdf') {
      // PDF header: %PDF- (0x25 0x50 0x44 0x46 0x2D)
      const isPdf =
        buffer.length >= 5 &&
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46 &&
        buffer[4] === 0x2d;
      return isPdf;
    }

    if (
      contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      contentType === 'application/docx'
    ) {
      // DOCX (ZIP archive) header: PK\x03\x04 (0x50 0x4B 0x03 0x04)
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        buffer[2] === 0x03 &&
        buffer[3] === 0x04;
      return isZip;
    }

    if (contentType === 'text/plain') {
      // Text file check: no binary null bytes in first 512 bytes
      const sample = buffer.subarray(0, Math.min(buffer.length, 512));
      for (let i = 0; i < sample.length; i++) {
        if (sample[i] === 0) return false;
      }
      return true;
    }

    return false;
  }

  /**
   * Dedicated PDF extraction function accepting raw binary Buffer.
   */
  async extractPdfText(buffer: Buffer): Promise<{ text: string; pageCount: number }> {
    if (!buffer || buffer.length === 0) {
      throw new Error('PDF_EMPTY_BUFFER: PDF document buffer is empty (0 bytes).');
    }

    if (!this.validateFileSignature(buffer, 'application/pdf')) {
      throw new Error('PDF_PARSE_FAILED: Invalid PDF signature. Header magic bytes %PDF- missing.');
    }

    let rawText = '';
    let pageCount = 1;

    try {
      if (typeof pdfParse === 'function') {
        const parsed = await pdfParse(buffer);
        rawText = parsed.text || '';
        pageCount = parsed.numpages || 1;
      } else if (pdfParse && typeof pdfParse.PDFParse === 'function') {
        const parser = new pdfParse.PDFParse({ data: buffer });
        const parsed = await parser.getText();
        rawText = parsed.text || '';
        pageCount = parsed.total || (parsed.pages ? parsed.pages.length : 1);
      } else if (pdfParse && pdfParse.default && typeof pdfParse.default === 'function') {
        const parsed = await pdfParse.default(buffer);
        rawText = parsed.text || '';
        pageCount = parsed.numpages || 1;
      } else {
        throw new Error('PDF_PARSE_FAILED: Compatible PDF parser function or class not found.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith('PDF_')) throw err;
      throw new Error(`PDF_PARSE_FAILED: Failed to parse PDF binary structure. ${message}`);
    }

    const normalizedText = this.normalizeText(rawText);
    const contentText = normalizedText.replace(/^-- \d+ of \d+ --$/gm, '').trim();

    if (!contentText || contentText.length === 0) {
      throw new Error(
        'PDF_EMPTY_TEXT: This PDF does not contain extractable text. OCR is required for scanned/image-only PDFs.',
      );
    }

    return {
      text: normalizedText,
      pageCount,
    };
  }

  /**
   * Main entry point for extracting text based on file type.
   */
  async extractText(
    buffer: Buffer,
    contentType: string,
    options: { timeoutMs?: number; maxTotalBytes?: number } = {},
  ): Promise<ExtractedDocument> {
    if (!buffer || buffer.length === 0) {
      throw new Error('Document buffer is empty (0 bytes).');
    }

    const timeoutMs = options.timeoutMs ?? 30_000;
    const maxTotalBytes = options.maxTotalBytes ?? 1024 * 1024;

    const runExtraction = async (): Promise<ExtractedDocument> => {
      let rawText = '';
      let pageCount = 1;

      if (contentType === 'application/pdf') {
        const pdfResult = await this.extractPdfText(buffer);
        rawText = pdfResult.text;
        pageCount = pdfResult.pageCount;
      } else if (
        contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        contentType === 'application/docx'
      ) {
        inspectDocxZipSafety(buffer);
        const result = await mammoth.extractRawText({ buffer });
        rawText = result.value;
        // Estimate 500 words per page for DOCX
        const wordEstimate = rawText.trim().split(/\s+/).filter(Boolean).length;
        pageCount = Math.max(1, Math.ceil(wordEstimate / 500));
      } else if (contentType === 'text/plain') {
        rawText = buffer.toString('utf-8');
        const wordEstimate = rawText.trim().split(/\s+/).filter(Boolean).length;
        pageCount = Math.max(1, Math.ceil(wordEstimate / 500));
      } else {
        throw new Error(`Unsupported content type for text extraction: ${contentType}`);
      }

      const normalizedText = this.normalizeText(rawText);
      const wordCount = this.countWords(normalizedText);

      if (wordCount === 0 || normalizedText.trim().length === 0) {
        throw new Error('Empty or unextractable document content.');
      }

      const utf8Bytes = Buffer.byteLength(normalizedText, 'utf-8');
      if (utf8Bytes > maxTotalBytes) {
        throw new Error(
          `extraction_limit_exceeded: Extracted text is ${utf8Bytes} UTF-8 bytes, exceeding the maximum allowed limit of ${maxTotalBytes} bytes (1 MiB).`,
        );
      }

      const chunks = this.chunkText(normalizedText, 3000);

      logger.info('Text extracted successfully', {
        contentType,
        pageCount,
        wordCount,
        chunksCount: chunks.length,
        utf8Bytes,
      });

      return {
        text: normalizedText,
        pageCount,
        wordCount,
        chunks,
      };
    };

    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        runExtraction(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new Error(
                `extraction_timeout: Document text extraction timed out after ${timeoutMs}ms`,
              ),
            );
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Normalizes extracted text: standardizes line endings, strips null bytes & excess space per line.
   */
  normalizeText(text: string): string {
    if (!text) return '';
    return text
      .replace(/\0/g, '') // remove null characters
      .replace(/\r\n/g, '\n') // standardize Windows CRLF to LF
      .replace(/\r/g, '\n') // standardize Mac CR to LF
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n') // collapse multi-newlines
      .trim();
  }

  /**
   * Counts words in text string.
   */
  countWords(text: string): number {
    if (!text || !text.trim()) return 0;
    return text.trim().split(/\s+/).filter(Boolean).length;
  }

  /**
   * Splits normalized text into chunks of at most maxWords per chunk (default <= 3000 words).
   */
  chunkText(text: string, maxWordsPerChunk = 3000): DocumentChunk[] {
    const words = text.trim().split(/\s+/).filter(Boolean);

    if (words.length <= maxWordsPerChunk) {
      return [
        {
          chunkIndex: 0,
          text,
          wordCount: words.length,
        },
      ];
    }

    const chunks: DocumentChunk[] = [];
    let currentIndex = 0;
    let currentChunkWords: string[] = [];

    for (const word of words) {
      currentChunkWords.push(word);
      if (currentChunkWords.length >= maxWordsPerChunk) {
        const chunkText = currentChunkWords.join(' ');
        chunks.push({
          chunkIndex: currentIndex++,
          text: chunkText,
          wordCount: currentChunkWords.length,
        });
        currentChunkWords = [];
      }
    }

    if (currentChunkWords.length > 0) {
      const chunkText = currentChunkWords.join(' ');
      chunks.push({
        chunkIndex: currentIndex,
        text: chunkText,
        wordCount: currentChunkWords.length,
      });
    }

    return chunks;
  }
}
