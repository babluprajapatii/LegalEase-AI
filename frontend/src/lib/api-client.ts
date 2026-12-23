'use client';

import { API_URL, type DocumentMetadata, type ApiResponse } from './api';
import type {
  AnalysisDocumentRecord,
  ComparisonRecord,
  ExplainClauseOutput,
  QASessionRecord,
} from '../../../shared/types';

const DEFAULT_FETCH_TIMEOUT_MS = 45_000;
const LONG_FETCH_TIMEOUT_MS = 75_000;

/**
 * Helper wrapper for fetch with request timeouts (tolerating Render cold starts)
 * and user-friendly network failure conversion.
 */
async function safeFetch(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'The LegalEase-AI server took too long to respond (it may be waking up from sleep). Please try again.',
      );
    }
    if (err instanceof TypeError && err.message.toLowerCase().includes('fetch')) {
      throw new Error('Unable to reach the LegalEase-AI server. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Helper to parse response JSON and map HTTP status codes to clean user-friendly messages.
 */
async function handleResponse<T>(response: Response, fallbackErrorMsg: string): Promise<T> {
  if (!response.ok) {
    let serverMessage: string | undefined;
    try {
      const errorData = await response.json();
      serverMessage = errorData.message || errorData.error;
    } catch {
      // Ignore JSON parse error if body is empty or non-JSON
    }

    if (serverMessage) {
      throw new Error(serverMessage);
    }

    switch (response.status) {
      case 401:
        throw new Error('Your session has expired. Please sign in again.');
      case 403:
        throw new Error('You do not have permission to access this document.');
      case 404:
        throw new Error('Document not found.');
      case 503:
      case 504:
        throw new Error(
          'The LegalEase-AI backend is temporarily busy or waking up. Please retry in a few seconds.',
        );
      case 500:
        throw new Error('Something went wrong while processing this request.');
      default:
        throw new Error(fallbackErrorMsg);
    }
  }

  return response.json() as Promise<T>;
}

export async function upsertUser(token: string) {
  const response = await safeFetch(`${API_URL}/users/me`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleResponse<ApiResponse<{ uid: string; email?: string }>>(
    response,
    'Failed to update user profile',
  );
}

export interface InitiateUploadResponse {
  documentId: string;
  uploadMode?: 'direct_binary' | 'gcs_signed_url';
  uploadUrl?: string;
  signedUploadUrl: string;
  storagePath: string;
  processingStatus: string;
  metadata: DocumentMetadata;
}

export async function initiateUpload(
  token: string,
  filename: string,
  contentType: string,
  size: number,
): Promise<InitiateUploadResponse> {
  const response = await safeFetch(`${API_URL}/documents/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ filename, contentType, size }),
  });

  const data = await handleResponse<ApiResponse<InitiateUploadResponse>>(
    response,
    'Could not initiate upload',
  );
  if (!data.data) throw new Error('Invalid response from server');
  return data.data;
}

export async function confirmUpload(
  token: string,
  documentId: string,
  fileData?: string,
): Promise<DocumentMetadata> {
  const response = await safeFetch(
    `${API_URL}/documents/${encodeURIComponent(documentId)}/confirm`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(fileData ? { fileData } : {}),
    },
    LONG_FETCH_TIMEOUT_MS,
  );

  const data = await handleResponse<ApiResponse<DocumentMetadata>>(
    response,
    'Document processing failed',
  );
  if (!data.data) throw new Error('Invalid response from server');
  return data.data;
}

export async function listDocuments(token: string): Promise<DocumentMetadata[]> {
  const response = await safeFetch(`${API_URL}/documents`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await handleResponse<ApiResponse<DocumentMetadata[]>>(
    response,
    'Failed to fetch documents',
  );
  return data.data || [];
}

export async function getDocument(token: string, documentId: string): Promise<DocumentMetadata> {
  const response = await safeFetch(`${API_URL}/documents/${encodeURIComponent(documentId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await handleResponse<ApiResponse<DocumentMetadata>>(
    response,
    'Could not fetch document details',
  );
  if (!data.data) throw new Error('Document not found');
  return data.data;
}

export type UploadProgressCallback = (loaded: number, total: number) => void;

export function isSafeSignedUploadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'storage.googleapis.com' ||
        parsed.hostname.endsWith('.storage.googleapis.com'))
    ) {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function uploadBinary(
  token: string,
  documentId: string,
  file: File,
  onProgress?: UploadProgressCallback,
): Promise<DocumentMetadata> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `${API_URL}/documents/${encodeURIComponent(documentId)}/upload-binary`,
      true,
    );
    xhr.timeout = LONG_FETCH_TIMEOUT_MS;
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(event.loaded, event.total);
      }
    };

    xhr.onload = () => {
      let parsed: ApiResponse<DocumentMetadata> | null = null;
      try {
        parsed = JSON.parse(xhr.responseText) as ApiResponse<DocumentMetadata>;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed?.data) {
        resolve(parsed.data);
        return;
      }

      const detail =
        parsed?.message ||
        parsed?.error ||
        (xhr.status === 413
          ? 'File size exceeds maximum allowed limit of 10 MB.'
          : xhr.status === 429
            ? 'Document limit or upload rate limit reached. Please try again later.'
            : `Upload failed with status ${xhr.status}`);
      reject(new Error(detail));
    };

    xhr.ontimeout = () =>
      reject(
        new Error(
          'The LegalEase-AI server took too long to process your upload. Please try again.',
        ),
      );
    xhr.onerror = () => reject(new Error('Upload failed due to network error'));
    xhr.send(file);
  });
}

export function uploadToStorage(
  signedUrl: string,
  file: File,
  onProgress?: UploadProgressCallback,
): Promise<void> {
  if (!isSafeSignedUploadUrl(signedUrl)) {
    return Promise.reject(new Error('Refusing upload to an invalid storage URL'));
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl, true);
    xhr.setRequestHeader('Content-Type', file.type);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(event.loaded, event.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload failed with status ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error('Upload failed due to network error'));
    xhr.send(file);
  });
}

export async function analyzeDocument(token: string, documentId: string) {
  const response = await safeFetch(
    `${API_URL}/documents/${encodeURIComponent(documentId)}/analyze`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    },
    LONG_FETCH_TIMEOUT_MS,
  );

  return handleResponse<ApiResponse<AnalysisDocumentRecord>>(response, 'Analysis failed');
}

export async function getAnalysis(token: string, documentId: string) {
  const response = await safeFetch(
    `${API_URL}/documents/${encodeURIComponent(documentId)}/analysis`,
    {
    headers: { Authorization: `Bearer ${token}` },
  });

  return handleResponse<ApiResponse<AnalysisDocumentRecord>>(response, 'Could not fetch analysis');
}

export async function askQuestion(token: string, documentId: string, question: string) {
  const response = await safeFetch(
    `${API_URL}/documents/${encodeURIComponent(documentId)}/qa`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ question }),
    },
    LONG_FETCH_TIMEOUT_MS,
  );

  return handleResponse<ApiResponse<QASessionRecord>>(response, 'Q&A request failed');
}

export async function getQASessions(token: string, documentId: string) {
  const response = await safeFetch(`${API_URL}/documents/${encodeURIComponent(documentId)}/qa`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  return handleResponse<ApiResponse<QASessionRecord[]>>(response, 'Could not fetch Q&A history');
}

export async function compareDocuments(token: string, documentId1: string, documentId2: string) {
  const response = await safeFetch(
    `${API_URL}/documents/compare`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ documentId1, documentId2 }),
    },
    LONG_FETCH_TIMEOUT_MS,
  );

  return handleResponse<ApiResponse<ComparisonRecord>>(response, 'Document comparison failed');
}

export async function getComparisons(token: string) {
  const response = await safeFetch(`${API_URL}/documents/comparisons`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  return handleResponse<ApiResponse<ComparisonRecord[]>>(response, 'Could not fetch comparisons');
}

export async function explainClause(
  token: string,
  documentId: string,
  clauseName: string,
  originalText?: string,
) {
  const response = await safeFetch(
    `${API_URL}/documents/${encodeURIComponent(documentId)}/explain-clause`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ clauseName, originalText }),
    },
    LONG_FETCH_TIMEOUT_MS,
  );

  return handleResponse<ApiResponse<ExplainClauseOutput>>(response, 'Could not explain clause');
}

export async function deleteDocument(token: string, documentId: string): Promise<void> {
  const response = await safeFetch(`${API_URL}/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  await handleResponse<ApiResponse<{ id: string }>>(response, 'Could not delete document');
}
