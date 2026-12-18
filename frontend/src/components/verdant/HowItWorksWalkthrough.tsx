'use client';

import React, { useRef, useState } from 'react';
import { AttentionBadge } from './AttentionBadge';
import {
  IconAnalyzeSearch,
  IconCompareArrows,
  IconForumQA,
  IconUploadFile,
} from './VerdantIcons';

interface WorkflowStep {
  id: 'upload' | 'analyze' | 'compare' | 'qa';
  tabLabel: string;
  monoBadge: string;
  title: string;
  description: string;
}

const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  {
    id: 'upload',
    tabLabel: '1. Upload',
    monoBadge: 'PDF, DOCX, TXT · MAX 10 MB',
    title: 'Upload your contract safely',
    description:
      'Sign in and upload agreements up to 10 MB into your protected document library. Original text is extracted cleanly for structured inspection.',
  },
  {
    id: 'analyze',
    tabLabel: '2. Analyze',
    monoBadge: 'SOURCE-GROUNDED REVIEW',
    title: 'Inspect clauses with source links',
    description:
      'Review plain-language summaries, obligations, and deadlines paired with ▲ High, △ Review, and ○ Low attention reading markers.',
  },
  {
    id: 'compare',
    tabLabel: '3. Compare',
    monoBadge: 'SIDE-BY-SIDE DIFF',
    title: 'Spot changes between versions',
    description:
      'Compare two drafts of an agreement side by side to review revised notice periods, payment obligations, and clause updates.',
  },
  {
    id: 'qa',
    tabLabel: '4. Ask Questions',
    monoBadge: 'GROUNDED IN DOCUMENT',
    title: 'Ask focused follow-up questions',
    description:
      'Ask questions tied to the uploaded wording and organize next-step checklists and attorney consultation questions before signing.',
  },
];

export function HowItWorksWalkthrough() {
  const [activeId, setActiveId] = useState<WorkflowStep['id']>('upload');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeIndex = WORKFLOW_STEPS.findIndex((item) => item.id === activeId);
  const currentStep = WORKFLOW_STEPS[activeIndex] ?? WORKFLOW_STEPS[0];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIdx = (idx + 1) % WORKFLOW_STEPS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + WORKFLOW_STEPS.length) % WORKFLOW_STEPS.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = WORKFLOW_STEPS.length - 1;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const targetStep = WORKFLOW_STEPS[nextIdx];
      setActiveId(targetStep.id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section
      id="how-it-works"
      className="ve-how-section"
      aria-labelledby="how-heading"
    >
      <div className="ve-container ve-section-inner">
        <div className="ve-section-header">
          <h2 id="how-heading" className="ve-headline-lg" style={{ margin: 0 }}>
            How it works
          </h2>
          <p
            className="ve-body-lg"
            style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
          >
            Select a stage to preview how one uploaded agreement moves from extraction to grounded answers.
          </p>
        </div>

        <div
          className="ve-tablist"
          role="tablist"
          aria-label="How LegalEase AI works"
        >
          {WORKFLOW_STEPS.map((step, index) => {
            const isSelected = step.id === activeId;
            return (
              <button
                key={step.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`how-tab-${step.id}`}
                aria-selected={isSelected}
                aria-controls={`how-panel-${step.id}`}
                tabIndex={isSelected ? 0 : -1}
                className={isSelected ? 've-tab is-active' : 've-tab'}
                onClick={() => setActiveId(step.id)}
                onKeyDown={(event) => handleKeyDown(event, index)}
              >
                <span>{step.tabLabel}</span>
                {step.id === 'upload' && <IconUploadFile size={17} />}
                {step.id === 'analyze' && <IconAnalyzeSearch size={17} />}
                {step.id === 'compare' && <IconCompareArrows size={17} />}
                {step.id === 'qa' && <IconForumQA size={17} />}
              </button>
            );
          })}
        </div>

        <div
          className="ve-tabpanel"
          role="tabpanel"
          id={`how-panel-${currentStep.id}`}
          aria-labelledby={`how-tab-${currentStep.id}`}
        >
          <div key={currentStep.id} className="ve-panel-stage">
            {/* Left Copy Column */}
            <div className="ve-panel-copy">
              <span
                className="ve-mono-sm"
                style={{ color: 'var(--ve-color-on-ai-surface)' }}
              >
                {currentStep.monoBadge}
              </span>
              <h3 className="ve-headline-sm" style={{ margin: 0 }}>
                {currentStep.title}
              </h3>
              <p
                className="ve-body-lg"
                style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
              >
                {currentStep.description}
              </p>
              <div>
                <span className="ve-pill-ai ve-mono-sm">
                  ILLUSTRATIVE WALKTHROUGH
                </span>
              </div>
            </div>

            {/* Right Interactive Product Frame */}
            {currentStep.id === 'upload' && (
              <div className="ve-panel-frame">
                <div
                  style={{
                    borderRadius: 'var(--ve-radius-control)',
                    border: '1.5px dashed var(--ve-color-border-control)',
                    backgroundColor: 'var(--ve-color-background)',
                    padding: '24px',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <span style={{ color: 'var(--ve-color-primary)' }}>
                    <IconUploadFile size={28} />
                  </span>
                  <p className="ve-label-lg" style={{ fontWeight: 600, margin: 0 }}>
                    Select a PDF, DOCX, or TXT agreement
                  </p>
                  <p
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)', margin: 0 }}
                  >
                    Vendor_MSA_Draft_v2.docx &middot; 2.4 MB &middot; Max 10 MB
                  </p>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)' }}
                  >
                    STATUS: READY FOR EXTRACTION
                  </span>
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-ai-surface)' }}
                  >
                    ACCOUNT REQUIRED TO UPLOAD
                  </span>
                </div>
              </div>
            )}

            {currentStep.id === 'analyze' && (
              <div className="ve-panel-frame">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)' }}
                  >
                    &sect; 9.1 LIMITATION OF LIABILITY
                  </span>
                  <AttentionBadge level="review" />
                </div>
                <p
                  className="ve-excerpt-md"
                  style={{ color: 'var(--ve-color-on-surface)', margin: 0 }}
                >
                  &ldquo;Vendor&apos;s aggregate liability shall not exceed total fees paid during the preceding six (6) months.&rdquo;
                </p>
                <div
                  style={{
                    borderRadius: 'var(--ve-radius-control)',
                    backgroundColor: 'var(--ve-color-ai-surface)',
                    padding: '12px 16px',
                  }}
                >
                  <p
                    className="ve-label-lg"
                    style={{
                      color: 'var(--ve-color-on-ai-surface)',
                      margin: 0,
                    }}
                  >
                    Plain language: Vendor caps maximum reimbursement at your last six months of payments.
                  </p>
                </div>
              </div>
            )}

            {currentStep.id === 'compare' && (
              <div className="ve-compare-grid">
                <div className="ve-compare-card">
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)' }}
                  >
                    ORIGINAL DRAFT
                  </span>
                  <p className="ve-label-lg" style={{ fontWeight: 600, margin: 0 }}>
                    Termination Notice
                  </p>
                  <p
                    className="ve-excerpt-md"
                    style={{ fontSize: '15px', lineHeight: '24px', margin: 0 }}
                  >
                    Either party may terminate with{' '}
                    <span
                      style={{
                        backgroundColor: 'var(--ve-color-risk-high-surface)',
                        color: 'var(--ve-color-risk-high)',
                        paddingInline: '4px',
                        borderRadius: '4px',
                      }}
                    >
                      60 days
                    </span>{' '}
                    prior written notice.
                  </p>
                </div>

                <div className="ve-compare-card ve-compare-card-revised">
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-ai-surface)' }}
                  >
                    REVISED DRAFT
                  </span>
                  <p className="ve-label-lg" style={{ fontWeight: 600, margin: 0 }}>
                    Termination Notice
                  </p>
                  <p
                    className="ve-excerpt-md"
                    style={{ fontSize: '15px', lineHeight: '24px', margin: 0 }}
                  >
                    Either party may terminate with{' '}
                    <span
                      style={{
                        backgroundColor: 'var(--ve-color-ai-surface)',
                        color: 'var(--ve-color-on-ai-surface)',
                        paddingInline: '4px',
                        borderRadius: '4px',
                      }}
                    >
                      30 days
                    </span>{' '}
                    prior written notice.
                  </p>
                </div>
              </div>
            )}

            {currentStep.id === 'qa' && (
              <div className="ve-panel-frame">
                <div
                  style={{
                    borderRadius: 'var(--ve-radius-control)',
                    backgroundColor: 'var(--ve-color-background)',
                    border: '1px solid var(--ve-color-border-decorative)',
                    padding: '12px 16px',
                  }}
                >
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-surface-muted)' }}
                  >
                    YOUR QUESTION
                  </span>
                  <p
                    className="ve-label-lg"
                    style={{ fontWeight: 600, marginTop: '4px', marginBottom: 0 }}
                  >
                    &ldquo;Can I end the agreement early without a fee?&rdquo;
                  </p>
                </div>

                <div
                  style={{
                    borderRadius: 'var(--ve-radius-control)',
                    backgroundColor: 'var(--ve-color-ai-surface)',
                    border: '1px solid rgba(135, 140, 131, 0.4)',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <span
                    className="ve-mono-sm"
                    style={{ color: 'var(--ve-color-on-ai-surface)' }}
                  >
                    GROUNDED CITATION &middot; PAGE 6, SECTION 6.3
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
                    Section 6.3 allows cancellation without penalty only after the initial term ends, with 30 days&apos; written notice.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
