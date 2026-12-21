import { getFirestoreDb } from '../config/firebase';
import { env } from '../config/env';
import { formatSafeError, logger } from '../utils/logging';
import { DocumentMetadata } from '../types';

export interface ExtendedDocumentMetadata extends DocumentMetadata {
  storagePath?: string;
  pageCount?: number;
  wordCount?: number;
  chunksCount?: number;
  extractedText?: string; // Never persisted to Firestore per rules.md §19
  errorMessage?: string;
  updatedAt?: Date;
}

/**
 * Strips ephemeral / raw document text fields and undefined values before persisting
 * document metadata to Firestore (per rules.md §19).
 */
export function sanitizeDocumentForFirestore<T extends Record<string, unknown>>(
  payload: T,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'extractedText' || value === undefined) {
      continue;
    }
    if (value instanceof Date) {
      sanitized[key] = value.toISOString();
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

const MAX_USER_DOCUMENTS_QUERY = 200;
const MAX_ANALYSIS_QUERY = 20;
const MAX_QA_SESSIONS_QUERY = 200;
const MAX_COMPARISONS_QUERY = 100;

export class FirestoreService {
  private inMemoryStore: Map<string, ExtendedDocumentMetadata> = new Map();
  private userStore: Map<string, { uid: string; email?: string; updatedAt: Date }> = new Map();

  private isProductionRuntime(): boolean {
    return (process.env.NODE_ENV || env.NODE_ENV) === 'production';
  }

  /**
   * Helper to check if Firestore instance is accessible and credentials exist.
   */
  public isFirestoreAvailable(): boolean {
    if ((process.env.NODE_ENV || env.NODE_ENV) === 'test') {
      return false;
    }

    if (
      !env.FIREBASE_PRIVATE_KEY &&
      !env.FIREBASE_CLIENT_EMAIL &&
      !process.env.GOOGLE_APPLICATION_CREDENTIALS
    ) {
      return false;
    }

    try {
      const db = getFirestoreDb();
      return Boolean(db);
    } catch {
      return false;
    }
  }

  private getProductionDatabaseOrThrow(operation: string) {
    if (!this.isFirestoreAvailable()) {
      throw new Error(`database_unavailable: Firestore is not configured for ${operation}`);
    }
    return getFirestoreDb();
  }

  /**
   * Upsert user profile record in `users` collection.
   */
  async upsertUser(user: { uid: string; email?: string }): Promise<void> {
    const record = {
      uid: user.uid,
      email: user.email,
      updatedAt: new Date(),
    };

    if (!this.isProductionRuntime()) {
      this.userStore.set(user.uid, record);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('upsertUser');
        const firestoreRecord = sanitizeDocumentForFirestore(record);
        await db.collection('users').doc(user.uid).set(firestoreRecord, { merge: true });
        logger.info('User record upserted in Firestore', { uid: user.uid });
      } catch (error) {
        logger.warn('Firestore user upsert failed', { error: formatSafeError(error) });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist user profile in Firestore');
        }
      }
    }
  }

  /**
   * Creates a new document metadata entry in `documents` collection.
   */
  async createDocument(metadata: ExtendedDocumentMetadata): Promise<ExtendedDocumentMetadata> {
    const record: ExtendedDocumentMetadata = {
      ...metadata,
      uploadDate: metadata.uploadDate || new Date(),
      updatedAt: new Date(),
    };

    if (!this.isProductionRuntime()) {
      this.inMemoryStore.set(record.id, record);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('createDocument');
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...record,
          uploadDate: record.uploadDate.toISOString(),
          updatedAt: (record.updatedAt || new Date()).toISOString(),
        });
        await db.collection('documents').doc(record.id).set(firestoreRecord);
        logger.info('Document metadata saved to Firestore', {
          documentId: record.id,
          userId: record.userId,
        });
      } catch (error) {
        logger.warn('Firestore create document failed', {
          documentId: record.id,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist document metadata');
        }
      }
    }

    return record;
  }

  /**
   * Updates fields of an existing document metadata record.
   */
  async updateDocument(
    id: string,
    updates: Partial<ExtendedDocumentMetadata>,
  ): Promise<ExtendedDocumentMetadata> {
    const existing = await this.getDocument(id);
    if (!existing) {
      throw new Error(`Document metadata with ID ${id} not found.`);
    }

    const updated: ExtendedDocumentMetadata = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };

    if (!this.isProductionRuntime()) {
      this.inMemoryStore.set(id, updated);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('updateDocument');
        const firestoreUpdates = sanitizeDocumentForFirestore({
          ...updates,
          updatedAt: (updated.updatedAt || new Date()).toISOString(),
          ...(updates.uploadDate ? { uploadDate: updates.uploadDate.toISOString() } : {}),
        });
        if (Object.keys(firestoreUpdates).length > 0) {
          await db.collection('documents').doc(id).update(firestoreUpdates);
        }
        logger.info('Document metadata updated in Firestore', {
          documentId: id,
          status: updated.processingStatus,
        });
      } catch (error) {
        logger.warn('Firestore update document failed', {
          documentId: id,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to update document metadata');
        }
      }
    }

    return updated;
  }

  /**
   * Retrieves a document metadata record by ID.
   */
  async getDocument(id: string): Promise<ExtendedDocumentMetadata | null> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getDocument');
        const doc = await db.collection('documents').doc(id).get();
        if (doc.exists) {
          const data = doc.data() as Record<string, any>;
          const record: ExtendedDocumentMetadata = {
            ...data,
            id: data.id || doc.id,
            userId: data.userId,
            filename: data.filename,
            contentType: data.contentType,
            size: data.size,
            processingStatus: data.processingStatus,
            uploadDate: new Date(data.uploadDate),
            updatedAt: data.updatedAt ? new Date(data.updatedAt) : undefined,
          };
          if (!this.isProductionRuntime() && !record.extractedText && this.inMemoryStore.has(id)) {
            record.extractedText = this.inMemoryStore.get(id)?.extractedText;
          }
          return record;
        }
        if (this.isProductionRuntime()) {
          return null;
        }
      } catch (error) {
        logger.warn('Firestore get document failed', {
          documentId: id,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to load document metadata');
        }
      }
    }

    if (this.isProductionRuntime()) {
      return null;
    }

    return this.inMemoryStore.get(id) || null;
  }

  /**
   * Lists all documents belonging to a user (user-scoped query).
   */
  async getUserDocuments(userId: string): Promise<ExtendedDocumentMetadata[]> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getUserDocuments');
        const snapshot = await db
          .collection('documents')
          .where('userId', '==', userId)
          .limit(MAX_USER_DOCUMENTS_QUERY)
          .get();

        const docs: ExtendedDocumentMetadata[] = [];
        snapshot.forEach((docSnapshot: any) => {
          const data = docSnapshot.data();
          docs.push({
            ...data,
            id: data.id || docSnapshot.id,
            userId: data.userId,
            filename: data.filename,
            contentType: data.contentType,
            size: data.size,
            processingStatus: data.processingStatus,
            uploadDate: new Date(data.uploadDate),
            updatedAt: data.updatedAt ? new Date(data.updatedAt) : undefined,
          });
        });
        return docs.sort((a, b) => b.uploadDate.getTime() - a.uploadDate.getTime());
      } catch (error) {
        logger.warn('Firestore query user documents failed', {
          userId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to query user documents');
        }
      }
    }

    if (this.isProductionRuntime()) {
      return [];
    }

    const results: ExtendedDocumentMetadata[] = [];
    for (const doc of this.inMemoryStore.values()) {
      if (doc.userId === userId) {
        results.push(doc);
      }
    }
    return results
      .sort((a, b) => b.uploadDate.getTime() - a.uploadDate.getTime())
      .slice(0, MAX_USER_DOCUMENTS_QUERY);
  }

  /**
   * Deletes a document metadata record and associated derived records.
   */
  async deleteDocument(id: string): Promise<void> {
    if (!this.isProductionRuntime()) {
      this.inMemoryStore.delete(id);
      for (const [key, analysis] of this.analysisStore.entries()) {
        if (analysis?.documentId === id) {
          this.analysisStore.delete(key);
        }
      }
      for (const [key, qa] of this.qaStore.entries()) {
        if (qa?.documentId === id) {
          this.qaStore.delete(key);
        }
      }
      for (const [key, comparison] of this.comparisonStore.entries()) {
        if (comparison?.documentId1 === id || comparison?.documentId2 === id) {
          this.comparisonStore.delete(key);
        }
      }
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('deleteDocument');
        await db.collection('documents').doc(id).delete();

        const [analysesSnap, qaSnap, cmp1Snap, cmp2Snap] = await Promise.all([
          db.collection('analyses').where('documentId', '==', id).get(),
          db.collection('qa_sessions').where('documentId', '==', id).get(),
          db.collection('comparisons').where('documentId1', '==', id).get(),
          db.collection('comparisons').where('documentId2', '==', id).get(),
        ]);

        const seenPaths = new Set<string>();
        const deletes: Promise<unknown>[] = [];
        const queueDelete = (docSnap: FirebaseFirestore.QueryDocumentSnapshot) => {
          if (!seenPaths.has(docSnap.ref.path)) {
            seenPaths.add(docSnap.ref.path);
            deletes.push(docSnap.ref.delete());
          }
        };
        analysesSnap.forEach(queueDelete);
        qaSnap.forEach(queueDelete);
        cmp1Snap.forEach(queueDelete);
        cmp2Snap.forEach(queueDelete);
        if (deletes.length > 0) {
          await Promise.all(deletes);
        }

        logger.info('Document metadata deleted from Firestore', { documentId: id });
      } catch (error) {
        logger.warn('Firestore delete document failed', {
          documentId: id,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to delete document metadata');
        }
      }
    }
  }

  private analysisStore: Map<string, any> = new Map();

  /**
   * Stores an analysis record in `analyses` collection.
   */
  async createAnalysis(record: any): Promise<void> {
    if (!this.isProductionRuntime()) {
      this.analysisStore.set(record.id, record);
      // Also associate with in-memory document record if present
      const doc = this.inMemoryStore.get(record.documentId);
      if (doc) {
        doc.analysisIds = doc.analysisIds || [];
        if (!doc.analysisIds.includes(record.id)) {
          doc.analysisIds.push(record.id);
        }
      }
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('createAnalysis');
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...record,
          timestamp:
            record.timestamp instanceof Date ? record.timestamp.toISOString() : record.timestamp,
        });
        await db.collection('analyses').doc(record.id).set(firestoreRecord);
        logger.info('Analysis record saved to Firestore', {
          analysisId: record.id,
          documentId: record.documentId,
        });
      } catch (error) {
        logger.warn('Firestore create analysis failed', {
          analysisId: record.id,
          documentId: record.documentId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist analysis record');
        }
      }
    }
  }

  /**
   * Retrieves the latest analysis record by document ID.
   */
  async getAnalysisByDocumentId(documentId: string): Promise<any | null> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getAnalysisByDocumentId');
        const snapshot = await db
          .collection('analyses')
          .where('documentId', '==', documentId)
          .limit(MAX_ANALYSIS_QUERY)
          .get();

        if (!snapshot.empty) {
          const matches = snapshot.docs.map((d) => d.data());
          matches.sort(
            (a, b) =>
              new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime(),
          );
          return matches[0];
        }
        if (this.isProductionRuntime()) {
          return null;
        }
      } catch (error) {
        logger.warn('Firestore get analysis by document ID failed', {
          documentId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to fetch analysis record');
        }
      }
    }

    if (this.isProductionRuntime()) {
      return null;
    }

    const inMemoryMatches: any[] = [];
    for (const record of this.analysisStore.values()) {
      if (record.documentId === documentId) {
        inMemoryMatches.push(record);
      }
    }
    inMemoryMatches.sort(
      (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime(),
    );
    return inMemoryMatches[0] || null;
  }

  private qaStore: Map<string, any> = new Map();
  private comparisonStore: Map<string, any> = new Map();

  /**
   * Stores a Q&A session record in `qa_sessions` collection.
   */
  async saveQASession(record: any): Promise<void> {
    if (!this.isProductionRuntime()) {
      this.qaStore.set(record.id, record);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('saveQASession');
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...record,
          timestamp:
            record.timestamp instanceof Date ? record.timestamp.toISOString() : record.timestamp,
        });
        await db.collection('qa_sessions').doc(record.id).set(firestoreRecord);
        logger.info('Q&A session record saved to Firestore', {
          qaId: record.id,
          documentId: record.documentId,
          userId: record.userId,
        });
      } catch (error) {
        logger.warn('Firestore create Q&A session failed', {
          qaId: record.id,
          documentId: record.documentId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist Q&A session');
        }
      }
    }
  }

  /**
   * Retrieves Q&A history records for a specific document and user.
   */
  async getQASessionsByDocumentId(documentId: string, userId: string): Promise<any[]> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getQASessionsByDocumentId');
        const snapshot = await db
          .collection('qa_sessions')
          .where('documentId', '==', documentId)
          .where('userId', '==', userId)
          .limit(MAX_QA_SESSIONS_QUERY)
          .get();

        const results: any[] = [];
        snapshot.forEach((doc) => results.push(doc.data()));
        return results.sort(
          (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime(),
        );
      } catch (error) {
        logger.warn('Firestore query Q&A sessions failed', {
          documentId,
          userId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to query Q&A sessions');
        }
      }
    }

    if (this.isProductionRuntime()) {
      return [];
    }

    const results: any[] = [];
    for (const record of this.qaStore.values()) {
      if (record.documentId === documentId && record.userId === userId) {
        results.push(record);
      }
    }
    return results
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, MAX_QA_SESSIONS_QUERY);
  }

  /**
   * Stores a comparison record in `comparisons` collection.
   */
  async saveComparison(record: any): Promise<void> {
    if (!this.isProductionRuntime()) {
      this.comparisonStore.set(record.id, record);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('saveComparison');
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...record,
          timestamp:
            record.timestamp instanceof Date ? record.timestamp.toISOString() : record.timestamp,
        });
        await db.collection('comparisons').doc(record.id).set(firestoreRecord);
        logger.info('Comparison record saved to Firestore', {
          comparisonId: record.id,
          userId: record.userId,
          documentId1: record.documentId1,
          documentId2: record.documentId2,
        });
      } catch (error) {
        logger.warn('Firestore create comparison failed', {
          comparisonId: record.id,
          userId: record.userId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist comparison record');
        }
      }
    }
  }

  /**
   * Lists comparison history records for a user.
   */
  async getComparisonsByUserId(userId: string): Promise<any[]> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getComparisonsByUserId');
        const snapshot = await db
          .collection('comparisons')
          .where('userId', '==', userId)
          .limit(MAX_COMPARISONS_QUERY)
          .get();

        const results: any[] = [];
        snapshot.forEach((doc) => results.push(doc.data()));
        return results.sort(
          (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime(),
        );
      } catch (error) {
        logger.warn('Firestore query user comparisons failed', {
          userId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to query comparisons');
        }
      }
    }

    if (this.isProductionRuntime()) {
      return [];
    }

    const results: any[] = [];
    for (const record of this.comparisonStore.values()) {
      if (record.userId === userId) {
        results.push(record);
      }
    }
    return results
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, MAX_COMPARISONS_QUERY);
  }

  /**
   * Retrieves a single comparison record by ID with user ownership check.
   */
  async getComparisonById(id: string, userId: string): Promise<any | null> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getComparisonById');
        const doc = await db.collection('comparisons').doc(id).get();
        if (doc.exists) {
          const data = doc.data();
          if (data && data.userId === userId) {
            return data;
          }
        }
        if (this.isProductionRuntime()) {
          return null;
        }
      } catch (error) {
        logger.warn('Firestore get comparison by ID failed', {
          comparisonId: id,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to retrieve comparison record');
        }
      }
    }

    if (this.isProductionRuntime()) {
      return null;
    }

    const record = this.comparisonStore.get(id);
    if (record && record.userId === userId) {
      return record;
    }

    return null;
  }
}
