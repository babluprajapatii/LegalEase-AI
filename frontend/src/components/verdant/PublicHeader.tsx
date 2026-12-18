'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth-context';
import { VerdantBrandMark } from './VerdantIcons';

export function PublicHeader() {
  const { user, loading } = useAuth();
  const isAuthenticated = !loading && Boolean(user);

  return (
    <header className="ve-header">
      <div className="ve-container ve-header-inner">
        <Link href="/" className="ve-brand-link" aria-label="LegalEase AI home">
          <VerdantBrandMark size={24} />
          <span className="ve-brand-name">LegalEase AI</span>
        </Link>

        <nav className="ve-nav" aria-label="Primary navigation">
          <Link href="/sample-report" className="ve-nav-link">
            View a Sample Report
          </Link>
          <Link
            href={isAuthenticated ? '/dashboard' : '/login'}
            className="ve-btn ve-btn-nav ve-btn-primary"
          >
            {isAuthenticated ? 'Dashboard' : 'Sign In'}
          </Link>
        </nav>
      </div>
    </header>
  );
}
