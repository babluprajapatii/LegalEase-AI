'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import ProtectedRoute from '../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../components/verdant/ProtectedWorkspaceShell';
import DocumentsView from '../../components/verdant/DocumentsView';
import { useAuth } from '../../lib/auth-context';
import { listDocuments, deleteDocument } from '../../lib/api-client';
import type { DocumentMetadata } from '../../lib/api';
import type { FilterStatus } from '../../lib/document-filters';

function DocumentsContent() {
  const { user, token, signOut } = useAuth();
  const pathname = usePathname();
  const isHistoryRoute = pathname === '/history';

  const [documents, setDocuments] = useState<DocumentMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterStatus>('all');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteDocTarget, setDeleteDocTarget] = useState<DocumentMetadata | null>(null);
  const [deleteDialogError, setDeleteDialogError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const feedbackTimerRef = useRef<number | null>(null);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);

  const fetchDocuments = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setFetchError(null);
    try {
      const docs = await listDocuments(token);
      setDocuments(docs);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'We could not retrieve your document list right now. Check your connection and try again.';
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setFilter('all');
  }, []);

  const handleRequestDelete = useCallback(
    (doc: DocumentMetadata, triggerEl?: HTMLElement | null) => {
      deleteTriggerRef.current = triggerEl || null;
      setDeleteDialogError(null);
      setDeleteError(null);
      setDeleteDocTarget(doc);
    },
    [],
  );

  const handleCancelDelete = useCallback(() => {
    if (deleting) return;
    if (deleteDocTarget && deleteDialogError) {
      setDeleteError(deleteDialogError);
    }
    setDeleteDocTarget(null);
    setDeleteDialogError(null);
    const trigger = deleteTriggerRef.current;
    if (trigger && document.contains(trigger)) {
      window.requestAnimationFrame(() => trigger.focus());
    }
  }, [deleting, deleteDocTarget, deleteDialogError]);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteDocTarget) return;
    if (!token) {
      setDeleteDialogError('Your session has expired. Please sign in again before deleting.');
      return;
    }

    try {
      setDeleting(true);
      setDeleteDialogError(null);
      setDeleteError(null);
      await deleteDocument(token, deleteDocTarget.id);
      const removedName = deleteDocTarget.filename;
      const removedId = deleteDocTarget.id;
      setDocuments((prev) => prev.filter((doc) => doc.id !== removedId));
      setDeleteDocTarget(null);
      setFeedback(`Successfully deleted “${removedName}”.`);
      window.requestAnimationFrame(() => {
        document.getElementById('all-documents-search')?.focus();
      });
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 5000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setDeleteDialogError(`Failed to delete “${deleteDocTarget.filename}”: ${msg}`);
    } finally {
      setDeleting(false);
    }
  }, [deleteDocTarget, token]);

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={signOut}
      currentPath={isHistoryRoute ? '/history' : '/documents'}
    >
      <DocumentsView
        documents={documents}
        loading={loading}
        fetchError={fetchError}
        searchQuery={searchQuery}
        filter={filter}
        feedback={feedback}
        deleteError={deleteError}
        deleteDocTarget={deleteDocTarget}
        deleteDialogError={deleteDialogError}
        deleting={deleting}
        isHistoryRoute={isHistoryRoute}
        onSearchChange={setSearchQuery}
        onFilterChange={setFilter}
        onClearFilters={handleClearFilters}
        onRetry={fetchDocuments}
        onDismissFeedback={() => setFeedback(null)}
        onDismissDeleteError={() => setDeleteError(null)}
        onRequestDelete={handleRequestDelete}
        onCancelDelete={handleCancelDelete}
        onConfirmDelete={handleConfirmDelete}
      />
    </ProtectedWorkspaceShell>
  );
}

/**
 * Protected Document Library & History route rendered in the Verdant Editorial shell.
 * Enforces Firebase authentication via ProtectedRoute and preserves real filtering and delete confirmation.
 */
export default function DocumentsPage() {
  return (
    <ProtectedRoute>
      <DocumentsContent />
    </ProtectedRoute>
  );
}
