import { getFirestoreDb } from '../config/firebase';
import { env } from '../config/env';
import { formatSafeError, logger } from '../utils/logging';
import { splitTextByUtf8Bytes } from '../utils/textChunking';
import {
  buildChunkAad,
  decryptTextChunk,
  encryptTextChunk,
  resolveEncryptionKeyring,
  type EncryptedTextEnvelope,
} from '../utils/textEncryption';
import {
  DocumentMetadata,
  AnalysisDocumentRecord,
  QASessionRecord,
  ComparisonRecord,
} from '../types';

export interface ExtendedDocumentMetadata extends DocumentMetadata {
  storagePath?: string;
  storageMode?: 'firestore_text_only' | 'gcs';
  pageCount?: number;
  wordCount?: number;
  chunksCount?: number;
  textChunkCount?: number;
  extractedTextBytes?: number;
  textEncoding?: 'aes-256-gcm';
  keyId?: string;
  extractedText?: string; // Never persisted inline on documents/{id}; stored encrypted in text_chunks subcollection
  errorMessage?: string;
  updatedAt?: Date;
}

export interface EncryptedTextChunkRecord extends EncryptedTextEnvelope {
  documentId: string;
  userId: string;
  chunkIndex: number;
  byteLength: number;
  charCount: number;
  wordCount: number;
  createdAt: string;
}

export interface DailyFirestoreUsage {
  dateUtc: string;
  reads: number;
  writes: number;
  deletes: number;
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

const MAX_USER_DOCUMENTS_PAGE = 200;
const MAX_USER_DOCUMENTS_TOTAL = 1000;
const MAX_ANALYSIS_PAGE = 50;
const MAX_ANALYSIS_TOTAL = 200;
const MAX_QA_SESSIONS_PAGE = 200;
const MAX_QA_SESSIONS_TOTAL = 1000;
const MAX_COMPARISONS_PAGE = 100;
const MAX_COMPARISONS_TOTAL = 500;
const DELETE_BATCH_SIZE = 100;
const MAX_DELETE_BATCHES = 50;

export interface MinimalBatchLike {
  delete(ref: unknown): unknown;
  commit(): Promise<unknown>;
}

export interface MinimalDocSnapshotLike {
  ref: { path: string };
  data(): Record<string, unknown>;
}

export interface MinimalQuerySnapshotLike {
  empty: boolean;
  docs: MinimalDocSnapshotLike[];
  forEach(cb: (doc: MinimalDocSnapshotLike) => void): void;
}

export interface MinimalQueryLike {
  limit(n: number): MinimalQueryLike;
  startAfter(doc: MinimalDocSnapshotLike): MinimalQueryLike;
  get(): Promise<MinimalQuerySnapshotLike>;
}

/**
 * Deletes all documents matching a Firestore query in bounded WriteBatches so
 * cascade deletes never miss orphaned records beyond a single .limit() cap
 * and never fire unbounded concurrent deletes. Requires no composite index.
 */
export async function deleteQueryInBatches(
  db: { batch(): MinimalBatchLike },
  query: MinimalQueryLike,
  batchSize = DELETE_BATCH_SIZE,
  maxBatches = MAX_DELETE_BATCHES,
): Promise<{ deletedCount: number; capped: boolean }> {
  let deletedCount = 0;
  let batches = 0;

  while (batches < maxBatches) {
    const snap = await query.limit(batchSize).get();
    if (snap.empty || snap.docs.length === 0) {
      return { deletedCount, capped: false };
    }

    const batch = db.batch();
    for (const docSnap of snap.docs) {
      batch.delete(docSnap.ref);
    }
    await batch.commit();

    deletedCount += snap.docs.length;
    batches += 1;

    if (snap.docs.length < batchSize) {
      return { deletedCount, capped: false };
    }
  }

  return { deletedCount, capped: true };
}

/**
 * Paginates a Firestore query via startAfter(lastDoc) without requiring a
 * composite index, preventing unordered .limit() calls from arbitrarily hiding
 * newer records while still enforcing a hard upper memory bound.
 */
export async function fetchQueryWithPagination(
  query: MinimalQueryLike,
  pageSize: number,
  maxRecords: number,
): Promise<{ docs: MinimalDocSnapshotLike[]; truncated: boolean }> {
  const results: MinimalDocSnapshotLike[] = [];
  let cursor: MinimalDocSnapshotLike | undefined;

  while (results.length < maxRecords) {
    const remaining = maxRecords - results.length;
    const take = Math.min(pageSize, remaining);
    const pagedQuery = cursor ? query.startAfter(cursor).limit(take) : query.limit(take);
    const snap = await pagedQuery.get();

    if (snap.empty || snap.docs.length === 0) {
      return { docs: results, truncated: false };
    }

    results.push(...snap.docs);
    cursor = snap.docs[snap.docs.length - 1];

    if (snap.docs.length < take) {
      return { docs: results, truncated: false };
    }
  }

  return { docs: results, truncated: true };
}

export class FirestoreService {
  private inMemoryStore: Map<string, ExtendedDocumentMetadata> = new Map();
  private userStore: Map<
    string,
    { uid: string; email?: string; activeDocumentCount?: number; updatedAt: Date }
  > = new Map();
  private encryptedChunkStore: Map<string, EncryptedTextChunkRecord[]> = new Map();
  private usage: DailyFirestoreUsage = {
    dateUtc: new Date().toISOString().slice(0, 10),
    reads: 0,
    writes: 0,
    deletes: 0,
  };

  private recordUsage(kind: 'reads' | 'writes' | 'deletes', count = 1): void {
    const today = new Date().toISOString().slice(0, 10);
    if (this.usage.dateUtc !== today) {
      this.usage = { dateUtc: today, reads: 0, writes: 0, deletes: 0 };
    }
    this.usage[kind] += count;
  }

  public getDailyUsage(): DailyFirestoreUsage {
    const today = new Date().toISOString().slice(0, 10);
    if (this.usage.dateUtc !== today) {
      this.usage = { dateUtc: today, reads: 0, writes: 0, deletes: 0 };
    }
    return { ...this.usage };
  }

  /**
   * Clears in-memory plaintext caches for tests simulating a backend restart,
   * while preserving encrypted Firestore chunk records.
   */
  public clearInMemoryMetadataOnlyForTests(): void {
    this.inMemoryStore.clear();
  }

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
          const data = doc.data() as Record<string, unknown>;
          const record: ExtendedDocumentMetadata = {
            ...(data as unknown as ExtendedDocumentMetadata),
            id: typeof data.id === 'string' ? data.id : doc.id,
            userId: String(data.userId || ''),
            filename: String(data.filename || ''),
            contentType: String(data.contentType || ''),
            size: Number(data.size || 0),
            processingStatus: data.processingStatus as ExtendedDocumentMetadata['processingStatus'],
            uploadDate: new Date(String(data.uploadDate)),
            updatedAt: data.updatedAt ? new Date(String(data.updatedAt)) : undefined,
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
        const { docs: snapshots, truncated } = await fetchQueryWithPagination(
          db.collection('documents').where('userId', '==', userId) as unknown as MinimalQueryLike,
          MAX_USER_DOCUMENTS_PAGE,
          MAX_USER_DOCUMENTS_TOTAL,
        );
        if (truncated) {
          logger.warn('User documents query reached pagination cap', {
            userId,
            maxRecords: MAX_USER_DOCUMENTS_TOTAL,
          });
        }

        const docs: ExtendedDocumentMetadata[] = snapshots.map((docSnapshot) => {
          const data = docSnapshot.data();
          return {
            ...data,
            id: data.id || (docSnapshot as unknown as { id?: string }).id,
            userId: data.userId,
            filename: data.filename,
            contentType: data.contentType,
            size: data.size,
            processingStatus: data.processingStatus,
            uploadDate: new Date(String(data.uploadDate)),
            updatedAt: data.updatedAt ? new Date(String(data.updatedAt)) : undefined,
          } as ExtendedDocumentMetadata;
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
      .slice(0, MAX_USER_DOCUMENTS_TOTAL);
  }

  /**
   * Creates a document metadata record atomically while enforcing the per-user
   * active document quota (default 50 on Spark tier) under concurrent requests.
   */
  async createDocumentWithQuota(
    metadata: ExtendedDocumentMetadata,
    maxDocumentsPerUser: number,
  ): Promise<ExtendedDocumentMetadata> {
    const record: ExtendedDocumentMetadata = {
      ...metadata,
      uploadDate: metadata.uploadDate || new Date(),
      updatedAt: new Date(),
    };

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('createDocumentWithQuota');
        const userRef = db.collection('users').doc(record.userId);
        const docRef = db.collection('documents').doc(record.id);
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...record,
          uploadDate: record.uploadDate.toISOString(),
          updatedAt: (record.updatedAt || new Date()).toISOString(),
        });

        await db.runTransaction(async (tx) => {
          const userSnap = await tx.get(userRef);
          this.recordUsage('reads', 1);
          const storedCount = userSnap.exists
            ? (userSnap.data()?.activeDocumentCount as number | undefined)
            : undefined;

          let currentCount = typeof storedCount === 'number' ? storedCount : 0;
          if (typeof storedCount !== 'number') {
            const countSnap = await tx.get(
              db.collection('documents').where('userId', '==', record.userId).limit(maxDocumentsPerUser),
            );
            currentCount = countSnap.size;
            this.recordUsage('reads', Math.max(1, countSnap.size));
          }

          if (currentCount >= maxDocumentsPerUser) {
            throw new Error(
              `quota_exceeded: Active document limit (${maxDocumentsPerUser}) reached. Delete an existing document before uploading a new one.`,
            );
          }

          tx.set(docRef, firestoreRecord);
          tx.set(
            userRef,
            {
              uid: record.userId,
              activeDocumentCount: currentCount + 1,
              updatedAt: new Date().toISOString(),
            },
            { merge: true },
          );
          this.recordUsage('writes', 2);
        });

        if (!this.isProductionRuntime()) {
          this.inMemoryStore.set(record.id, record);
        }

        logger.info('Document metadata created within user quota', {
          documentId: record.id,
          userId: record.userId,
          maxDocumentsPerUser,
        });
        return record;
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('quota_exceeded')) {
          throw error;
        }
        logger.warn('Firestore quota-checked create document failed', {
          documentId: record.id,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist document metadata');
        }
      }
    }

    // Synchronous check-and-insert for non-production in-memory store (race-free in Node single thread)
    let activeCount = 0;
    for (const doc of this.inMemoryStore.values()) {
      if (doc.userId === record.userId) {
        activeCount += 1;
      }
    }
    if (activeCount >= maxDocumentsPerUser) {
      throw new Error(
        `quota_exceeded: Active document limit (${maxDocumentsPerUser}) reached. Delete an existing document before uploading a new one.`,
      );
    }
    this.inMemoryStore.set(record.id, record);
    return record;
  }

  /**
   * Atomically encrypts extracted text with AES-256-GCM (unique 96-bit IV + AAD
   * bound to userId:documentId:chunkIndex) and writes UTF-8 byte-bounded chunks
   * to `documents/{documentId}/text_chunks/{chunkId}` alongside parent completion metadata.
   */
  async saveEncryptedTextChunks(
    documentId: string,
    userId: string,
    plaintext: string,
    parentUpdates: Partial<ExtendedDocumentMetadata>,
    options: { maxChunkBytes?: number; maxTotalBytes?: number } = {},
  ): Promise<{ chunkCount: number; totalBytes: number; keyId: string }> {
    const keyring = resolveEncryptionKeyring(process.env);
    const { chunks, totalBytes } = splitTextByUtf8Bytes(plaintext, {
      maxChunkBytes: options.maxChunkBytes ?? env.MAX_TEXT_CHUNK_BYTES,
      maxTotalBytes: options.maxTotalBytes ?? env.MAX_EXTRACTED_TEXT_BYTES,
    });

    if (chunks.length === 0) {
      throw new Error('Empty or unextractable document content.');
    }

    const nowIso = new Date().toISOString();
    const encryptedRecords: EncryptedTextChunkRecord[] = chunks.map((chunk) => {
      const aad = buildChunkAad(userId, documentId, chunk.chunkIndex);
      const envPayload = encryptTextChunk(chunk.text, {
        key: keyring.primaryKey,
        keyId: keyring.primaryKeyId,
        aad,
      });
      return {
        ...envPayload,
        documentId,
        userId,
        chunkIndex: chunk.chunkIndex,
        byteLength: chunk.byteLength,
        charCount: chunk.charCount,
        wordCount: chunk.wordCount,
        createdAt: nowIso,
      };
    });

    const completionFields: Partial<ExtendedDocumentMetadata> = {
      ...parentUpdates,
      processingStatus: parentUpdates.processingStatus,
      storageMode: 'firestore_text_only',
      textEncoding: 'aes-256-gcm',
      textChunkCount: encryptedRecords.length,
      extractedTextBytes: totalBytes,
      keyId: keyring.primaryKeyId,
      updatedAt: new Date(),
    };

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('saveEncryptedTextChunks');
        const chunksCollection = db.collection('documents').doc(documentId).collection('text_chunks');

        // Clean up any stale chunks from prior interrupted attempts before atomic batch commit.
        const staleRes = await deleteQueryInBatches(
          db as unknown as { batch(): MinimalBatchLike },
          chunksCollection as unknown as MinimalQueryLike,
        );
        if (staleRes.capped) {
          throw new Error(
            'partial_delete_incomplete: Stale text chunks exceeded cleanup limit during retry',
          );
        }

        const batch = db.batch();
        for (const rec of encryptedRecords) {
          const chunkId = `chunk_${String(rec.chunkIndex).padStart(4, '0')}`;
          batch.set(chunksCollection.doc(chunkId), rec);
        }

        const sanitizedParent = sanitizeDocumentForFirestore({
          ...completionFields,
          updatedAt: nowIso,
        });
        batch.update(db.collection('documents').doc(documentId), sanitizedParent);
        await batch.commit();
        this.recordUsage('writes', encryptedRecords.length + 1);

        if (!this.isProductionRuntime()) {
          this.encryptedChunkStore.set(documentId, encryptedRecords);
          const existing = this.inMemoryStore.get(documentId);
          if (existing) {
            this.inMemoryStore.set(documentId, { ...existing, ...completionFields });
          }
        }

        logger.info('Encrypted text chunks committed to Firestore', {
          documentId,
          userId,
          chunkCount: encryptedRecords.length,
          totalBytes,
          keyId: keyring.primaryKeyId,
        });

        return {
          chunkCount: encryptedRecords.length,
          totalBytes,
          keyId: keyring.primaryKeyId,
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (
          msg.includes('partial_delete_incomplete') ||
          msg.includes('encryption_config_error') ||
          msg.includes('extraction_limit_exceeded')
        ) {
          throw error;
        }
        logger.warn('Firestore saveEncryptedTextChunks failed', {
          documentId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to persist encrypted document text');
        }
      }
    }

    this.encryptedChunkStore.set(documentId, encryptedRecords);
    const existing = this.inMemoryStore.get(documentId);
    if (existing) {
      this.inMemoryStore.set(documentId, { ...existing, ...completionFields });
    }
    this.recordUsage('writes', encryptedRecords.length + 1);

    return {
      chunkCount: encryptedRecords.length,
      totalBytes,
      keyId: keyring.primaryKeyId,
    };
  }

  /**
   * Loads and decrypts all text chunks for a document after verifying parent and
   * chunk ownership, completeness, and AES-256-GCM authentication with bound AAD.
   */
  async getDecryptedExtractedText(
    documentId: string,
    userId: string,
    expectedChunkCount?: number,
  ): Promise<string | null> {
    const keyring = resolveEncryptionKeyring(process.env);
    let chunkRecords: EncryptedTextChunkRecord[] = [];

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getDecryptedExtractedText');
        const { docs: snapshots, truncated } = await fetchQueryWithPagination(
          db
            .collection('documents')
            .doc(documentId)
            .collection('text_chunks') as unknown as MinimalQueryLike,
          50,
          100,
        );
        this.recordUsage('reads', Math.max(1, snapshots.length));
        if (truncated) {
          throw new Error('incomplete_text_chunks: Document chunk count exceeded safe read cap');
        }
        chunkRecords = snapshots.map((s) => s.data() as unknown as EncryptedTextChunkRecord);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('incomplete_text_chunks') || msg.includes('encryption_config_error')) {
          throw error;
        }
        logger.warn('Firestore getDecryptedExtractedText failed', {
          documentId,
          error: formatSafeError(error),
        });
        if (this.isProductionRuntime()) {
          throw new Error('database_unavailable: Failed to retrieve encrypted document text');
        }
      }
    } else {
      chunkRecords = [...(this.encryptedChunkStore.get(documentId) || [])];
      this.recordUsage('reads', Math.max(1, chunkRecords.length));
    }

    if (chunkRecords.length === 0) {
      return null;
    }

    chunkRecords.sort((a, b) => a.chunkIndex - b.chunkIndex);

    if (expectedChunkCount !== undefined && chunkRecords.length !== expectedChunkCount) {
      throw new Error(
        `incomplete_text_chunks: Expected ${expectedChunkCount} text chunks but found ${chunkRecords.length}`,
      );
    }

    const plaintextParts: string[] = [];
    for (let expectedIdx = 0; expectedIdx < chunkRecords.length; expectedIdx++) {
      const rec = chunkRecords[expectedIdx];
      if (rec.userId !== userId || rec.documentId !== documentId) {
        throw new Error('Access denied: text chunk ownership verification failed');
      }
      if (rec.chunkIndex !== expectedIdx) {
        throw new Error(
          `incomplete_text_chunks: Missing text chunk at index ${expectedIdx} for document ${documentId}`,
        );
      }
      const aad = buildChunkAad(userId, documentId, rec.chunkIndex);
      plaintextParts.push(decryptTextChunk(rec, { keyring, aad }));
    }

    return plaintextParts.join('');
  }

  /**
   * Deletes a document metadata record, its encrypted text_chunks subcollection,
   * and all associated derived records, then decrements the user's quota counter.
   */
  async deleteDocument(id: string): Promise<void> {
    let ownerUid: string | undefined;

    if (!this.isProductionRuntime()) {
      ownerUid = this.inMemoryStore.get(id)?.userId;
      this.inMemoryStore.delete(id);
      this.encryptedChunkStore.delete(id);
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
        const docRef = db.collection('documents').doc(id);
        const docSnap = await docRef.get();
        this.recordUsage('reads', 1);
        if (docSnap.exists) {
          const data = docSnap.data() as Record<string, unknown> | undefined;
          if (typeof data?.userId === 'string') {
            ownerUid = data.userId;
          }
        }

        const batchDb = db as unknown as { batch(): MinimalBatchLike };
        const [chunksRes, analysesRes, qaRes, cmp1Res, cmp2Res] = await Promise.all([
          deleteQueryInBatches(
            batchDb,
            docRef.collection('text_chunks') as unknown as MinimalQueryLike,
          ),
          deleteQueryInBatches(
            batchDb,
            db.collection('analyses').where('documentId', '==', id) as unknown as MinimalQueryLike,
          ),
          deleteQueryInBatches(
            batchDb,
            db
              .collection('qa_sessions')
              .where('documentId', '==', id) as unknown as MinimalQueryLike,
          ),
          deleteQueryInBatches(
            batchDb,
            db
              .collection('comparisons')
              .where('documentId1', '==', id) as unknown as MinimalQueryLike,
          ),
          deleteQueryInBatches(
            batchDb,
            db
              .collection('comparisons')
              .where('documentId2', '==', id) as unknown as MinimalQueryLike,
          ),
        ]);

        if (
          chunksRes.capped ||
          analysesRes.capped ||
          qaRes.capped ||
          cmp1Res.capped ||
          cmp2Res.capped
        ) {
          logger.warn(
            'Cascade delete reached batch safety cap; preserving document metadata for retry',
            {
              documentId: id,
              chunksRes,
              analysesRes,
              qaRes,
              cmp1Res,
              cmp2Res,
            },
          );
          throw new Error(
            'partial_delete_incomplete: Related records exceed the single-request deletion batch limit; retry deletion to complete cleanup.',
          );
        }

        await docRef.delete();
        this.recordUsage(
          'deletes',
          1 +
            chunksRes.deletedCount +
            analysesRes.deletedCount +
            qaRes.deletedCount +
            cmp1Res.deletedCount +
            cmp2Res.deletedCount,
        );

        if (ownerUid) {
          const userRef = db.collection('users').doc(ownerUid);
          await db.runTransaction(async (tx) => {
            const userSnap = await tx.get(userRef);
            if (!userSnap.exists) return;
            const current = userSnap.data()?.activeDocumentCount;
            if (typeof current === 'number' && current > 0) {
              tx.set(
                userRef,
                { activeDocumentCount: current - 1, updatedAt: new Date().toISOString() },
                { merge: true },
              );
              this.recordUsage('writes', 1);
            }
          });
        }

        logger.info('Document metadata deleted from Firestore', {
          documentId: id,
          deletedChunks: chunksRes.deletedCount,
          deletedAnalyses: analysesRes.deletedCount,
          deletedQaSessions: qaRes.deletedCount,
          deletedComparisons: cmp1Res.deletedCount + cmp2Res.deletedCount,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('partial_delete_incomplete')) {
          throw error;
        }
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

  private analysisStore: Map<string, AnalysisDocumentRecord> = new Map();

  /**
   * Stores an analysis record in `analyses` collection.
   */
  async createAnalysis(record: AnalysisDocumentRecord): Promise<void> {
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
          ...(record as unknown as Record<string, unknown>),
          timestamp:
            (record.timestamp as unknown) instanceof Date
              ? (record.timestamp as unknown as Date).toISOString()
              : record.timestamp,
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
  async getAnalysisByDocumentId(documentId: string): Promise<AnalysisDocumentRecord | null> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getAnalysisByDocumentId');
        const { docs: snapshots, truncated } = await fetchQueryWithPagination(
          db
            .collection('analyses')
            .where('documentId', '==', documentId) as unknown as MinimalQueryLike,
          MAX_ANALYSIS_PAGE,
          MAX_ANALYSIS_TOTAL,
        );
        if (truncated) {
          logger.warn('Analyses query reached pagination cap', {
            documentId,
            maxRecords: MAX_ANALYSIS_TOTAL,
          });
        }

        if (snapshots.length > 0) {
          const matches = snapshots.map((d) => d.data() as unknown as AnalysisDocumentRecord);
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

    const inMemoryMatches: AnalysisDocumentRecord[] = [];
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

  private qaStore: Map<string, QASessionRecord> = new Map();
  private comparisonStore: Map<string, ComparisonRecord> = new Map();

  /**
   * Stores a Q&A session record in `qa_sessions` collection.
   */
  async saveQASession(record: QASessionRecord): Promise<void> {
    if (!this.isProductionRuntime()) {
      this.qaStore.set(record.id, record);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('saveQASession');
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...(record as unknown as Record<string, unknown>),
          timestamp:
            (record.timestamp as unknown) instanceof Date
              ? (record.timestamp as unknown as Date).toISOString()
              : record.timestamp,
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
  async getQASessionsByDocumentId(
    documentId: string,
    userId: string,
  ): Promise<QASessionRecord[]> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getQASessionsByDocumentId');
        const { docs: snapshots, truncated } = await fetchQueryWithPagination(
          db
            .collection('qa_sessions')
            .where('documentId', '==', documentId)
            .where('userId', '==', userId) as unknown as MinimalQueryLike,
          MAX_QA_SESSIONS_PAGE,
          MAX_QA_SESSIONS_TOTAL,
        );
        if (truncated) {
          logger.warn('Q&A sessions query reached pagination cap', {
            documentId,
            userId,
            maxRecords: MAX_QA_SESSIONS_TOTAL,
          });
        }

        const results: QASessionRecord[] = snapshots.map(
          (doc) => doc.data() as unknown as QASessionRecord,
        );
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

    const results: QASessionRecord[] = [];
    for (const record of this.qaStore.values()) {
      if (record.documentId === documentId && record.userId === userId) {
        results.push(record);
      }
    }
    return results
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, MAX_QA_SESSIONS_TOTAL);
  }

  /**
   * Stores a comparison record in `comparisons` collection.
   */
  async saveComparison(record: ComparisonRecord): Promise<void> {
    if (!this.isProductionRuntime()) {
      this.comparisonStore.set(record.id, record);
    }

    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('saveComparison');
        const firestoreRecord = sanitizeDocumentForFirestore({
          ...(record as unknown as Record<string, unknown>),
          timestamp:
            (record.timestamp as unknown) instanceof Date
              ? (record.timestamp as unknown as Date).toISOString()
              : record.timestamp,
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
  async getComparisonsByUserId(userId: string): Promise<ComparisonRecord[]> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getComparisonsByUserId');
        const { docs: snapshots, truncated } = await fetchQueryWithPagination(
          db
            .collection('comparisons')
            .where('userId', '==', userId) as unknown as MinimalQueryLike,
          MAX_COMPARISONS_PAGE,
          MAX_COMPARISONS_TOTAL,
        );
        if (truncated) {
          logger.warn('User comparisons query reached pagination cap', {
            userId,
            maxRecords: MAX_COMPARISONS_TOTAL,
          });
        }

        const results: ComparisonRecord[] = snapshots.map(
          (doc) => doc.data() as unknown as ComparisonRecord,
        );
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

    const results: ComparisonRecord[] = [];
    for (const record of this.comparisonStore.values()) {
      if (record.userId === userId) {
        results.push(record);
      }
    }
    return results
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, MAX_COMPARISONS_TOTAL);
  }

  /**
   * Retrieves a single comparison record by ID with user ownership check.
   */
  async getComparisonById(id: string, userId: string): Promise<ComparisonRecord | null> {
    if (this.isFirestoreAvailable() || this.isProductionRuntime()) {
      try {
        const db = this.getProductionDatabaseOrThrow('getComparisonById');
        const doc = await db.collection('comparisons').doc(id).get();
        if (doc.exists) {
          const data = doc.data() as unknown as ComparisonRecord | undefined;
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
