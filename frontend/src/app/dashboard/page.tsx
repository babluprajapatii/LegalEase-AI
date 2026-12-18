'use client';

import { useCallback, useEffect, useState } from 'react';
import ProtectedRoute from '../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../components/verdant/ProtectedWorkspaceShell';
import DashboardView from '../../components/verdant/DashboardView';
import { useAuth } from '../../lib/auth-context';
import { listDocuments } from '../../lib/api-client';
import type { DocumentMetadata } from '../../lib/api';

function DashboardContent() {
  const { user, token, signOut } = useAuth();
  const [documents, setDocuments] = useState<DocumentMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'User';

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
          : 'Something went wrong while fetching your document list. Please retry.';
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
  }, []);

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={signOut}
      currentPath="/dashboard"
    >
      <DashboardView
        displayName={displayName}
        documents={documents}
        loading={loading}
        fetchError={fetchError}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onClearSearch={handleClearSearch}
        onRetry={fetchDocuments}
      />
    </ProtectedWorkspaceShell>
  );
}

/**
 * Protected user dashboard rendered in the Verdant Editorial workspace shell.
 * Enforces Firebase authentication via ProtectedRoute and fetches real user documents.
 */
export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  );
}
