'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Preserves legacy `.app-layout` + `.site-footer` on un-migrated application routes
 * while letting Verdant Editorial routes (`/`, `/login`, `/dashboard`, `/upload`, `/documents`,
 * `/documents/[id]`, `/documents/[id]/next-steps`, `/compare`, `/settings`, `/sample-report`, `/privacy`, `/terms`, and `/history`) own
 * their `<main>`, shell landmarks, and `<footer>` without duplicate navigation or nested footers.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === '/';
  const isDocumentReportRoute = /^\/documents\/[^/]+$/.test(pathname);
  const isNextStepsRoute = /^\/documents\/[^/]+\/next-steps$/.test(pathname);
  const usesVerdantShell =
    isLanding ||
    pathname === '/login' ||
    pathname === '/dashboard' ||
    pathname === '/upload' ||
    pathname === '/documents' ||
    pathname === '/history' ||
    pathname === '/compare' ||
    pathname === '/settings' ||
    pathname === '/sample-report' ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    isDocumentReportRoute ||
    isNextStepsRoute;

  if (usesVerdantShell) {
    return (
      <>
        {children}
        <div id="sr-announcements" className="sr-only" aria-live="polite" aria-atomic="true" />
      </>
    );
  }

  return (
    <>
      <div className="app-layout" id="main-content" role="main">
        {children}
      </div>
      <footer className="site-footer">
        <Link href="/">&copy; {new Date().getFullYear()} LegalEase-AI</Link>
        <nav aria-label="Footer">
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms and conditions</Link>
        </nav>
      </footer>
      <div id="sr-announcements" className="sr-only" aria-live="polite" aria-atomic="true" />
    </>
  );
}
