import { randomUUID as uuidv4 } from 'node:crypto';
import { env } from '../config/env';
import { formatSafeError, logger } from '../utils/logging';
import { resolveEncryptionKeyring } from '../utils/textEncryption';
import {
  DocumentMetadata,
  ProcessingStatus,
  AnalysisDocumentRecord,
  ComparisonRecord,
  ExplainClauseOutput,
  QASessionRecord,
} from '../types';
import { SecurityValidationResult } from '../shared/types/document';
import { StorageService } from './storageService';
import { ExtractionService } from './extractionService';
import { FirestoreService, ExtendedDocumentMetadata } from './firestoreService';
import { AIService, aiService as sharedAiService } from './aiService';

export class DocumentService {
  private storageService: StorageService;
  private extractionService: ExtractionService;
  private firestoreService: FirestoreService;
  private aiService: AIService;

  // rules.md §19: raw binary files are never persisted to Firestore. In default
  // `firestore_text_only` mode, extracted text is persisted encrypted in
  // `documents/{id}/text_chunks/{chunkId}`; this bounded map caches decrypted text.
  private extractedTextStore = new Map<string, string>();
  private static readonly MAX_EXTRACTED_CACHE_ENTRIES = 100;
  private static readonly MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
  private activeExtractions = 0;
  private extractionQueue: Array<() => void> = [];

  private getStorageMode(): 'firestore_text_only' | 'gcs' {
    const mode = process.env.STORAGE_MODE || env.STORAGE_MODE;
    return mode === 'gcs' ? 'gcs' : 'firestore_text_only';
  }

  private getMaxDocumentsPerUser(): number {
    const raw = process.env.MAX_DOCUMENTS_PER_USER;
    if (raw) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return env.MAX_DOCUMENTS_PER_USER;
  }

  private async withExtractionSlot<T>(fn: () => Promise<T>): Promise<T> {
    const maxConcurrent = Math.max(
      1,
      Number.parseInt(process.env.MAX_CONCURRENT_EXTRACTIONS || '', 10) ||
        env.MAX_CONCURRENT_EXTRACTIONS,
    );

    if (this.activeExtractions >= maxConcurrent) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = this.extractionQueue.indexOf(wake);
          if (idx >= 0) this.extractionQueue.splice(idx, 1);
          reject(
            new Error(
              'server_busy: Document extraction queue is full. Please retry in a few seconds.',
            ),
          );
        }, 10_000);
        const wake = () => {
          clearTimeout(timer);
          resolve();
        };
        this.extractionQueue.push(wake);
      });
    }

    this.activeExtractions += 1;
    try {
      return await fn();
    } finally {
      this.activeExtractions = Math.max(0, this.activeExtractions - 1);
      const next = this.extractionQueue.shift();
      if (next) next();
    }
  }

  public clearExtractedCacheForTests(): void {
    this.extractedTextStore.clear();
  }

  public getDailyFirestoreUsage() {
    return this.firestoreService.getDailyUsage();
  }

  private setExtractedText(documentId: string, text: string): void {
    if (this.extractedTextStore.has(documentId)) {
      this.extractedTextStore.delete(documentId);
    } else if (this.extractedTextStore.size >= DocumentService.MAX_EXTRACTED_CACHE_ENTRIES) {
      const oldestKey = this.extractedTextStore.keys().next().value;
      if (oldestKey !== undefined) {
        this.extractedTextStore.delete(oldestKey);
      }
    }
    this.extractedTextStore.set(documentId, text);
  }

  private assertScopedStoragePath(storagePath: string, userId: string, documentId: string): void {
    const expectedPrefix = `users/${userId}/documents/${documentId}/`;
    if (!storagePath.startsWith(expectedPrefix) || storagePath.includes('..')) {
      throw new Error('Access denied: invalid storage path scope');
    }
  }

  constructor(
    storageService = new StorageService(),
    extractionService = new ExtractionService(),
    firestoreService = new FirestoreService(),
    aiService = sharedAiService,
  ) {
    this.storageService = storageService;
    this.extractionService = extractionService;
    this.firestoreService = firestoreService;
    this.aiService = aiService;
  }

  /**
   * Multi-layer validation for file uploads (size limit 10 MB, type & extension, filename sanitization).
   */
  async validateDocumentUpload(file: {
    filename?: string;
    originalname?: string;
    contentType?: string;
    mimetype?: string;
    size?: number;
  }): Promise<SecurityValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!file) {
      errors.push('File metadata is required');
      return { isValid: false, errors, warnings };
    }

    const filename = file.filename || file.originalname;
    const contentType = file.contentType || file.mimetype;
    const size = file.size;

    if (!filename || filename.trim().length === 0) {
      errors.push('Filename is required');
    } else {
      if (filename.length > 255) {
        errors.push('Invalid filename: exceeds maximum length of 255 characters');
      }
      if (/[\x00-\x1F\x7F]/.test(filename)) {
        errors.push('Invalid filename: control characters detected');
      }
      // Path traversal & malicious filename check
      if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
        errors.push('Invalid filename: path traversal characters detected');
      }
    }

    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/docx',
      'text/plain',
    ];
    const normalizedContentType = contentType ? contentType.toLowerCase() : '';

    if (!contentType || contentType.trim().length === 0) {
      errors.push('Content-Type is required');
    } else if (!allowedTypes.includes(normalizedContentType)) {
      errors.push('Invalid Content-Type. Allowed file types: PDF, DOCX, TXT');
    }

    if (filename) {
      const dotIndex = filename.lastIndexOf('.');
      const extension = dotIndex >= 0 ? filename.slice(dotIndex).toLowerCase() : '';
      const allowedExtensions = ['.pdf', '.docx', '.txt'];
      if (!allowedExtensions.includes(extension)) {
        errors.push('Invalid file extension. Allowed extensions: .pdf, .docx, .txt');
      } else if (allowedTypes.includes(normalizedContentType)) {
        const expectedMimeByExt: Record<string, string[]> = {
          '.pdf': ['application/pdf'],
          '.docx': [
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/docx',
          ],
          '.txt': ['text/plain'],
        };
        if (!expectedMimeByExt[extension]?.includes(normalizedContentType)) {
          errors.push('Content-Type does not match file extension');
        }
      }
    }

    if (typeof size !== 'number' || isNaN(size)) {
      errors.push('File size must be a valid number');
    } else if (size <= 0) {
      errors.push('File must not be empty (0 bytes)');
    } else if (size > 10 * 1024 * 1024) {
      errors.push('File size exceeds maximum allowed limit of 10 MB');
    }

    if (errors.length === 0) {
      warnings.push('Document upload validation passed');
    }

    return { isValid: errors.length === 0, errors, warnings };
  }

  /**
   * Sanitizes filenames to prevent path traversal or unwanted special characters.
   */
  sanitizeFilename(filename: string): string {
    return filename.replace(/[^a-zA-Z0-9_.-]/g, '_');
  }

  /**
   * Initiates document upload: validates metadata, enforces per-user document quota,
   * returns direct binary upload info in `firestore_text_only` mode (zero GCS calls)
   * or a v4 signed GCS upload URL when `STORAGE_MODE=gcs`.
   */
  async initiateUpload(
    userId: string,
    input: { filename: string; contentType: string; size: number },
  ): Promise<{
    documentId: string;
    uploadMode: 'direct_binary' | 'gcs_signed_url';
    uploadUrl?: string;
    signedUploadUrl: string;
    storagePath: string;
    processingStatus: ProcessingStatus;
    metadata: ExtendedDocumentMetadata;
  }> {
    const validation = await this.validateDocumentUpload(input);
    if (!validation.isValid) {
      throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
    }

    const storageMode = this.getStorageMode();
    const documentId = `doc_${uuidv4()}`;
    const sanitizedFilename = this.sanitizeFilename(input.filename);

    let signedUploadUrl = '';
    let storagePath = '';
    let uploadMode: 'direct_binary' | 'gcs_signed_url' = 'direct_binary';
    let uploadUrl: string | undefined;

    if (storageMode === 'gcs') {
      uploadMode = 'gcs_signed_url';
      storagePath = `users/${userId}/documents/${documentId}/original`;
      try {
        const urlResult = await this.storageService.generateSignedUploadUrl(
          userId,
          documentId,
          input.contentType,
        );
        signedUploadUrl = urlResult.signedUrl;
        storagePath = urlResult.storagePath;
      } catch (error) {
        logger.warn('Failed to generate GCS signed upload URL', {
          documentId,
          error: formatSafeError(error),
        });
        if ((process.env.NODE_ENV || 'development') === 'production') {
          throw new Error(
            'storage_unavailable: Unable to generate secure Cloud Storage upload URL',
          );
        }
        signedUploadUrl = `http://localhost:3001/api/documents/${documentId}/mock-upload`;
      }
    } else {
      // Fail fast before creating metadata or consuming quota when encryption is unconfigured.
      resolveEncryptionKeyring(process.env);
      uploadUrl = `/api/documents/${documentId}/upload-binary`;
    }

    const metadata: ExtendedDocumentMetadata = {
      id: documentId,
      userId,
      filename: sanitizedFilename,
      contentType: input.contentType,
      size: input.size,
      uploadDate: new Date(),
      processingStatus: ProcessingStatus.UPLOADING,
      storageMode,
      ...(storagePath ? { storagePath } : {}),
      analysisIds: [],
    };

    await this.firestoreService.createDocumentWithQuota(metadata, this.getMaxDocumentsPerUser());

    logger.info('Document upload initiated', {
      documentId,
      userId,
      filename: sanitizedFilename,
      storageMode,
    });

    return {
      documentId,
      uploadMode,
      ...(uploadUrl ? { uploadUrl } : {}),
      signedUploadUrl,
      storagePath,
      processingStatus: metadata.processingStatus,
      metadata,
    };
  }

  /**
   * Confirms upload and runs ephemeral in-memory validation & text extraction.
   * In `firestore_text_only` mode, persists AES-256-GCM encrypted text chunks
   * to Firestore atomically and never retains raw binary files.
   */
  async confirmAndProcessUpload(
    documentId: string,
    userId: string,
    providedBuffer?: Buffer,
  ): Promise<ExtendedDocumentMetadata> {
    const metadata = await this.firestoreService.getDocument(documentId);
    if (!metadata) {
      throw new Error(`Document with ID ${documentId} not found`);
    }

    if (metadata.userId !== userId) {
      throw new Error('Access denied: ownership verification failed');
    }

    if (metadata.processingStatus === ProcessingStatus.COMPLETE) {
      throw new Error('Document has already been processed and cannot be overwritten');
    }

    const storageMode = metadata.storageMode || this.getStorageMode();
    let storagePath = '';
    if (storageMode === 'gcs') {
      storagePath = metadata.storagePath || `users/${userId}/documents/${documentId}/original`;
      this.assertScopedStoragePath(storagePath, userId, documentId);
    }

    // Step 1: Update status to validating
    await this.firestoreService.updateDocument(documentId, {
      processingStatus: ProcessingStatus.VALIDATING,
    });

    // Step 2: Obtain binary buffer transiently in memory (never written to disk or Firestore).
    let buffer: Buffer | undefined;
    if (providedBuffer) {
      if (
        providedBuffer.length === 0 ||
        providedBuffer.length > DocumentService.MAX_UPLOAD_SIZE_BYTES
      ) {
        throw new Error('Validation failed: file buffer must be between 1 byte and 10 MB');
      }
      buffer = providedBuffer;
      if (storageMode === 'gcs') {
        try {
          await this.storageService.uploadFileBuffer(storagePath, buffer, metadata.contentType);
        } catch (uploadErr) {
          logger.warn('Server-side buffer upload to GCS failed (non-fatal, continuing processing)', {
            documentId,
            error: formatSafeError(uploadErr),
          });
        }
      }
    } else if (storageMode === 'gcs') {
      try {
        buffer = await this.storageService.downloadFileBuffer(storagePath);
      } catch (downloadErr) {
        const message = downloadErr instanceof Error ? downloadErr.message : String(downloadErr);
        logger.error(
          'GCS download failed for document processing — re-throwing for caller to handle',
          { documentId, error: message },
        );
        throw new Error(`storage_unavailable: ${message}`);
      }
    } else {
      await this.firestoreService.updateDocument(documentId, {
        processingStatus: ProcessingStatus.UPLOADING,
      });
      throw new Error(
        'Validation failed: direct binary upload buffer is required in firestore_text_only mode',
      );
    }

    try {
      // Step 3: Validate magic byte file signature
      const isSignatureValid = this.extractionService.validateFileSignature(
        buffer,
        metadata.contentType,
      );
      if (!isSignatureValid) {
        const errorMsg =
          'File content inspection failed: magic bytes do not match reported Content-Type';
        logger.warn(errorMsg, { documentId, contentType: metadata.contentType });
        return await this.firestoreService.updateDocument(documentId, {
          processingStatus: ProcessingStatus.FAILED,
          errorMessage: errorMsg,
        });
      }

      // Step 4: Extract text & chunk under bounded concurrency & timeout
      await this.firestoreService.updateDocument(documentId, {
        processingStatus: ProcessingStatus.EXTRACTING,
      });

      const extracted = await this.withExtractionSlot(() =>
        this.extractionService.extractText(buffer as Buffer, metadata.contentType, {
          timeoutMs: env.EXTRACTION_TIMEOUT_MS,
          maxTotalBytes: env.MAX_EXTRACTED_TEXT_BYTES,
        }),
      );
      // Drop binary buffer reference immediately after text extraction.
      buffer = undefined;

      // Step 5: Persist text durably (encrypted chunks in Firestore) or legacy GCS+RAM.
      let updatedMetadata: ExtendedDocumentMetadata;
      if (storageMode === 'firestore_text_only') {
        const persisted = await this.firestoreService.saveEncryptedTextChunks(
          documentId,
          userId,
          extracted.text,
          {
            processingStatus: ProcessingStatus.COMPLETE,
            pageCount: extracted.pageCount,
            wordCount: extracted.wordCount,
            chunksCount: extracted.chunks.length,
          },
        );
        this.setExtractedText(documentId, extracted.text);
        updatedMetadata = (await this.firestoreService.getDocument(documentId)) || {
          ...metadata,
          processingStatus: ProcessingStatus.COMPLETE,
          pageCount: extracted.pageCount,
          wordCount: extracted.wordCount,
          chunksCount: extracted.chunks.length,
          textChunkCount: persisted.chunkCount,
          extractedTextBytes: persisted.totalBytes,
          textEncoding: 'aes-256-gcm',
          keyId: persisted.keyId,
        };
      } else {
        this.setExtractedText(documentId, extracted.text);
        updatedMetadata = await this.firestoreService.updateDocument(documentId, {
          processingStatus: ProcessingStatus.COMPLETE,
          pageCount: extracted.pageCount,
          wordCount: extracted.wordCount,
          chunksCount: extracted.chunks.length,
        });
      }

      // Merge in-memory extracted text for internal callers (HTTP route handlers strip this before sending).
      updatedMetadata.extractedText = extracted.text;

      logger.info('Document extraction & processing completed successfully', {
        documentId,
        storageMode,
        pageCount: extracted.pageCount,
        wordCount: extracted.wordCount,
        chunksCount: extracted.chunks.length,
      });

      return updatedMetadata;
    } catch (error: unknown) {
      const safeErr = formatSafeError(error);
      logger.error('Document content processing failed', { documentId, error: safeErr });

      if (
        safeErr.message.includes('encryption_config_error') ||
        safeErr.message.includes('server_busy') ||
        safeErr.message.includes('database_unavailable')
      ) {
        throw error;
      }

      return await this.firestoreService.updateDocument(documentId, {
        processingStatus: ProcessingStatus.FAILED,
        errorMessage: safeErr.message,
      });
    } finally {
      buffer = undefined;
    }
  }

  /**
   * Legacy compatible method for creating document metadata directly.
   */
  async createDocumentMetadata(
    userId: string,
    filename: string,
    contentType: string,
    size: number,
  ): Promise<DocumentMetadata> {
    const result = await this.initiateUpload(userId, { filename, contentType, size });
    return result.metadata;
  }

  /**
   * Legacy compatible method for updating status.
   */
  async updateDocumentStatus(documentId: string, status: ProcessingStatus): Promise<void> {
    await this.firestoreService.updateDocument(documentId, { processingStatus: status });
  }

  /**
   * Lists all documents belonging to user.
   */
  async getUserDocuments(userId: string): Promise<ExtendedDocumentMetadata[]> {
    return await this.firestoreService.getUserDocuments(userId);
  }

  /**
   * Retrieves single document with ownership verification.
   */
  async getDocumentById(documentId: string, userId: string): Promise<ExtendedDocumentMetadata> {
    const doc = await this.firestoreService.getDocument(documentId);
    if (!doc) {
      throw new Error(`Document with ID ${documentId} not found`);
    }

    if (doc.userId !== userId) {
      throw new Error('Access denied: ownership verification failed');
    }

    // Merge cached decrypted extracted text for internal backend operations.
    // HTTP route handlers explicitly strip `extractedText` before returning JSON.
    const inMemoryText = this.extractedTextStore.get(documentId);
    if (inMemoryText) {
      doc.extractedText = inMemoryText;
    }

    return doc;
  }

  private async recoverExtractedText(
    doc: ExtendedDocumentMetadata,
    userId: string,
  ): Promise<ExtendedDocumentMetadata> {
    if (doc.extractedText || doc.processingStatus === ProcessingStatus.FAILED) {
      return doc;
    }

    const cached = this.extractedTextStore.get(doc.id);
    if (cached) {
      doc.extractedText = cached;
      return doc;
    }

    if (
      doc.textEncoding === 'aes-256-gcm' ||
      (!doc.storagePath && this.getStorageMode() === 'firestore_text_only')
    ) {
      try {
        const decrypted = await this.firestoreService.getDecryptedExtractedText(
          doc.id,
          userId,
          doc.textChunkCount,
        );
        if (decrypted) {
          this.setExtractedText(doc.id, decrypted);
          doc.extractedText = decrypted;
          return doc;
        }
      } catch (recoverErr) {
        logger.warn('Encrypted Firestore text chunk recovery failed', {
          documentId: doc.id,
          error: formatSafeError(recoverErr),
        });
        throw recoverErr;
      }
    }

    if (doc.storagePath && doc.processingStatus === ProcessingStatus.COMPLETE) {
      try {
        this.assertScopedStoragePath(doc.storagePath, userId, doc.id);
        const buffer = await this.storageService.downloadFileBuffer(doc.storagePath);
        const extracted = await this.extractionService.extractText(buffer, doc.contentType);
        this.setExtractedText(doc.id, extracted.text);
        doc.extractedText = extracted.text;
        return doc;
      } catch (recoverErr) {
        logger.warn('GCS lazy extracted text recovery failed', {
          documentId: doc.id,
          error: formatSafeError(recoverErr),
        });
      }
    }

    if (doc.processingStatus !== ProcessingStatus.COMPLETE) {
      try {
        return await this.confirmAndProcessUpload(doc.id, userId);
      } catch (recoverErr) {
        logger.warn('Auto-recovery extraction during processing failed', {
          documentId: doc.id,
          error: formatSafeError(recoverErr),
        });
      }
    }

    return doc;
  }

  /**
   * Deletes document file from GCS (when configured), clears in-memory extracted text,
   * and deletes metadata + encrypted text chunks + derived records from Firestore.
   */
  async deleteDocument(documentId: string, userId: string): Promise<void> {
    const doc = await this.getDocumentById(documentId, userId);

    if (doc.storagePath && (doc.storageMode === 'gcs' || this.getStorageMode() === 'gcs')) {
      try {
        this.assertScopedStoragePath(doc.storagePath, userId, doc.id);
        await this.storageService.deleteStorageFile(doc.storagePath);
      } catch (error) {
        logger.warn('GCS file deletion warning', {
          documentId,
          error: formatSafeError(error),
        });
      }
    }

    this.extractedTextStore.delete(documentId);
    await this.firestoreService.deleteDocument(documentId);
    logger.info('Document deleted completely', { documentId, userId });
  }

  /**
   * Triggers GenAI document analysis and persists analysis results.
   */
  async analyzeDocument(documentId: string, userId: string): Promise<AnalysisDocumentRecord> {
    let doc = await this.getDocumentById(documentId, userId);
    doc = await this.recoverExtractedText(doc, userId);

    if (!doc.extractedText) {
      throw new Error('Document extraction incomplete or failed; cannot perform AI analysis');
    }

    await this.firestoreService.updateDocument(documentId, {
      processingStatus: ProcessingStatus.ANALYSIS,
    });

    try {
      const record = await this.aiService.analyzeDocument(
        documentId,
        userId,
        doc.extractedText || '',
        doc.filename,
        { maxPages: doc.pageCount },
      );

      await this.firestoreService.createAnalysis(record);
      await this.firestoreService.updateDocument(documentId, {
        processingStatus: ProcessingStatus.COMPLETE,
      });

      return record;
    } catch (error: unknown) {
      const safeErr = formatSafeError(error);
      logger.error('Document AI analysis failed', { documentId, error: safeErr });

      await this.firestoreService.updateDocument(documentId, {
        processingStatus: ProcessingStatus.FAILED,
        errorMessage: safeErr.message,
      });

      throw error;
    }
  }

  /**
   * Retrieves existing analysis record for document.
   */
  async getDocumentAnalysis(
    documentId: string,
    userId: string,
  ): Promise<AnalysisDocumentRecord | null> {
    await this.getDocumentById(documentId, userId); // Ownership check
    const analysis = await this.firestoreService.getAnalysisByDocumentId(documentId);
    if (analysis && analysis.userId && analysis.userId !== userId) {
      throw new Error('Access denied: ownership verification failed');
    }
    return analysis;
  }

  /**
   * Phase 4: Grounded Q&A for a user document with ownership verification and persistence.
   */
  async askDocumentQuestion(
    documentId: string,
    userId: string,
    question: string,
  ): Promise<QASessionRecord> {
    let doc = await this.getDocumentById(documentId, userId);

    if (!question || question.trim().length === 0) {
      throw new Error('Question must not be empty');
    }

    doc = await this.recoverExtractedText(doc, userId);
    if (!doc.extractedText || doc.extractedText.trim().length === 0) {
      throw new Error(
        'Document extracted text is unavailable for Q&A; please re-upload or re-process the document.',
      );
    }

    const qaResult = await this.aiService.askQuestion(
      doc.extractedText,
      question,
      doc.filename,
      { maxPages: doc.pageCount },
    );

    const record = {
      id: `qa_${uuidv4()}`,
      documentId,
      userId,
      question: question.trim(),
      answer: qaResult.answer,
      sources: qaResult.sources,
      confidence: qaResult.confidence,
      isNotPresent: qaResult.isNotPresent,
      modelName: qaResult.modelName,
      isFallback: qaResult.isFallback,
      analysisMode: qaResult.analysisMode,
      providerStatus: qaResult.providerStatus,
      timestamp: new Date().toISOString(),
      disclaimer: qaResult.disclaimer,
    };

    await this.firestoreService.saveQASession(record);
    return record;
  }

  /**
   * Phase 4: Retrieve Q&A history for a document with ownership check.
   */
  async getQASessions(documentId: string, userId: string): Promise<QASessionRecord[]> {
    await this.getDocumentById(documentId, userId);
    return await this.firestoreService.getQASessionsByDocumentId(documentId, userId);
  }

  /**
   * Phase 4: Compare two documents with dual-document ownership authorization check.
   */
  async compareDocuments(
    documentId1: string,
    documentId2: string,
    userId: string,
  ): Promise<ComparisonRecord> {
    if (!documentId1 || !documentId2) {
      throw new Error('Both documentId1 and documentId2 are required for comparison');
    }
    if (documentId1 === documentId2) {
      throw new Error('Cannot compare a document with itself');
    }

    // Server-side dual ownership check: MUST authorize BOTH documents independently
    let doc1 = await this.getDocumentById(documentId1, userId);
    let doc2 = await this.getDocumentById(documentId2, userId);

    doc1 = await this.recoverExtractedText(doc1, userId);
    doc2 = await this.recoverExtractedText(doc2, userId);

    if (!doc1.extractedText || !doc2.extractedText) {
      throw new Error(
        'Extracted text is unavailable for one or both documents; please re-upload or re-process them before comparing.',
      );
    }

    const results = await this.aiService.compareDocuments(
      doc1.extractedText,
      doc1.filename,
      doc2.extractedText,
      doc2.filename,
      `${userId}:${documentId1}:${documentId2}:compare`,
    );

    const record = {
      id: `cmp_${uuidv4()}`,
      userId,
      documentId1,
      documentId2,
      documentTitle1: doc1.filename,
      documentTitle2: doc2.filename,
      results,
      timestamp: new Date().toISOString(),
    };

    await this.firestoreService.saveComparison(record);
    return record;
  }

  /**
   * Phase 4: Retrieve user comparison history.
   */
  async getUserComparisons(userId: string): Promise<ComparisonRecord[]> {
    return await this.firestoreService.getComparisonsByUserId(userId);
  }

  /**
   * Phase 4: Plain-language clause explanation helper with ownership check.
   */
  async explainClause(
    documentId: string,
    userId: string,
    clauseName: string,
    originalText?: string,
  ): Promise<ExplainClauseOutput> {
    let doc = await this.getDocumentById(documentId, userId);
    if (!clauseName || clauseName.trim().length === 0) {
      throw new Error('clauseName is required');
    }

    if (!originalText) {
      doc = await this.recoverExtractedText(doc, userId);
    }

    return await this.aiService.explainClause(clauseName, originalText || doc.extractedText);
  }
}

export const documentService = new DocumentService();
