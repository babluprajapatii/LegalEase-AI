import React from 'react';

export type AttentionLevel = 'high' | 'review' | 'low';

const ATTENTION_CONFIG: Record<
  AttentionLevel,
  { symbol: string; label: string; className: string }
> = {
  high: {
    symbol: '▲',
    label: 'High attention',
    className: 've-badge ve-badge-risk-high',
  },
  review: {
    symbol: '△',
    label: 'Review attention',
    className: 've-badge ve-badge-risk-review',
  },
  low: {
    symbol: '○',
    label: 'Low attention',
    className: 've-badge ve-badge-risk-low',
  },
};

interface AttentionBadgeProps {
  level: AttentionLevel;
  style?: React.CSSProperties;
}

/**
 * Shared accessible attention marker that always pairs color with an explicit symbol and label.
 */
export function AttentionBadge({ level, style }: AttentionBadgeProps) {
  const cfg = ATTENTION_CONFIG[level];
  return (
    <span className={cfg.className} style={style}>
      <span aria-hidden="true" className="ve-mono-sm">
        {cfg.symbol}
      </span>
      <span>{cfg.label}</span>
    </span>
  );
}
