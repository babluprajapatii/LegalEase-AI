import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import documentHandlers from '../handlers/documents';
import userHandlers from '../handlers/users';
import { documentService } from '../services/documentService';

const router = Router();

// Document Ingestion & Storage Endpoints (Phase 2)
router.use('/documents', documentHandlers);

// Alias for POST /api/upload → same as /api/documents/upload
router.use('/upload', documentHandlers);

// User Profile Upsert Endpoint (POST /api/users/me)
router.use('/users', userHandlers);

// Phase 3 Endpoint (GenAI Legal Analysis)
router.post(
  '/analyze',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const { documentId } = req.body || {};
      if (!documentId) {
        res.status(400).json({ success: false, error: 'documentId is required in request body' });
        return;
      }

      const result = await documentService.analyzeDocument(documentId, req.user.uid);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Document analysis completed successfully',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('not found')) {
        res.status(404).json({ success: false, error: message });
        return;
      }
      if (message.includes('Access denied')) {
        res.status(403).json({ success: false, error: message });
        return;
      }
      if (message.includes('database_unavailable') || message.includes('storage_unavailable')) {
        res.status(503).json({
          success: false,
          error: 'Service temporarily unavailable. Please try again.',
        });
        return;
      }
      res.status(500).json({ success: false, error: message || 'Document analysis failed' });
    }
  },
);

// Phase 4 Alias Endpoint (POST /api/compare → same as /api/documents/compare)
router.post(
  '/compare',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: 'Authentication required' });
        return;
      }

      const { documentId1, documentId2 } = req.body || {};
      if (!documentId1 || !documentId2) {
        res
          .status(400)
          .json({ success: false, error: 'Both documentId1 and documentId2 are required' });
        return;
      }

      const result = await documentService.compareDocuments(documentId1, documentId2, req.user.uid);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Document comparison completed successfully',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('not found')) {
        res.status(404).json({ success: false, error: message });
        return;
      }
      if (message.includes('Access denied')) {
        res.status(403).json({ success: false, error: message });
        return;
      }
      if (message.includes('Cannot compare a document with itself')) {
        res.status(400).json({ success: false, error: message });
        return;
      }
      if (message.includes('database_unavailable') || message.includes('storage_unavailable')) {
        res.status(503).json({
          success: false,
          error: 'Service temporarily unavailable. Please try again.',
        });
        return;
      }
      res.status(500).json({ success: false, error: message || 'Document comparison failed' });
    }
  },
);

export default router;
