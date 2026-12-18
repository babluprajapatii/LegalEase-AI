import React from 'react';
import Link from 'next/link';

export function PublicFooter() {
  return (
    <footer className="ve-footer">
      <div className="ve-container ve-footer-inner">
        <p
          className="ve-label-lg"
          style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
        >
          LegalEase AI 2.0 &middot; Educational legal comprehension
        </p>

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
  );
}
