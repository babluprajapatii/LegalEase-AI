import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentService } from '../../backend/src/services/documentService';
import { StorageService } from '../../backend/src/services/storageService';

class MockStorageService extends StorageService {
  public files = new Map<string, Buffer>();
  public deletedPaths: string[] = [];

  override async generateSignedUploadUrl(userId: string, documentId: string) {
    const storagePath = this.getStoragePath(userId, documentId);
    return {
      signedUrl: `http://127.0.0.1:19999/mock-upload/${encodeURIComponent(storagePath)}`,
      storagePath,
    };
  }

  override async uploadFileBuffer(storagePath: string, buffer: Buffer) {
    this.files.set(storagePath, buffer);
  }

  override async downloadFileBuffer(storagePath: string): Promise<Buffer> {
    const found = this.files.get(storagePath);
    if (!found) {
      throw new Error(`No such object: ${storagePath}`);
    }
    return found;
  }

  override async deleteStorageFile(storagePath: string): Promise<void> {
    this.deletedPaths.push(storagePath);
    this.files.delete(storagePath);
  }
}

test('Integration - Document Pipeline: initiate, extract, retrieve, list, and delete', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevStorageMode = process.env.STORAGE_MODE;
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_MODE = 'gcs';
  try {
    const mockStorage = new MockStorageService();
    const service = new DocumentService(mockStorage);
    const userId = 'test_user_777';

    // 1. Initiate upload
    const uploadResult = await service.initiateUpload(userId, {
      filename: 'rental_contract.txt',
      contentType: 'text/plain',
      size: 512,
    });

    assert.ok(uploadResult.documentId.startsWith('doc_'));
    assert.equal(uploadResult.processingStatus, 'uploading');

    // 2. Confirm direct upload and execute extraction pipeline
    const textBuffer = Buffer.from(
      'RENTAL AGREEMENT\n\n1. Rent: The tenant shall pay $1,500 monthly.\n2. Security Deposit: $1,500 due at signing.',
    );
    const processedDoc = await service.confirmAndProcessUpload(
      uploadResult.documentId,
      userId,
      textBuffer,
    );

    assert.equal(processedDoc.processingStatus, 'complete');
    assert.equal(processedDoc.wordCount! > 10, true);
    assert.equal(processedDoc.chunksCount, 1);

    // 3. Retrieve document with ownership check
    const retrievedDoc = await service.getDocumentById(uploadResult.documentId, userId);
    assert.equal(retrievedDoc.id, uploadResult.documentId);

    // 4. Cross-user access check -> must throw error
    await assert.rejects(
      async () => {
        await service.getDocumentById(uploadResult.documentId, 'unauthorized_user_999');
      },
      (err: Error) => err.message.includes('Access denied'),
    );

    // 5. User documents listing
    const userDocs = await service.getUserDocuments(userId);
    assert.equal(
      userDocs.some((d) => d.id === uploadResult.documentId),
      true,
    );

    // 6. Delete document and verify isolated mock storage cleanup
    await service.deleteDocument(uploadResult.documentId, userId);
    assert.deepEqual(mockStorage.deletedPaths, [uploadResult.storagePath]);
    assert.equal(mockStorage.files.has(uploadResult.storagePath), false);
    const userDocsAfterDelete = await service.getUserDocuments(userId);
    assert.equal(
      userDocsAfterDelete.some((d) => d.id === uploadResult.documentId),
      false,
    );
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevStorageMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = prevStorageMode;
  }
});
