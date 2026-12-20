'use client';

import React, { use, useCallback, useEffect, useRef, useState } from 'react';
import ProtectedRoute from '../../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../../components/verdant/ProtectedWorkspaceShell';
import AnalysisReportView, { type ReportTab } from '../../../components/verdant/AnalysisReportView';
import type { ExplainTarget, ReportCitation } from '../../../components/verdant/ReportModals';
import type { DocumentMetadata } from '../../../lib/api';
import { useAuth } from '../../../lib/auth-context';
import {
  analyzeDocument,
  askQuestion,
  explainClause,
  getAnalysis,
  getDocument,
  getQASessions,
} from '../../../lib/api-client';
import type {
  AnalysisDocumentRecord,
  ExplainClauseOutput,
  QASessionRecord,
} from '../../../../../shared/types';

function AnalysisContent({ documentId }: { documentId: string }) {
  const { user, token, signOut } = useAuth();
  const [record, setRecord] = useState<AnalysisDocumentRecord | null>(null);
  const [documentMeta, setDocumentMeta] = useState<DocumentMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ReportTab>('summary');

  const [qaHistory, setQaHistory] = useState<QASessionRecord[]>([]);
  const [qaHistoryLoading, setQaHistoryLoading] = useState(true);
  const [qaHistoryError, setQaHistoryError] = useState<string | null>(null);
  const [qaQuestion, setQaQuestion] = useState('');
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [askingQA, setAskingQA] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const copyTimerRef = useRef<number | null>(null);

  const [explainTarget, setExplainTarget] = useState<ExplainTarget | null>(null);
  const [explainingClause, setExplainingClause] = useState<ExplainClauseOutput | null>(null);
  const [loadingExplain, setLoadingExplain] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const [selectedCitation, setSelectedCitation] = useState<ReportCitation | null>(null);

  const fetchRecord = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError('Not authenticated');
      return;
    }

    setLoading(true);
    setError(null);

    getDocument(token, documentId)
      .then((meta) => {
        setDocumentMeta(meta);
      })
      .catch(() => {
        // Optional metadata enrichment: report rendering relies on getAnalysis / analyzeDocument
      });

    try {
      try {
        const response = await getAnalysis(token, documentId);
        if (response.data) {
          setRecord(response.data);
          return;
        }
      } catch {
        // Existing analysis record absent; generate initial automated analysis
        setAnalyzing(true);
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
      setAnalyzing(false);
    }
  }, [token, documentId]);

  const fetchQAHistory = useCallback(async () => {
    if (!token) {
      setQaHistoryLoading(false);
      return;
    }
    setQaHistoryLoading(true);
    setQaHistoryError(null);
    try {
      const res = await getQASessions(token, documentId);
      if (res.data) {
        setQaHistory(res.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setQaHistoryError(msg);
    } finally {
      setQaHistoryLoading(false);
    }
  }, [token, documentId]);

  useEffect(() => {
    if (user && token) {
      fetchRecord();
      fetchQAHistory();
    }
  }, [user, token, fetchRecord, fetchQAHistory]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleAskQuestion = useCallback(
    async (event?: React.FormEvent, customQuestion?: string) => {
      if (event) event.preventDefault();
      const qText = (customQuestion ?? qaQuestion).trim();
      if (!qText || !token) return;

      try {
        setAskingQA(true);
        setQaError(null);
        setActionError(null);
        setLastFailedQuestion(null);
        const res = await askQuestion(token, documentId, qText);
        if (res.data) {
          setQaHistory((prev) => [res.data as QASessionRecord, ...prev]);
          if (!customQuestion) {
            setQaQuestion('');
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setLastFailedQuestion(qText);
        setQaError(`Q&A request failed: ${msg}`);
      } finally {
        setAskingQA(false);
      }
    },
    [token, documentId, qaQuestion],
  );

  const handleRetryQuestion = useCallback(() => {
    const retryTarget = lastFailedQuestion ?? qaQuestion.trim();
    if (retryTarget) {
      void handleAskQuestion(undefined, retryTarget);
    }
  }, [lastFailedQuestion, qaQuestion, handleAskQuestion]);

  const runExplainRequest = useCallback(
    async (target: ExplainTarget) => {
      if (!token) return;
      setLoadingExplain(true);
      setExplainError(null);
      setExplainingClause(null);

      try {
        const res = await explainClause(
          token,
          documentId,
          target.clauseName,
          target.originalText,
        );
        if (res.data) {
          setExplainingClause(res.data);
        } else {
          setExplainError('No explanation was returned for this clause.');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setExplainError(msg);
      } finally {
        setLoadingExplain(false);
      }
    },
    [token, documentId],
  );

  const handleExplainClauseClick = useCallback(
    (clauseName: string, originalText?: string) => {
      const target: ExplainTarget = { clauseName, originalText };
      setExplainTarget(target);
      void runExplainRequest(target);
    },
    [runExplainRequest],
  );

  const handleRetryExplain = useCallback(() => {
    if (explainTarget) {
      void runExplainRequest(explainTarget);
    }
  }, [explainTarget, runExplainRequest]);

  const handleCloseExplain = useCallback(() => {
    setExplainTarget(null);
    setExplainingClause(null);
    setExplainError(null);
    setLoadingExplain(false);
  }, []);

  const handleReanalyze = useCallback(async () => {
    if (!token) return;
    try {
      setAnalyzing(true);
      setActionError(null);
      const res = await analyzeDocument(token, documentId);
      if (res.data) {
        setRecord(res.data);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(`Re-analysis failed: ${msg}`);
    } finally {
      setAnalyzing(false);
    }
  }, [token, documentId]);

  const handleCopyReviewBrief = useCallback(async () => {
    if (!record?.results) return;
    const { results } = record;
    const brief = [
      results.summary,
      ...results.risks.map((risk) =>
        [risk.clauseName, risk.whyAttention, risk.suggestedQuestion].filter(Boolean).join('\n'),
      ),
      ...results.importantDates.map((item) => `${item.date}, ${item.description}`),
      results.disclaimer,
    ].join('\n\n');

    try {
      await navigator.clipboard.writeText(brief);
      setCopyState('copied');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopyState('idle');
      }, 3500);
    } catch {
      setCopyState('error');
    }
  }, [record]);

  const handleExportPrint = useCallback(() => {
    window.print();
  }, []);

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={signOut}
      currentPath={`/documents/${documentId}`}
    >
      <AnalysisReportView
        documentId={documentId}
        record={record}
        documentMeta={documentMeta}
        qaHistory={qaHistory}
        qaHistoryLoading={qaHistoryLoading}
        qaHistoryError={qaHistoryError}
        onRetryQAHistory={fetchQAHistory}
        loading={loading}
        analyzing={analyzing}
        error={error}
        actionError={actionError}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onRetryFetch={fetchRecord}
        onReanalyze={handleReanalyze}
        onDismissActionError={() => setActionError(null)}
        copyState={copyState}
        onCopyReviewBrief={handleCopyReviewBrief}
        onExportPrint={handleExportPrint}
        question={qaQuestion}
        askingQA={askingQA}
        qaError={qaError}
        onQuestionChange={setQaQuestion}
        onAskQuestion={(event) => handleAskQuestion(event)}
        onSelectSuggestedQuestion={(suggested) => handleAskQuestion(undefined, suggested)}
        onRetryQuestion={handleRetryQuestion}
        onDismissQAError={() => setQaError(null)}
        sourceCitation={selectedCitation}
        onOpenSource={setSelectedCitation}
        onCloseSource={() => setSelectedCitation(null)}
        explainTarget={explainTarget}
        explainingLoading={loadingExplain}
        explainError={explainError}
        explanation={explainingClause}
        onExplainClause={handleExplainClauseClick}
        onRetryExplain={handleRetryExplain}
        onCloseExplain={handleCloseExplain}
      />
    </ProtectedWorkspaceShell>
  );
}

export default function DocumentAnalysisPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  return (
    <ProtectedRoute>
      <AnalysisContent documentId={resolvedParams.id} />
    </ProtectedRoute>
  );
}
