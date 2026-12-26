'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  IconAlertFlag,
  IconArrowForward,
  IconFolderOpen,
  IconInfoCircle,
  IconLockShield,
  IconLogout,
  IconRefresh,
  IconSpinner,
  IconUserCircle,
  IconVerifiedSeal,
} from './VerdantIcons';

export interface SettingsProfile {
  name?: string | null;
  email?: string | null;
  photoURL?: string | null;
  providerLabel: string;
}

export interface SettingsViewProps {
  profile: SettingsProfile | null;
  profileLoading: boolean;
  profileError: string | null;
  signingOut: boolean;
  signOutError: string | null;
  onRetryProfile: () => void;
  onSignOut: () => void;
}

export function resolveProviderLabel(providerIds: string[]): string {
  if (providerIds.includes('google.com')) {
    return 'Google Sign-In';
  }
  if (providerIds.length > 0) {
    return 'Firebase Authentication';
  }
  return 'Authenticated Session';
}

export default function SettingsView({
  profile,
  profileLoading,
  profileError,
  signingOut,
  signOutError,
  onRetryProfile,
  onSignOut,
}: SettingsViewProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const hasName = Boolean(profile?.name && profile.name.trim().length > 0);
  const hasEmail = Boolean(profile?.email && profile.email.trim().length > 0);
  const isMissingProfileDetails = Boolean(profile && (!hasName || !hasEmail));

  const displayName = hasName
    ? (profile?.name as string).trim()
    : hasEmail
      ? (profile?.email as string).split('@')[0]
      : 'Name not provided';
  const displayEmail = hasEmail ? (profile?.email as string).trim() : 'Email unavailable';
  const avatarInitial = displayName.charAt(0).toUpperCase() || 'U';
  const showAvatarImg = Boolean(profile?.photoURL && !avatarFailed);

  return (
    <div className="ve-settings-root">
      {/* Masthead */}
      <header className="ve-compare-masthead">
        <div className="ve-compare-masthead-copy">
          <div className="ve-compare-eyebrow-row">
            <span className="ve-dash-dot" aria-hidden="true" />
            <span className="ve-mono-sm ve-report-eyebrow">ACCOUNT &amp; WORKSPACE SETTINGS</span>
          </div>
          <h1 className="ve-headline-lg" style={{ margin: 0 }}>
            Settings
          </h1>
          <p className="ve-body-lg ve-dash-subtitle">
            Account details, AI limitations, privacy disclosures, and session controls.
          </p>
        </div>
      </header>

      {/* 1. Profile Loading State */}
      {profileLoading ? (
        <section
          role="status"
          aria-busy="true"
          aria-label="Loading account details"
          className="ve-report-card"
        >
          <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-ai-surface)' }}>
            LOADING ACCOUNT DETAILS…
          </span>
          <div className="ve-skel-box ve-skel-line-lg" style={{ width: '58%' }} />
          <div className="ve-skel-box ve-skel-line-sm" style={{ width: '40%' }} />
        </section>
      ) : null}

      {/* 2. Profile Fetch Error + Retry */}
      {!profileLoading && profileError ? (
        <section role="alert" className="ve-dash-state-card">
          <div className="ve-dialog-icon" aria-hidden="true">
            <span className="ve-mono-sm">▲</span>
          </div>
          <h2 className="ve-headline-sm">Could not load account profile</h2>
          <p className="ve-body-lg">{profileError}</p>
          <button
            type="button"
            onClick={onRetryProfile}
            className="ve-btn ve-btn-primary ve-label-lg ve-report-action-btn"
          >
            <IconRefresh size={16} />
            <span>Retry</span>
          </button>
        </section>
      ) : null}

      {/* 3. Account & Sign-In Card */}
      {!profileLoading && !profileError ? (
        <section aria-labelledby="ve-settings-account-heading" className="ve-report-card">
          <div className="ve-report-section-head">
            <div className="ve-settings-profile-row">
              <div className="ve-settings-avatar" aria-hidden="true">
                {showAvatarImg ? (
                  <img
                    src={profile?.photoURL as string}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <span>{avatarInitial}</span>
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <h2
                  id="ve-settings-account-heading"
                  className="ve-headline-sm ve-report-section-title"
                >
                  Account &amp; Sign-In
                </h2>
                <p className="ve-label-lg ve-finding-why" style={{ margin: '2px 0 0' }}>
                  Managed through your connected authentication provider.
                </p>
              </div>
            </div>

            <span className="ve-report-meta-chip ve-mono-sm">READ-ONLY</span>
          </div>

          {isMissingProfileDetails ? (
            <div role="status" className="ve-report-banner is-warning">
              <div className="ve-report-banner-body">
                <IconInfoCircle size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">Partial account metadata</p>
                  <p className="ve-body-lg">
                    Some Google profile fields (display name or email) were not present in this
                    session token.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <dl className="ve-settings-dl">
            <div className="ve-settings-dl-item">
              <dt className="ve-mono-sm">ACCOUNT NAME</dt>
              <dd className="ve-body-lg" style={{ fontWeight: 500 }}>
                {displayName}
              </dd>
            </div>
            <div className="ve-settings-dl-item">
              <dt className="ve-mono-sm">EMAIL ADDRESS</dt>
              <dd className="ve-body-lg">{displayEmail}</dd>
            </div>
            <div className="ve-settings-dl-item">
              <dt className="ve-mono-sm">SIGN-IN METHOD</dt>
              <dd className="ve-body-lg">
                <span className="ve-status-pill ve-status-pill--complete ve-label-lg">
                  <IconVerifiedSeal size={15} />
                  <span>{profile?.providerLabel || 'Authenticated Session'}</span>
                </span>
              </dd>
            </div>
          </dl>

          {signOutError ? (
            <div role="alert" className="ve-report-banner is-danger">
              <div className="ve-report-banner-body">
                <IconAlertFlag size={18} />
                <div className="ve-report-banner-text">
                  <p className="ve-label-lg">▲ Unable to sign out</p>
                  <p className="ve-body-lg">{signOutError}</p>
                </div>
              </div>
            </div>
          ) : null}

          <div className="ve-settings-signout-bar">
            <div style={{ minWidth: 0 }}>
              <p className="ve-label-lg ve-finding-why" style={{ margin: 0 }}>
                Signing out ends your current browser session without deleting stored documents.
              </p>
              {signingOut ? (
                <p
                  role="status"
                  className="ve-mono-sm"
                  style={{ color: 'var(--ve-color-on-ai-surface)', margin: '4px 0 0' }}
                >
                  ○ Ending browser session…
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onSignOut}
              disabled={signingOut}
              aria-busy={signingOut}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              {signingOut ? (
                <>
                  <IconSpinner size={16} className="ve-auth-spinner" />
                  <span>Signing out…</span>
                </>
              ) : (
                <>
                  <IconLogout size={16} />
                  <span>{signOutError ? 'Retry Sign Out' : 'Sign out'}</span>
                </>
              )}
            </button>
          </div>
        </section>
      ) : null}

      {/* 4. AI Limitations & Privacy Grid */}
      <div className="ve-settings-two-col">
        <section aria-labelledby="ve-settings-ai-heading" className="ve-report-card">
          <div className="ve-report-section-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
                <IconInfoCircle size={18} />
              </div>
              <h2 id="ve-settings-ai-heading" className="ve-headline-sm ve-report-section-title">
                AI Limitations
              </h2>
            </div>
            <span className="ve-pill-ai ve-mono-sm">EDUCATIONAL ONLY</span>
          </div>

          <p className="ve-body-lg ve-finding-copy">
            LegalEase AI is an educational, document-grounded comprehension aid. It is not an
            attorney and does not provide legal advice. By default, analysis uses built-in
            deterministic fallback rules; local Ollama inference is optional and cloud auth/storage
            remain online services.
          </p>

          <ul className="ve-settings-bullet-list">
            <li className="ve-settings-bullet-item ve-label-lg">
              <IconVerifiedSeal size={16} />
              <span>
                Summaries and Q&amp;A responses are restricted to extracted text from your uploaded
                documents.
              </span>
            </li>
            <li className="ve-settings-bullet-item ve-label-lg">
              <IconAlertFlag size={16} />
              <span>
                Automated attention indicators are not safety guarantees and can miss context outside
                extracted files.
              </span>
            </li>
            <li className="ve-settings-bullet-item ve-label-lg">
              <IconUserCircle size={16} />
              <span>
                Consult a qualified attorney before signing agreements or acting on legal matters.
              </span>
            </li>
          </ul>
        </section>

        <section aria-labelledby="ve-settings-privacy-heading" className="ve-report-card">
          <div className="ve-report-section-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="ve-dash-action-icon is-secondary" aria-hidden="true">
                <IconLockShield size={18} />
              </div>
              <h2
                id="ve-settings-privacy-heading"
                className="ve-headline-sm ve-report-section-title"
              >
                Privacy &amp; Security
              </h2>
            </div>
            <span className="ve-report-meta-chip ve-mono-sm">PRIVATE WORKSPACE</span>
          </div>

          <p className="ve-body-lg ve-finding-copy">
            Original uploaded files are processed temporarily in server memory and discarded. Only
            AES-256-GCM encrypted extracted text and report metadata are stored in your private
            Firebase workspace unless optional Cloud Storage mode is explicitly enabled.
          </p>

          <ul className="ve-settings-bullet-list">
            <li className="ve-settings-bullet-item ve-label-lg">
              <IconLockShield size={16} />
              <span>
                Access is restricted by Firebase authentication and document ownership checks.
              </span>
            </li>
            <li className="ve-settings-bullet-item ve-label-lg">
              <IconInfoCircle size={16} />
              <span>
                Review our data handling disclosures and educational terms before uploading files.
              </span>
            </li>
          </ul>

          <div className="ve-settings-card-footer">
            <Link href="/privacy" className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn">
              <span>Privacy Policy</span>
              <IconArrowForward size={15} />
            </Link>
            <Link href="/terms" className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn">
              <span>Terms and Conditions</span>
              <IconArrowForward size={15} />
            </Link>
          </div>
        </section>
      </div>

      {/* 5. Account Deletion & Data Management (Explicitly Unavailable) */}
      <section aria-labelledby="ve-settings-deletion-heading" className="ve-report-card">
        <div className="ve-report-section-head">
          <div>
            <h2 id="ve-settings-deletion-heading" className="ve-headline-sm ve-report-section-title">
              Data Management &amp; Account Deletion
            </h2>
            <p className="ve-label-lg ve-finding-why" style={{ margin: '2px 0 0' }}>
              Manage individual documents or review account deletion availability.
            </p>
          </div>
          <span className="ve-status-pill ve-status-pill--progress ve-mono-sm">△ Unavailable</span>
        </div>

        <div className="ve-report-banner is-warning">
          <div className="ve-report-banner-body">
            <IconAlertFlag size={18} />
            <div className="ve-report-banner-text">
              <p className="ve-label-lg">
                △ Self-service full-account deletion is unavailable in Settings
              </p>
              <p className="ve-body-lg">
                Signing out ends your browser session without deleting stored documents or analyses.
                To permanently remove individual uploaded documents, analyses, and Q&amp;A records,
                manage them in Documents.
              </p>
            </div>
          </div>
        </div>

        <div>
          <Link href="/documents" className="ve-btn ve-btn-secondary ve-label-lg ve-report-inline-btn">
            <IconFolderOpen size={16} />
            <span>Manage Documents</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
