'use client';

import React, { useCallback, useRef, useState } from 'react';
import ProtectedRoute from '../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../components/verdant/ProtectedWorkspaceShell';
import UploadView, {
  type UploadTransferMode,
  type UploadUiStage,
} from '../../components/verdant/UploadView';
import { useAuth } from '../../lib/auth-context';
import {
  initiateUpload,
  uploadBinary,
  uploadToStorage,
  confirmUpload,
} from '../../lib/api-client';
import type { DocumentMetadata } from '../../lib/api';
import { validateClientFile } from '../../utils/clientUploadValidation';

function formatValidationError(file: File): string | null {
  const result = validateClientFile(file);
  if (!result.valid) {
    return result.error || 'Selected file cannot be uploaded. Please choose a PDF, DOCX, or TXT file under 10 MB.';
  }
  return null;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1];
      resolve(base64 || '');
    };
    reader.onerror = () => reject(new Error('Failed to read file buffer for fallback upload.'));
    reader.readAsDataURL(file);
  });
}

function UploadContent() {
  const { user, token, signOut } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSampleFile, setIsSampleFile] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [stage, setStage] = useState<UploadUiStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [loadedBytes, setLoadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [transferMode, setTransferMode] = useState<UploadTransferMode>('initiating');
  const [resultDoc, setResultDoc] = useState<DocumentMetadata | null>(null);
  const [resultDocId, setResultDocId] = useState<string | null>(null);

  const resetState = useCallback(() => {
    setSelectedFile(null);
    setIsSampleFile(false);
    setDragOver(false);
    setStage('idle');
    setError(null);
    setProgress(0);
    setLoadedBytes(0);
    setTotalBytes(0);
    setTransferMode('initiating');
    setResultDoc(null);
    setResultDocId(null);
  }, []);

  const handleFileSelect = useCallback(
    (file: File, sampleOrigin = false) => {
      setDragOver(false);
      setResultDoc(null);
      setResultDocId(null);
      setProgress(0);
      setLoadedBytes(0);
      setTotalBytes(file.size);
      setTransferMode('initiating');

      const validationError = formatValidationError(file);
      if (validationError) {
        setSelectedFile(null);
        setIsSampleFile(false);
        setError(validationError);
        setStage('invalid');
        return;
      }

      setError(null);
      setSelectedFile(file);
      setIsSampleFile(sampleOrigin);
      setStage('selected');
    },
    [],
  );

  const handleDragEnter = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setDragOver(false);
      const file = event.dataTransfer.files?.[0];
      if (file) {
        handleFileSelect(file, false);
      }
    },
    [handleFileSelect],
  );

  const handleBrowseClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      // Clear input value so picking the same filename again still triggers onChange.
      event.target.value = '';
      if (file) {
        handleFileSelect(file, false);
      }
    },
    [handleFileSelect],
  );

  const handleUpload = useCallback(async () => {
    if (!selectedFile) return;

    if (!token) {
      setError('Your session is not active yet or has expired. Please sign in and retry.');
      setStage('failed');
      return;
    }

    setError(null);
    setStage('uploading');
    setTransferMode('initiating');
    setProgress(0);
    setLoadedBytes(0);
    setTotalBytes(selectedFile.size);

    try {
      const uploadData = await initiateUpload(
        token,
        selectedFile.name,
        selectedFile.type || 'application/octet-stream',
        selectedFile.size,
      );

      let result: DocumentMetadata;

      if (uploadData.uploadMode === 'direct_binary' || !uploadData.signedUploadUrl) {
        // Spark-tier direct binary upload: zero Base64 bloat, zero GCS dependency.
        setTransferMode('direct');
        result = await uploadBinary(
          token,
          uploadData.documentId,
          selectedFile,
          (loaded, total) => {
            const denominator = total > 0 ? total : selectedFile.size;
            setLoadedBytes(loaded);
            setTotalBytes(denominator);
            if (denominator > 0) {
              const pct = Math.min(100, Math.round((loaded / denominator) * 100));
              setProgress(pct);
              if (pct >= 100) {
                setStage('extracting');
              }
            }
          },
        );
      } else {
        let directGcsUploadFailed = false;
        setTransferMode('gcs');
        try {
          await uploadToStorage(uploadData.signedUploadUrl, selectedFile, (loaded, total) => {
            const denominator = total > 0 ? total : selectedFile.size;
            setLoadedBytes(loaded);
            setTotalBytes(denominator);
            if (denominator > 0) {
              setProgress(Math.min(100, Math.round((loaded / denominator) * 100)));
            }
          });
        } catch {
          // Direct GCS CORS or network failure: fall back to server-side buffer transfer.
          directGcsUploadFailed = true;
        }

        let base64Data: string | undefined;
        if (directGcsUploadFailed) {
          setTransferMode('fallback');
          base64Data = await readFileAsBase64(selectedFile);
        }

        setStage('extracting');
        result = await confirmUpload(token, uploadData.documentId, base64Data);
      }

      if (result.processingStatus === 'failed') {
        setError(
          result.errorMessage ||
            'Document validation or text extraction failed. Please check your file and try again.',
        );
        setStage('failed');
        return;
      }

      setResultDoc(result);
      setResultDocId(result.id || uploadData.documentId);
      setStage('complete');
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Upload or text extraction could not be completed. Please retry.';
      setError(message);
      setStage('failed');
    }
  }, [selectedFile, token]);

  const handleUseSample = useCallback(async () => {
    setLoadingSample(true);
    setError(null);
    try {
      const res = await fetch('/samples/sample-lease-agreement.txt');
      if (!res.ok) {
        throw new Error('Could not load sample document.');
      }
      const blob = await res.blob();
      const sampleFile = new File([blob], 'Sample_Lease_Agreement_2024.txt', {
        type: 'text/plain',
      });
      handleFileSelect(sampleFile, true);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to load sample document.';
      setSelectedFile(null);
      setIsSampleFile(false);
      setError(message);
      setStage('invalid');
    } finally {
      setLoadingSample(false);
    }
  }, [handleFileSelect]);

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={signOut}
      currentPath="/upload"
    >
      <UploadView
        stage={stage}
        dragOver={dragOver}
        selectedFile={
          selectedFile
            ? { name: selectedFile.name, size: selectedFile.size, type: selectedFile.type }
            : null
        }
        isSampleFile={isSampleFile}
        error={error}
        progress={progress}
        loadedBytes={loadedBytes}
        totalBytes={totalBytes}
        transferMode={transferMode}
        loadingSample={loadingSample}
        resultDoc={resultDoc}
        resultDocId={resultDocId}
        fileInputRef={fileInputRef}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onFileInputChange={handleFileInputChange}
        onBrowseClick={handleBrowseClick}
        onUseSample={handleUseSample}
        onRemoveFile={resetState}
        onStartUpload={handleUpload}
        onRetryUpload={handleUpload}
        onReset={resetState}
      />
    </ProtectedWorkspaceShell>
  );
}

/**
 * Protected document upload workflow rendered in the Verdant Editorial shell.
 * Preserves GCS signed URL transfer, backend fallback upload, client validation, and real extraction states.
 */
export default function UploadPage() {
  return (
    <ProtectedRoute>
      <UploadContent />
    </ProtectedRoute>
  );
}
