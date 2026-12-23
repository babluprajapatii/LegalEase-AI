import express, { Router, Response } from 'express';
import { body } from 'express-validator';
import { validate } from '../middleware/validation';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { aiRateLimitMiddleware, uploadRateLimitMiddleware } from '../middleware/rateLimit';
import { documentService } from '../services/documentService';
import type { ExtendedDocumentMetadata } from '../services/firestoreService';
import { formatSafeError, logger } from '../utils/logging';

function sanitizeDocumentResponse<T extends Partial<ExtendedDocumentMetadata>>(
  doc: T,
): Omit<T, 'extractedText'> {
  const clone = { ...doc };
  delete clone.extractedText;
  return clone;
}

const router = Router();
const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_QUESTION_LENGTH = 2000;
const MAX_CLAUSE_NAME_LENGTH = 200;
const MAX_CLAUSE_TEXT_LENGTH = 10_000;
const DOCUMENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function parseDocumentIdParam(rawId: string | string[] | undefined): string | null {
  const value = Array.isArray(rawId) ? rawId[0] : rawId;
  if (typeof value !== 'string' || !DOCUMENT_ID_PATTERN.test(value)) {
    return null;
  }
  return value;
}

function isValidDocumentId(value: unknown): value is string {
  return typeof value === 'string' && DOCUMENT_ID_PATTERN.test(value);
}

function sendDocumentRouteError(
  res: Response,
  error: unknown,
  logLabel: string,
  fallbackErrorMessage: string,
  context: Record<string, unknown> = {},
): void {
  const safeErr = formatSafeError(error);
  const message = safeErr.message;

  if (message.includes('not found')) {
    res.status(404).json({ success: false, error: 'Document not found' });
    return;
  }
  if (message.includes('Access denied')) {
    res.status(403).json({ success: false, error: 'Access denied' });
    return;
  }
  if (
    message.includes('Cannot compare a document with itself') ||
    message.includes('Validation failed') ||
    message.includes('already been processed')
  ) {
    res.status(400).json({ success: false, error: message });
    return;
  }
  if (message.includes('quota_exceeded')) {
    res.status(429).json({
      success: false,
      error: 'quota_exceeded',
      message: message.replace(/^quota_exceeded:\s*/i, ''),
    });
    return;
  }
  if (message.includes('extraction_limit_exceeded') || message.includes('DOCX_LIMIT_EXCEEDED')) {
    res.status(422).json({
      success: false,
      error: 'extraction_limit_exceeded',
      message: message.replace(/^(extraction_limit_exceeded|DOCX_LIMIT_EXCEEDED):\s*/i, ''),
    });
    return;
  }
  if (message.includes('server_busy')) {
    res.status(503).json({
      success: false,
      error: 'server_busy',
      message: 'Document extraction queue is busy. Please retry in a few seconds.',
    });
    return;
  }
  if (message.includes('encryption_config_error')) {
    logger.error(logLabel, { ...context, error: safeErr });
    res.status(503).json({
      success: false,
      error: 'service_configuration_error',
      message: 'Document persistence service is not properly configured.',
    });
    return;
  }
  if (message.includes('partial_delete_incomplete')) {
    logger.warn(logLabel, { ...context, error: safeErr });
    res.status(503).json({
      success: false,
      error: 'partial_delete_incomplete',
      message:
        'Partial deletion incomplete: additional linked records remain. Please retry deletion.',
    });
    return;
  }
  if (message.includes('database_unavailable')) {
    logger.error(logLabel, { ...context, error: safeErr });
    res.status(503).json({
      success: false,
      error: 'database_unavailable',
      message: 'Database service is temporarily unavailable. Please try again.',
    });
    return;
  }
  if (message.includes('storage_unavailable')) {
    logger.error(logLabel, { ...context, error: safeErr });
    res.status(503).json({
      success: false,
      error: 'storage_unavailable',
      message: 'Could not reach Cloud Storage. Please retry in a moment.',
    });
    return;
  }

  logger.error(logLabel, { ...context, error: safeErr });
  res.status(500).json({
    success: false,
    error: fallbackErrorMessage,
  });
}

/**
 * POST /api/upload (or /api/documents/upload)
 * Initiates document upload: validates metadata, creates record, returns signed GCS upload URL.
 */
router.post(
  '/upload',
  authenticateToken,
  uploadRateLimitMiddleware,
  body('filename').notEmpty().withMessage('Filename is required'),
  body('contentType').notEmpty().withMessage('contentType is required'),
  body('size').isNumeric().withMessage('size must be numeric'),
  validate,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const { filename, contentType, size } = req.body;
      const numericSize = typeof size === 'number' ? size : Number(size);
      const parsedSize = Number.isSafeInteger(numericSize) ? numericSize : NaN;

      const validationResult = await documentService.validateDocumentUpload({
        filename,
        contentType,
        size: parsedSize,
      });

      if (!validationResult.isValid) {
        res.status(400).json({
          success: false,
          error: 'Document validation failed',
          details: validationResult.errors,
        });
        return;
      }

      const uploadResult = await documentService.initiateUpload(req.user.uid, {
        filename,
        contentType,
        size: parsedSize,
      });

      res.status(202).json({
        success: true,
        data: uploadResult,
        message: 'Document upload initiated successfully',
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Document upload initiation failed',
        'Internal server error',
        { userId: req.user?.uid },
      );
    }
  },
);

/**
 * POST /api/documents/:id/upload-binary
 * Primary Spark-tier direct binary upload (zero Base64 inflation, supports full 10 MB).
 * Processes uploaded file transiently in memory and persists AES-256-GCM encrypted text chunks.
 */
router.post(
  '/:id/upload-binary',
  authenticateToken,
  uploadRateLimitMiddleware,
  express.raw({
    type: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/docx',
      'text/plain',
      'application/octet-stream',
    ],
    limit: '10mb',
  }),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Binary file body is required (must be between 1 byte and 10 MB)',
        });
        return;
      }

      if (req.body.length > MAX_UPLOAD_SIZE_BYTES) {
        res.status(413).json({
          success: false,
          error: 'File size exceeds maximum allowed limit of 10 MB',
        });
        return;
      }

      const updatedMetadata = await documentService.confirmAndProcessUpload(
        documentId,
        req.user.uid,
        req.body,
      );

      if (updatedMetadata.processingStatus === 'failed') {
        res.status(422).json({
          success: false,
          error: 'Document processing failed',
          details: updatedMetadata.errorMessage,
          data: sanitizeDocumentResponse(updatedMetadata),
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: sanitizeDocumentResponse(updatedMetadata),
        message: 'Document extraction and processing complete',
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Direct binary upload processing failed',
        'Internal server error',
        { documentId: req.params.id },
      );
    }
  },
);

/**
 * POST /api/documents/:id/confirm
 * Confirms direct upload and triggers extraction & processing pipeline (Base64 fallback compatible).
 */
router.post(
  '/:id/confirm',
  authenticateToken,
  uploadRateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }

      let providedBuffer: Buffer | undefined;
      const { fileData } = req.body || {};
      if (fileData !== undefined) {
        if (typeof fileData !== 'string') {
          res.status(400).json({ success: false, error: 'fileData must be a base64 string' });
          return;
        }
        const normalizedBase64 = fileData.replace(/\s+/g, '');
        if (
          normalizedBase64.length === 0 ||
          normalizedBase64.length % 4 !== 0 ||
          !BASE64_PATTERN.test(normalizedBase64)
        ) {
          res.status(400).json({ success: false, error: 'Invalid base64 fileData payload' });
          return;
        }
        providedBuffer = Buffer.from(normalizedBase64, 'base64');
        if (providedBuffer.length === 0 || providedBuffer.length > MAX_UPLOAD_SIZE_BYTES) {
          res.status(400).json({
            success: false,
            error: 'Uploaded file buffer must be between 1 byte and 10 MB',
          });
          return;
        }
      }

      const updatedMetadata = await documentService.confirmAndProcessUpload(
        documentId,
        req.user.uid,
        providedBuffer,
      );

      if (updatedMetadata.processingStatus === 'failed') {
        res.status(422).json({
          success: false,
          error: 'Document processing failed',
          details: updatedMetadata.errorMessage,
          data: sanitizeDocumentResponse(updatedMetadata),
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: sanitizeDocumentResponse(updatedMetadata),
        message: 'Document extraction and processing complete',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('storage_unavailable')) {
        logger.error('Confirm and process upload storage failure', {
          documentId: req.params.id,
          error: formatSafeError(error),
        });
        res.status(503).json({
          success: false,
          error: 'storage_unavailable',
          message: 'Could not retrieve document from storage. Please retry the upload.',
        });
        return;
      }
      sendDocumentRouteError(
        res,
        error,
        'Confirm and process upload failed',
        'Internal server error',
        { documentId: req.params.id },
      );
    }
  },
);

/**
 * GET /api/documents
 * Returns list of documents owned by the authenticated user.
 */
router.get(
  '/',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documents = await documentService.getUserDocuments(req.user.uid);

      res.status(200).json({
        success: true,
        data: documents.map((d) => sanitizeDocumentResponse(d)),
      });
    } catch (error: unknown) {
      sendDocumentRouteError(res, error, 'Document listing failed', 'Internal server error', {
        userId: req.user?.uid,
      });
    }
  },
);

/**
 * POST /api/documents/compare
 * Compares 2 user documents with dual-document ownership authorization.
 */
router.post(
  '/compare',
  authenticateToken,
  aiRateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const { documentId1, documentId2 } = req.body || {};
      if (!isValidDocumentId(documentId1) || !isValidDocumentId(documentId2)) {
        res.status(400).json({
          success: false,
          error: 'Valid documentId1 and documentId2 values are required in request body',
        });
        return;
      }

      const comparisonRecord = await documentService.compareDocuments(
        documentId1,
        documentId2,
        req.user.uid,
      );

      res.status(200).json({
        success: true,
        data: comparisonRecord,
        message: 'Document comparison completed successfully',
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Document comparison failed',
        'Document comparison failed',
        { userId: req.user?.uid },
      );
    }
  },
);

/**
 * GET /api/documents/comparisons
 * Lists user comparison history.
 */
router.get(
  '/comparisons',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const comparisons = await documentService.getUserComparisons(req.user.uid);
      res.status(200).json({
        success: true,
        data: comparisons,
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Failed to list comparisons',
        'Failed to list comparisons',
        { userId: req.user?.uid },
      );
    }
  },
);

/**
 * GET /api/documents/:id
 * Retrieves document details with server-side ownership authorization.
 */
router.get(
  '/:id',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }
      const document = await documentService.getDocumentById(documentId, req.user.uid);

      res.status(200).json({
        success: true,
        data: sanitizeDocumentResponse(document),
      });
    } catch (error: unknown) {
      sendDocumentRouteError(res, error, 'Document retrieval failed', 'Internal server error', {
        documentId: req.params.id,
      });
    }
  },
);

/**
 * DELETE /api/documents/:id
 * Deletes document file and metadata with server-side ownership authorization.
 */
router.delete(
  '/:id',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }
      await documentService.deleteDocument(documentId, req.user.uid);

      res.status(200).json({
        success: true,
        data: { id: documentId },
        message: 'Document deleted successfully',
      });
    } catch (error: unknown) {
      sendDocumentRouteError(res, error, 'Document deletion failed', 'Internal server error', {
        documentId: req.params.id,
      });
    }
  },
);

/**
 * POST /api/documents/:id/analyze
 * Triggers GenAI document analysis and persists output.
 */
router.post(
  '/:id/analyze',
  authenticateToken,
  aiRateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }

      const analysisRecord = await documentService.analyzeDocument(documentId, req.user.uid);

      res.status(200).json({
        success: true,
        data: analysisRecord,
        message: 'Document analysis completed successfully',
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Document analysis request failed',
        'Failed to complete document analysis',
        { documentId: req.params.id },
      );
    }
  },
);

/**
 * GET /api/documents/:id/analysis
 * Fetches existing AI analysis result for document.
 */
router.get(
  '/:id/analysis',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }

      const analysisRecord = await documentService.getDocumentAnalysis(documentId, req.user.uid);
      if (!analysisRecord) {
        res
          .status(404)
          .json({ success: false, error: 'Analysis record not found for this document' });
        return;
      }

      res.status(200).json({
        success: true,
        data: analysisRecord,
      });
    } catch (error: unknown) {
      sendDocumentRouteError(res, error, 'Get document analysis failed', 'Internal server error', {
        documentId: req.params.id,
      });
    }
  },
);

/**
 * POST /api/documents/:id/qa
 * Grounded Q&A for a user document.
 */
router.post(
  '/:id/qa',
  authenticateToken,
  aiRateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }
      const { question } = req.body || {};

      if (!question || typeof question !== 'string' || question.trim().length === 0) {
        res.status(400).json({ success: false, error: 'question string is required' });
        return;
      }
      if (question.trim().length > MAX_QUESTION_LENGTH) {
        res.status(400).json({
          success: false,
          error: `question must not exceed ${MAX_QUESTION_LENGTH} characters`,
        });
        return;
      }

      const qaRecord = await documentService.askDocumentQuestion(
        documentId,
        req.user.uid,
        question,
      );

      res.status(200).json({
        success: true,
        data: qaRecord,
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Document Q&A failed',
        'Document Q&A failed',
        { documentId: req.params.id },
      );
    }
  },
);

/**
 * GET /api/documents/:id/qa
 * Fetches Q&A history for a document.
 */
router.get(
  '/:id/qa',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }

      const qaHistory = await documentService.getQASessions(documentId, req.user.uid);

      res.status(200).json({
        success: true,
        data: qaHistory,
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Failed to fetch Q&A history',
        'Failed to fetch Q&A history',
        { documentId: req.params.id },
      );
    }
  },
);

/**
 * POST /api/documents/:id/explain-clause
 * Generates plain-language explanation for a selected clause.
 */
router.post(
  '/:id/explain-clause',
  authenticateToken,
  aiRateLimitMiddleware,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const documentId = parseDocumentIdParam(req.params.id);
      if (!documentId) {
        res.status(400).json({ success: false, error: 'Invalid document ID' });
        return;
      }
      const { clauseName, originalText } = req.body || {};

      if (!clauseName || typeof clauseName !== 'string' || clauseName.trim().length === 0) {
        res.status(400).json({ success: false, error: 'clauseName is required' });
        return;
      }
      if (clauseName.trim().length > MAX_CLAUSE_NAME_LENGTH) {
        res.status(400).json({
          success: false,
          error: `clauseName must not exceed ${MAX_CLAUSE_NAME_LENGTH} characters`,
        });
        return;
      }
      if (originalText !== undefined) {
        if (typeof originalText !== 'string') {
          res.status(400).json({ success: false, error: 'originalText must be a string' });
          return;
        }
        if (originalText.length > MAX_CLAUSE_TEXT_LENGTH) {
          res.status(400).json({
            success: false,
            error: `originalText must not exceed ${MAX_CLAUSE_TEXT_LENGTH} characters`,
          });
          return;
        }
      }

      const explanation = await documentService.explainClause(
        documentId,
        req.user.uid,
        clauseName,
        originalText,
      );

      res.status(200).json({
        success: true,
        data: explanation,
      });
    } catch (error: unknown) {
      sendDocumentRouteError(
        res,
        error,
        'Failed to explain clause',
        'Failed to explain clause',
        { documentId: req.params.id },
      );
    }
  },
);

export default router;
