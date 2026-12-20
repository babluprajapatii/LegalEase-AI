import React from 'react';
import Link from 'next/link';
import { PublicHeader } from './PublicHeader';
import { PublicFooter } from './PublicFooter';
import { IconArrowBack, IconArrowForward, IconInfoCircle } from './VerdantIcons';

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalDocumentViewProps {
  eyebrow?: string;
  title: string;
  subtitle: string;
  verbatimLabel: string;
  verbatimText: string;
  noticeTitle: string;
  noticeBody: string;
  sections: LegalSection[];
  crossLinkHref: string;
  crossLinkLabel: string;
  headerSlot?: React.ReactNode;
}

export default function LegalDocumentView({
  eyebrow = 'PUBLIC LEGAL DOCUMENT',
  title,
  subtitle,
  verbatimLabel,
  verbatimText,
  noticeTitle,
  noticeBody,
  sections,
  crossLinkHref,
  crossLinkLabel,
  headerSlot,
}: LegalDocumentViewProps) {
  return (
    <div className="ve-page">
      {headerSlot ?? <PublicHeader />}

      <main className="ve-legal-main" id="main-content">
        <article className="ve-legal-article" aria-labelledby="ve-legal-title">
          <header className="ve-legal-header">
            <div className="ve-compare-eyebrow-row">
              <span className="ve-dash-dot" aria-hidden="true" />
              <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
                {eyebrow}
              </span>
            </div>
            <h1 id="ve-legal-title" className="ve-headline-lg" style={{ margin: 0 }}>
              {title}
            </h1>
            <p className="ve-body-lg ve-dash-subtitle">{subtitle}</p>
          </header>

          {/* Educational / Review-Status Notice */}
          <aside aria-label={noticeTitle} className="ve-report-banner is-info">
            <div className="ve-report-banner-body">
              <IconInfoCircle size={18} />
              <div className="ve-report-banner-text">
                <p className="ve-label-lg">{noticeTitle}</p>
                <p className="ve-body-lg">{noticeBody}</p>
              </div>
            </div>
          </aside>

          {/* On-Page Section Navigation */}
          <nav aria-label="On this page" className="ve-legal-toc ve-print-hide">
            <span className="ve-mono-sm" style={{ color: 'var(--ve-color-on-surface-muted)' }}>
              ON THIS PAGE
            </span>
            <ul className="ve-legal-toc-list">
              <li>
                <a href="#existing-statement" className="ve-legal-toc-link">
                  Summary Statement
                </a>
              </li>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="ve-legal-toc-link">
                    {section.heading}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Legal Content */}
          <div className="ve-legal-body">
            <section
              id="existing-statement"
              aria-labelledby="existing-statement-heading"
              className="ve-legal-verbatim"
            >
              <span
                id="existing-statement-heading"
                className="ve-mono-sm"
                style={{ color: 'var(--ve-color-on-surface-muted)' }}
              >
                {verbatimLabel}
              </span>
              <p className="ve-body-lg" style={{ margin: 0 }}>
                {verbatimText}
              </p>
            </section>

            {sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-heading`}
                className="ve-legal-section"
              >
                <h2 id={`${section.id}-heading`} className="ve-headline-sm" style={{ margin: 0 }}>
                  {section.heading}
                </h2>
                {section.paragraphs.map((paragraph, index) => (
                  <p key={index} className="ve-body-lg" style={{ margin: 0 }}>
                    {paragraph}
                  </p>
                ))}
                {section.bullets && section.bullets.length > 0 ? (
                  <ul className="ve-settings-bullet-list">
                    {section.bullets.map((bullet, index) => (
                      <li key={index} className="ve-body-lg">
                        {bullet}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>

          <footer className="ve-legal-footer-nav ve-print-hide">
            <Link
              href="/"
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              <IconArrowBack size={16} />
              <span>Back to Home</span>
            </Link>
            <Link
              href={crossLinkHref}
              className="ve-btn ve-btn-secondary ve-label-lg ve-report-action-btn"
            >
              <span>{crossLinkLabel}</span>
              <IconArrowForward size={16} />
            </Link>
          </footer>
        </article>
      </main>

      <PublicFooter />
    </div>
  );
}
