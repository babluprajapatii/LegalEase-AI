'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AttentionBadge } from './AttentionBadge';
import { IconDocScanner, IconPause, IconPlay } from './VerdantIcons';

interface StoryboardStep {
  step: number;
  label: string;
  statusText: string;
  durationMs: number;
}

const STORYBOARD_STEPS: readonly StoryboardStep[] = [
  {
    step: 1,
    label: '1. Idle',
    statusText: 'Ready to inspect illustrative clause...',
    durationMs: 1100,
  },
  {
    step: 2,
    label: '2. Sweep',
    statusText: 'Scanning document sections...',
    durationMs: 1350,
  },
  {
    step: 3,
    label: '3. Highlight',
    statusText: 'Section 4.2 matched for notice obligations',
    durationMs: 1300,
  },
  {
    step: 4,
    label: '4. Marker',
    statusText: 'High attention deadline marker applied',
    durationMs: 1300,
  },
  {
    step: 5,
    label: '5. Explain',
    statusText: 'Plain-language summary prepared',
    durationMs: 1500,
  },
  {
    step: 6,
    label: '6. Citation',
    statusText: 'Citation grounded: Page 4 · Clause 4.2(b)',
    durationMs: 3600,
  },
];

const SEQUENCE_ORDER = [1, 2, 3, 4, 5, 6] as const;

export function HeroPaperStoryboard() {
  // Start cleanly in Step 6 so initial SSR/paint & static captures show complete legibility
  const [activeStep, setActiveStep] = useState<number>(6);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isPageVisible, setIsPageVisible] = useState<boolean>(true);
  const [isInViewport, setIsInViewport] = useState<boolean>(true);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsPageVisible(!document.hidden);
    };
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const node = stageRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          setIsInViewport(entries[0].isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const applyPreference = (matches: boolean) => {
      setReducedMotion(matches);
      if (matches) {
        setIsPlaying(false);
        setActiveStep(6);
      }
    };

    applyPreference(mediaQuery.matches);
    const onChange = (event: MediaQueryListEvent) => applyPreference(event.matches);
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!isPlaying || reducedMotion || !isPageVisible || !isInViewport) return;

    const currentMeta =
      STORYBOARD_STEPS.find((item) => item.step === activeStep) ?? STORYBOARD_STEPS[5];
    const currentIndex = SEQUENCE_ORDER.indexOf(
      activeStep as (typeof SEQUENCE_ORDER)[number]
    );
    const nextStep =
      SEQUENCE_ORDER[(currentIndex + 1) % SEQUENCE_ORDER.length];

    const timerId = window.setTimeout(() => {
      setActiveStep(nextStep);
    }, currentMeta.durationMs);

    return () => window.clearTimeout(timerId);
  }, [activeStep, isPlaying, reducedMotion, isPageVisible, isInViewport]);

  const handleSelectStep = (step: number) => {
    setIsPlaying(false);
    setActiveStep(step);
  };

  const handleTogglePlayback = () => {
    if (reducedMotion) return;
    setIsPlaying((prev) => {
      if (!prev && activeStep === 6) {
        setActiveStep(1);
      }
      return !prev;
    });
  };

  const isSweeping = activeStep === 2 && !reducedMotion;
  const showHighlight = activeStep >= 3;
  const showMarker = activeStep >= 4;
  const showExplain = activeStep >= 5;
  const showCitation = activeStep >= 6;
  const showStatusBar = activeStep >= 2;

  const activeStepMeta =
    STORYBOARD_STEPS.find((item) => item.step === activeStep) ?? STORYBOARD_STEPS[5];

  return (
    <div className="ve-hero-visual">
      <div
        ref={stageRef}
        className="ve-hero-stage"
        aria-label="Illustrative document comprehension demonstration"
      >
        {/* Back Sheet */}
        <div className="ve-hero-sheet-back" aria-hidden="true">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span
              className="ve-mono-sm"
              style={{ color: 'var(--ve-color-on-surface-muted)' }}
            >
              Exhibit B · Schedules
            </span>
            <span
              className="ve-mono-sm"
              style={{ color: 'var(--ve-color-on-surface-muted)' }}
            >
              p. 12
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', opacity: 0.4 }}>
            <div style={{ height: '8px', borderRadius: '4px', backgroundColor: 'var(--ve-color-border-decorative)', width: '75%' }} />
            <div style={{ height: '8px', borderRadius: '4px', backgroundColor: 'var(--ve-color-border-decorative)', width: '50%' }} />
          </div>
        </div>

        {/* Middle Sheet */}
        <div className="ve-hero-sheet-mid" aria-hidden="true">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span
              className="ve-mono-sm"
              style={{ color: 'var(--ve-color-on-surface-muted)' }}
            >
              Section 3 · Security Deposit
            </span>
            <span
              className="ve-mono-sm"
              style={{ color: 'var(--ve-color-on-surface-muted)' }}
            >
              p. 3
            </span>
          </div>
        </div>

        {/* Main Front Document Workspace */}
        <div className="ve-hero-sheet-main">
          <div className="ve-hero-doc-chrome">
            <div className="ve-hero-doc-meta">
              <IconDocScanner size={18} />
              <span
                className="ve-mono-sm ve-hero-doc-filename"
                style={{ color: 'var(--ve-color-on-surface-muted)' }}
              >
                Commercial_Lease_Sample.pdf
                <span className="ve-hide-mobile"> &middot; 14 pages</span>
              </span>
            </div>
            <span className="ve-pill-ai ve-mono-sm">ILLUSTRATIVE DEMO</span>
          </div>

          <div className="ve-scan-overlay">
            <div
              className={isSweeping ? 've-scan-beam is-sweeping' : 've-scan-beam'}
              aria-hidden="true"
            />

            <div className="ve-hero-workspace">
              {/* Clause Index Rail — left column on >=640px, compact strip below 640px */}
              <div className="ve-hero-rail" aria-label="Sample clause index">
                <span className="ve-mono-sm ve-hero-rail-title">
                  CLAUSE INDEX
                </span>
                <div className="ve-hero-rail-list">
                  <div className="ve-hero-rail-item">
                    <span className="ve-label-lg" style={{ fontSize: '12px', lineHeight: '16px' }}>
                      &sect; 2.1 Payment
                    </span>
                    <span
                      className="ve-mono-sm"
                      style={{ color: 'var(--ve-color-risk-low)' }}
                      aria-hidden="true"
                    >
                      &#9675;
                    </span>
                  </div>
                  <div
                    className={
                      showHighlight
                        ? 've-hero-rail-item is-active'
                        : 've-hero-rail-item'
                    }
                  >
                    <span
                      className="ve-label-lg"
                      style={{ fontSize: '12px', lineHeight: '16px', fontWeight: 600 }}
                    >
                      &sect; 4.2 Renewal
                    </span>
                    <span
                      className="ve-mono-sm"
                      style={{
                        color: showMarker
                          ? 'var(--ve-color-risk-high)'
                          : 'var(--ve-color-on-surface-muted)',
                        fontWeight: 700,
                      }}
                      aria-hidden="true"
                    >
                      {showMarker ? '▲' : '•'}
                    </span>
                  </div>
                  <div className="ve-hero-rail-item">
                    <span className="ve-label-lg" style={{ fontSize: '12px', lineHeight: '16px' }}>
                      &sect; 6.3 Early Exit
                    </span>
                    <span
                      className="ve-mono-sm"
                      style={{ color: 'var(--ve-color-risk-review)' }}
                      aria-hidden="true"
                    >
                      &#9651;
                    </span>
                  </div>
                </div>
              </div>

              {/* Document Page Surface */}
              <div className="ve-hero-page-content">
                <div className="ve-hero-context-line">
                  <p
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
                  >
                    Section 4.1 Premises &amp; Use
                  </p>
                  <p
                    className="ve-excerpt-md ve-hero-excerpt-clamp"
                    style={{ fontSize: '14px', lineHeight: '22px', margin: 0 }}
                  >
                    Tenant shall use the leased premises solely for general administrative and professional operations...
                  </p>
                </div>

                {/* Live AI Sweep Status Strip */}
                <div
                  className="ve-ai-status-bar"
                  role="status"
                  aria-live="polite"
                  style={{ opacity: showStatusBar ? 1 : 0.35 }}
                >
                  <span className="ve-label-lg" style={{ fontSize: '12px', lineHeight: '18px' }}>
                    {activeStepMeta.statusText}
                  </span>
                  <span className="ve-mono-sm ve-hide-mobile">SECTION 4.2</span>
                </div>

                {/* Inspected Clause */}
                <div
                  className={
                    showHighlight ? 've-clause-box is-highlighted' : 've-clause-box'
                  }
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      className="ve-mono-sm"
                      style={{ color: 'var(--ve-color-on-surface-muted)' }}
                    >
                      Section 4.2 &middot; Renewal &amp; Notice
                    </span>
                    <div
                      style={{
                        opacity: showMarker ? 1 : 0.18,
                        transition: 'opacity 180ms var(--ve-ease-out)',
                      }}
                    >
                      <AttentionBadge level="high" />
                    </div>
                  </div>

                  <p
                    className="ve-excerpt-md"
                    style={{ color: 'var(--ve-color-on-surface)', margin: 0 }}
                  >
                    &ldquo;This Agreement shall{' '}
                    <span
                      className={
                        showHighlight
                          ? 've-phrase-primary is-highlighted'
                          : 've-phrase-primary'
                      }
                    >
                      automatically renew for successive twelve-month terms
                    </span>{' '}
                    unless Tenant delivers{' '}
                    <span
                      className={
                        showHighlight
                          ? 've-phrase-bronze is-highlighted'
                          : 've-phrase-bronze'
                      }
                    >
                      written notice of non-renewal at least ninety (90) days
                    </span>{' '}
                    prior to expiration.&rdquo;
                  </p>
                </div>
              </div>
            </div>

            {/* Layered Explain + Citation Panels — fixed slots for zero CLS */}
            <div className="ve-hero-float-layer">
              <div
                className="ve-summary-panel"
                style={{
                  opacity: showExplain ? 1 : 0.28,
                  transform: showExplain ? 'translateY(0)' : 'translateY(4px)',
                }}
              >
                <span
                  className="ve-mono-sm"
                  style={{ color: 'var(--ve-color-on-ai-surface)' }}
                >
                  PLAIN-LANGUAGE SUMMARY
                </span>
                <p
                  className="ve-body-lg"
                  style={{
                    fontSize: '14px',
                    lineHeight: '22px',
                    color: 'var(--ve-color-on-surface)',
                    margin: 0,
                  }}
                >
                  You must send written cancellation at least 90 days early, or the contract locks in for another full year.
                </p>
              </div>

              <div
                className="ve-citation-card"
                style={{
                  opacity: showCitation ? 1 : 0.28,
                  transform: showCitation ? 'translateY(0)' : 'translateY(4px)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)' }}
                  >
                    SOURCE CITATION
                  </span>
                  <p
                    className="ve-label-lg"
                    style={{
                      color: 'var(--ve-color-on-surface)',
                      fontWeight: 600,
                      margin: 0,
                    }}
                  >
                    Page 4 &middot; Clause 4.2(b)
                  </p>
                </div>
                <p
                  className="ve-mono-sm"
                  style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
                >
                  Illustrative excerpt only
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Storyboard Controls + Reduced-Motion / Pause Control */}
      <div className="ve-storyboard-bar">
        <div
          className="ve-storyboard-buttons"
          role="group"
          aria-label="Document analysis storyboard stages"
        >
          {STORYBOARD_STEPS.map((item) => {
            const isSelected = activeStep === item.step;
            return (
              <button
                key={item.step}
                type="button"
                className={isSelected ? 've-story-btn is-active' : 've-story-btn'}
                aria-pressed={isSelected}
                onClick={() => handleSelectStep(item.step)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="ve-playback-btn"
          onClick={handleTogglePlayback}
          disabled={reducedMotion}
          aria-pressed={isPlaying}
          aria-label={
            reducedMotion
              ? 'Animation paused for reduced motion preference'
              : isPlaying
                ? 'Pause storyboard animation'
                : 'Play storyboard animation'
          }
        >
          {isPlaying && !reducedMotion ? (
            <>
              <IconPause size={13} />
              <span>Pause</span>
            </>
          ) : (
            <>
              <IconPlay size={13} />
              <span>{reducedMotion ? 'Reduced Motion' : 'Play'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
