'use client';

import React, { use, useCallback, useEffect, useRef, useState } from 'react';
import ProtectedRoute from '../../../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../../../components/verdant/ProtectedWorkspaceShell';
import NextStepsView, { type ChecklistItem } from '../../../../components/verdant/NextStepsView';
import type { DocumentMetadata } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth-context';
import { analyzeDocument, getAnalysis, getDocument } from '../../../../lib/api-client';
import type { AnalysisDocumentRecord } from '../../../../../../shared/types';

function NextStepsContent({ documentId }: { documentId: string }) {
  const { user, token, signOut } = useAuth();
  const [record, setRecord] = useState<AnalysisDocumentRecord | null>(null);
  const [documentMeta, setDocumentMeta] = useState<DocumentMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [completedItems, setCompletedItems] = useState<Record<string, boolean>>({});
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Preserve exact user- and document-scoped localStorage key
  const checklistKey = record
    ? `legalease:checklist:${record.userId}:${documentId}:${record.timestamp}`
    : null;

  useEffect(() => {
    try {
      setCompletedItems(
        checklistKey ? JSON.parse(localStorage.getItem(checklistKey) ?? '{}') : {},
      );
    } catch {
      setCompletedItems({});
    }
  }, [checklistKey]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const fetchRecord = useCallback(async () => {
    if (!user || !token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    getDocument(token, documentId)
      .then((meta) => {
        setDocumentMeta(meta);
      })
      .catch(() => {
        // Optional document metadata enrichment
      });

    try {
      const res = await getAnalysis(token, documentId);
      if (res.data) {
        setRecord(res.data);
      } else {
        const analyzeRes = await analyzeDocument(token, documentId);
        if (analyzeRes.data) {
          setRecord(analyzeRes.data);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [user, token, documentId]);

  useEffect(() => {
    fetchRecord();
  }, [fetchRecord]);

  const handleToggleItem = useCallback(
    (id: string) => {
      setCompletedItems((prev) => {
        const next = { ...prev, [id]: !prev[id] };
        try {
          if (checklistKey) {
            localStorage.setItem(checklistKey, JSON.stringify(next));
          }
        } catch {
          // Remains usable if browser storage is restricted
        }
        return next;
      });
    },
    [checklistKey],
  );

  const showCopyFeedback = useCallback((message: string) => {
    setCopyError(null);
    setCopiedFeedback(message);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedFeedback(null);
    }, 3000);
  }, []);

  const handleCopyText = useCallback(
    async (text: string, successMessage: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showCopyFeedback(successMessage);
      } catch {
        setCopiedFeedback(null);
        setCopyError('Clipboard unavailable in this browser. Select text manually to copy.');
      }
    },
    [showCopyFeedback],
  );

  const handleCopyChecklist = useCallback(
    (items: ChecklistItem[]) => {
      const docName = documentMeta?.filename || documentId;
      const lines = [
        `Next Steps Checklist — ${docName}`,
        ...items.map((item) => {
          const mark = completedItems[item.id] ? '[x]' : '[ ]';
          return `${mark} (${item.category}) ${item.title}`;
        }),
        record?.results?.disclaimer ||
          'For educational purposes only. This is not legal advice.',
      ];
      void handleCopyText(lines.join('\n'), 'Checklist copied to clipboard.');
    },
    [completedItems, documentId, documentMeta?.filename, handleCopyText, record?.results?.disclaimer],
  );

  const handleCopyQuestion = useCallback(
    (questionText: string) => {
      void handleCopyText(questionText, 'Attorney question copied to clipboard.');
    },
    [handleCopyText],
  );

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={signOut}
      currentPath={`/documents/${documentId}`}
    >
      <NextStepsView
        documentId={documentId}
        record={record}
        documentMeta={documentMeta}
        loading={loading}
        error={error}
        completedItems={completedItems}
        copiedFeedback={copiedFeedback}
        copyError={copyError}
        onToggleItem={handleToggleItem}
        onCopyChecklist={handleCopyChecklist}
        onCopyQuestion={handleCopyQuestion}
        onRetry={fetchRecord}
      />
    </ProtectedWorkspaceShell>
  );
}

export default function NextStepsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  return (
    <ProtectedRoute>
      <NextStepsContent documentId={resolvedParams.id} />
    </ProtectedRoute>
  );
}
