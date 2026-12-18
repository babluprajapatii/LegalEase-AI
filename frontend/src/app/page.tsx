import React from 'react';
import Link from 'next/link';
import { AttentionBadge } from '../components/verdant/AttentionBadge';
import { HeroPaperStoryboard } from '../components/verdant/HeroPaperStoryboard';
import { HeroUploadCta } from '../components/verdant/HeroUploadCta';
import { HowItWorksWalkthrough } from '../components/verdant/HowItWorksWalkthrough';
import { PublicFooter } from '../components/verdant/PublicFooter';
import { PublicHeader } from '../components/verdant/PublicHeader';
import { IconVerifiedSeal } from '../components/verdant/VerdantIcons';

interface CapabilityItem {
  title: string;
  description: string;
  snippet: string;
  marker?: 'high' | 'review' | 'low';
  tagLabel?: string;
}

const CAPABILITIES: readonly CapabilityItem[] = [
  {
    title: 'Inspect clauses',
    description:
      'Break dense agreements into indexed sections with plain-language explanations paired alongside original excerpts.',
    snippet:
      'Illustrative · Section 2.1 Monthly Fee → Recurring charges, due date, and grace window.',
    marker: 'low',
  },
  {
    title: 'Obligations & deadlines',
    description:
      'Surface recurring duties, cancellation windows, and renewal deadlines clearly in one structured review view.',
    snippet:
      'Illustrative · Due 90 days before expiration → Written non-renewal notice deadline.',
    marker: 'high',
  },
  {
    title: 'Compare versions',
    description:
      'Place two drafts side by side to inspect revised notice periods, payment terms, and clause wording changes.',
    snippet:
      'Illustrative · Original: 60 days notice → Revised: 30 days prior written notice.',
    marker: 'review',
  },
  {
    title: 'Prepare attorney questions',
    description:
      'Organize interactive next-step checklists, copyable review briefs, and targeted questions before speaking with counsel.',
    snippet:
      'Illustrative · Counsel question: Can automatic renewal convert to month-to-month?',
    tagLabel: 'COUNSEL PREP',
  },
];

export default function HomePage() {
  return (
    <div className="ve-landing">
      <PublicHeader />

      <main id="main-content" style={{ flex: 1 }}>
        {/* Hero Section */}
        <section className="ve-hero-section" aria-labelledby="hero-heading">
          <div className="ve-container ve-hero-grid">
            <div className="ve-hero-copy">
              <h1 id="hero-heading" className="ve-display-hero" style={{ margin: 0 }}>
                Understand before you sign.
              </h1>

              <p
                className="ve-body-lg ve-hero-copy-sub"
                style={{ margin: 0 }}
              >
                Upload contracts, leases, or agreements to read structured plain-language explanations, review-attention markers, deadlines, and grounded source citations.
              </p>

              <div className="ve-hero-actions">
                <HeroUploadCta />
                <Link
                  href="/sample-report"
                  className="ve-btn ve-btn-cta ve-btn-secondary"
                >
                  View a Sample Report
                </Link>
              </div>

              <p className="ve-mono-sm ve-hero-disclaimer" style={{ margin: 0 }}>
                Educational document comprehension &middot; Not legal advice &middot; Sign in required to upload
              </p>
            </div>

            <HeroPaperStoryboard />
          </div>
        </section>

        {/* How It Works Walkthrough */}
        <HowItWorksWalkthrough />

        {/* Capabilities Showcase */}
        <section className="ve-features-section" aria-labelledby="capabilities-heading">
          <div className="ve-container ve-section-inner">
            <div className="ve-section-header">
              <h2
                id="capabilities-heading"
                className="ve-headline-lg"
                style={{ margin: 0 }}
              >
                Built for careful reading, not guesswork
              </h2>
              <p
                className="ve-body-lg"
                style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
              >
                Existing comprehension tools presented clearly with attention markers anchored to original clauses. Snippets below are illustrative examples.
              </p>
            </div>

            <div className="ve-features-grid">
              {CAPABILITIES.map((item) => (
                <article key={item.title} className="ve-feature-card">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <h3 className="ve-headline-sm" style={{ margin: 0 }}>
                        {item.title}
                      </h3>
                      {item.marker ? (
                        <AttentionBadge level={item.marker} />
                      ) : item.tagLabel ? (
                        <span className="ve-pill-ai ve-mono-sm">{item.tagLabel}</span>
                      ) : null}
                    </div>
                    <p
                      className="ve-body-lg"
                      style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
                    >
                      {item.description}
                    </p>
                  </div>

                  <div className="ve-feature-snippet">{item.snippet}</div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy & Educational Disclaimers */}
        <section className="ve-trust-section" aria-labelledby="trust-heading">
          <div className="ve-container">
            <h2 id="trust-heading" className="sr-only">
              Privacy and educational disclaimers
            </h2>

            <div className="ve-trust-grid">
              <div className="ve-trust-card ve-trust-card-privacy">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    color: 'var(--ve-color-primary)',
                  }}
                >
                  <IconVerifiedSeal size={16} />
                  <span className="ve-mono-sm">ACCOUNT PRIVACY &amp; STORAGE</span>
                </div>

                <h3 className="ve-headline-sm" style={{ margin: 0 }}>
                  Privacy &amp; Document Handling
                </h3>

                <p
                  className="ve-body-lg"
                  style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
                >
                  Google Sign-In is required before uploading documents (PDF, DOCX, or TXT, up to 10 MB). Uploaded files remain scoped to your account, and review briefs are printed or copied only when you choose.
                </p>

                <div style={{ paddingTop: '8px' }}>
                  <Link href="/privacy" className="ve-label-lg ve-inline-link">
                    Read Privacy Policy &rarr;
                  </Link>
                </div>
              </div>

              <div className="ve-trust-card ve-trust-card-disclaimer">
                <span
                  className="ve-mono-sm"
                  style={{ color: 'var(--ve-color-on-ai-surface)' }}
                >
                  EDUCATIONAL USE &middot; NOT LEGAL ADVICE
                </span>

                <h3 className="ve-headline-sm" style={{ margin: 0 }}>
                  Educational Disclaimer
                </h3>

                <p
                  className="ve-body-lg"
                  style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
                >
                  LegalEase AI assists with reading comprehension only and does not replace a licensed attorney. Attention markers (▲ High, △ Review, ○ Low) help prioritize clauses to read carefully and are not legal safety guarantees. When live AI analysis is unavailable, rule-based fallback output is clearly labeled rather than shown as live AI.
                </p>

                <div style={{ paddingTop: '8px' }}>
                  <Link href="/terms" className="ve-label-lg ve-inline-link">
                    Read Terms &amp; Conditions &rarr;
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
