'use client';

import React, { useCallback, useState } from 'react';
import ProtectedRoute from '../../components/ProtectedRoute';
import ProtectedWorkspaceShell from '../../components/verdant/ProtectedWorkspaceShell';
import SettingsView, {
  resolveProviderLabel,
  type SettingsProfile,
} from '../../components/verdant/SettingsView';
import { useAuth } from '../../lib/auth-context';
import { getUserToken } from '../../lib/firebase';

function SettingsContent() {
  const { user, loading, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [reloadingProfile, setReloadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const profile: SettingsProfile | null = user
    ? {
        name: user.displayName,
        email: user.email,
        photoURL: user.photoURL,
        providerLabel: resolveProviderLabel(
          (user.providerData || []).map((provider) => provider.providerId),
        ),
      }
    : null;

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not end your browser session. Please try again.';
      setSignOutError(msg);
    } finally {
      setSigningOut(false);
    }
  }, [signOut, signingOut]);

  const handleRetryProfile = useCallback(async () => {
    setReloadingProfile(true);
    setProfileError(null);
    try {
      const token = await getUserToken(true);
      if (!token && !user) {
        setProfileError('Unable to verify your active session. Please sign in again.');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to refresh account profile right now.';
      setProfileError(msg);
    } finally {
      setReloadingProfile(false);
    }
  }, [user]);

  return (
    <ProtectedWorkspaceShell
      userName={user?.displayName}
      userEmail={user?.email}
      onSignOut={handleSignOut}
      currentPath="/settings"
    >
      <SettingsView
        profile={profile}
        profileLoading={loading || reloadingProfile}
        profileError={profileError}
        signingOut={signingOut}
        signOutError={signOutError}
        onRetryProfile={handleRetryProfile}
        onSignOut={handleSignOut}
      />
    </ProtectedWorkspaceShell>
  );
}

export default function SettingsPage() {
  return (
    <ProtectedRoute>
      <SettingsContent />
    </ProtectedRoute>
  );
}
