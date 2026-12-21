'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ProtectedRoute from '../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../components/verdant/ProtectedWorkspaceShell';
import CompareView from '../../components/verdant/CompareView';
import { useAuth } from '../../lib/auth-context';
import { compareDocuments, getComparisons, listDocuments } from '../../lib/api-client';
import type { DocumentMetadata } from '../../lib/api';
import type { ComparisonRecord } from '../../../../shared/types';

function CompareContent() {
  const { user, token, signOut } = useAuth();
  const searchParams = useSearchParams();
  const paramDoc1 = searchParams.get('doc1') || searchParams.get('documentId1');

  const [documents, setDocuments] = useState<DocumentMetadata[]>([]);
  const [comparisonsHistory, setComparisonsHistory] = useState<ComparisonRecord[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [selectedDocA, setSelectedDocA] = useState<string>('');
  const [selectedDocB, setSelectedDocB] = useState<string>('');

  const [comparing, setComparing] = useState(false);
  const [comparisonResult, setComparisonResult] = useState<ComparisonRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!token) {
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const historyRes = await getComparisons(token);
      if (Array.isArray(historyRes?.data)) {
        setComparisonsHistory(historyRes.data);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to retrieve previous comparisons.';
      setHistoryError(msg);
    } finally {
      setHistoryLoading(false);
    }
  }, [token]);

  const fetchDocuments = useCallback(async () => {
    if (!token) {
      setLoadingDocs(false);
      return;
    }
    setLoadingDocs(true);
    setFetchError(null);
    try {
      const docs = await listDocuments(token);
      setDocuments(docs);

      const initialDocA =
        paramDoc1 && docs.some((d) => d.id === paramDoc1) ? paramDoc1 : docs[0]?.id || '';
      const initialDocB =
        docs.find((d) => d.id !== initialDocA)?.id || (docs.length > 1 ? docs[1].id : '');

      setSelectedDocA(initialDocA);
      setSelectedDocB(initialDocB);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load documents for comparison.';
      setFetchError(msg);
    } finally {
      setLoadingDocs(false);
    }
  }, [token, paramDoc1]);

  useEffect(() => {
    fetchDocuments();
    fetchHistory();
  }, [fetchDocuments, fetchHistory]);

  const handleRunComparison = useCallback(async () => {
    if (!token || !selectedDocA || !selectedDocB) return;
    if (selectedDocA === selectedDocB) {
      setError('Please select two different documents to compare.');
      return;
    }

    try {
      setComparing(true);
      setError(null);
      const res = await compareDocuments(token, selectedDocA, selectedDocB);
      const record = res.data;
      if (record) {
        setComparisonResult(record);
        setComparisonsHistory((prev) => [
          record,
          ...prev.filter((item) => item.id !== record.id),
        ]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setComparing(false);
    }
  }, [token, selectedDocA, selectedDocB]);

  const handleSwapDocs = useCallback(() => {
    setSelectedDocA(selectedDocB);
    setSelectedDocB(selectedDocA);
    setError(null);
  }, [selectedDocA, selectedDocB]);

  const handleSelectHistoryItem = useCallback((item: ComparisonRecord) => {
    setComparisonResult(item);
    setError(null);
  }, []);

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={signOut}
      currentPath="/compare"
    >
      <CompareView
        documents={documents}
        loadingDocs={loadingDocs}
        fetchError={fetchError}
        selectedDocA={selectedDocA}
        selectedDocB={selectedDocB}
        comparing={comparing}
        comparisonResult={comparisonResult}
        error={error}
        comparisonsHistory={comparisonsHistory}
        historyLoading={historyLoading}
        historyError={historyError}
        onSelectDocA={(id) => {
          setSelectedDocA(id);
          setError(null);
        }}
        onSelectDocB={(id) => {
          setSelectedDocB(id);
          setError(null);
        }}
        onSwapDocs={handleSwapDocs}
        onRunComparison={handleRunComparison}
        onRetryDocs={fetchDocuments}
        onRetryComparison={handleRunComparison}
        onRetryHistory={fetchHistory}
        onSelectHistoryItem={handleSelectHistoryItem}
      />
    </ProtectedWorkspaceShell>
  );
}

export default function ComparePage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<div className="empty-state">Loading Comparison Tool...</div>}>
        <CompareContent />
      </Suspense>
    </ProtectedRoute>
  );
}
