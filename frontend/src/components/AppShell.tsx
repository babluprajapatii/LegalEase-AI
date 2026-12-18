'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Preserves legacy `.app-layout` + `.site-footer` on all existing application routes
 * while letting the `/` public landing page own its Verdant Editorial `<main>` and `<footer>`
 * without duplicate landmarks or nested footers.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === '/';

  if (isLanding) {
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
