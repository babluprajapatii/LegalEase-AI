'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import {
  IconArrowBack,
  IconGoogleBrand,
  IconSpinner,
  VerdantBrandMark,
} from '../../components/verdant/VerdantIcons';

function formatAuthError(err: unknown): string {
  if (!(err instanceof Error) || !err.message) {
    return 'Google sign-in was cancelled or interrupted. Please try again.';
  }
  const msg = err.message;
  if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
    return 'Google sign-in was cancelled before finishing. Please try again when ready.';
  }
  if (msg.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in window. Please allow popups for this site and retry.';
  }
  if (msg.includes('network-request-failed')) {
    return 'Network interruption while reaching Google authentication. Check your connection and retry.';
  }
  return msg;
}

/**
 * Verdant Editorial Sign-In page (/login).
 * Preserves existing Firebase Google Auth, redirect behavior for signed-in users,
 * and backend user upsert integration via useAuth().
 */
export default function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace('/dashboard');
    }
  }, [user, loading, router]);

  const handleSignIn = async () => {
    setError(null);
    setSigningIn(true);
    try {
      await signIn();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const isResolvingSession = loading || Boolean(user);
  const hasError = !isResolvingSession && !signingIn && Boolean(error);

  const buttonClass = signingIn
    ? 've-auth-btn ve-auth-btn--loading'
    : hasError
      ? 've-auth-btn ve-auth-btn--retry'
      : 've-auth-btn ve-auth-btn--default';

  return (
    <div className="ve-auth-page">
      {/* Minimal Top Bar */}
      <header className="ve-auth-header">
        <div className="ve-container ve-auth-header-inner">
          <Link
            href="/"
            className="ve-auth-back-link"
            aria-label="Back to LegalEase AI home"
          >
            <IconArrowBack size={18} />
            <span className="ve-auth-back-full">Back to LegalEase AI</span>
            <span className="ve-auth-back-short">Back</span>
          </Link>

          <div className="ve-auth-brand-static">
            <VerdantBrandMark size={24} />
            <span className="ve-brand-name">LegalEase AI</span>
          </div>
        </div>
      </header>

      {/* Centered Auth Card (Max 440px) */}
      <main id="main-content" className="ve-auth-main">
        <section aria-labelledby="auth-heading" className="ve-auth-card">
          <div className="ve-auth-card-header">
            <div className="ve-auth-eyebrow-row">
              <span className="ve-auth-dot" aria-hidden="true" />
              <span className="ve-mono-sm ve-auth-eyebrow">Sign In</span>
            </div>

            <h1 id="auth-heading" className="ve-headline-lg" style={{ margin: 0 }}>
              Welcome to LegalEase AI
            </h1>

            <p className="ve-body-lg ve-auth-subtitle" style={{ margin: 0 }}>
              Sign in with your Google account to upload documents and save educational comprehension reports. LegalEase AI is not an attorney and does not provide legal advice.
            </p>
          </div>

          {hasError && (
            <div className="ve-auth-error" role="alert">
              <div className="ve-label-lg ve-auth-error-title">
                <span className="ve-mono-sm" aria-hidden="true">
                  ▲
                </span>
                <span>Sign-in could not be completed</span>
              </div>
              <p className="ve-body-lg ve-auth-error-body" style={{ margin: 0 }}>
                {error}
              </p>
            </div>
          )}

          {isResolvingSession ? (
            <div className="ve-auth-resolving" role="status" aria-live="polite">
              <IconSpinner size={20} className="ve-auth-resolving-icon ve-auth-spinner" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
                <span
                  className="ve-label-lg"
                  style={{ color: 'var(--ve-color-on-ai-surface)', fontWeight: 600 }}
                >
                  {user ? 'Redirecting to dashboard…' : 'Checking session…'}
                </span>
                <span
                  className="ve-mono-sm"
                  style={{ color: 'var(--ve-color-on-surface-muted)' }}
                >
                  Signed-in users redirect to /dashboard
                </span>
              </div>
            </div>
          ) : (
            <button
              id="google-signin-btn"
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              aria-busy={signingIn}
              className={buttonClass}
            >
              {signingIn ? (
                <IconSpinner size={18} className="ve-auth-spinner" />
              ) : !hasError ? (
                <IconGoogleBrand size={18} />
              ) : null}
              <span>
                {signingIn
                  ? 'Connecting to Google…'
                  : hasError
                    ? 'Retry with Google'
                    : 'Continue with Google'}
              </span>
            </button>
          )}

          <p className="ve-mono-sm ve-auth-helper" style={{ margin: 0 }}>
            Signed-in accounts redirect automatically to /dashboard.
          </p>
        </section>
      </main>

      {/* Minimal Policy Footer */}
      <footer className="ve-footer">
        <div className="ve-container ve-footer-inner">
          <span
            className="ve-mono-sm"
            style={{ color: 'var(--ve-color-on-surface-muted)' }}
          >
            Educational legal comprehension &mdash; not legal advice
          </span>

          <nav className="ve-footer-links" aria-label="Legal links">
            <Link href="/privacy" className="ve-footer-link">
              Privacy Policy
            </Link>
            <Link href="/terms" className="ve-footer-link">
              Terms &amp; Conditions
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
