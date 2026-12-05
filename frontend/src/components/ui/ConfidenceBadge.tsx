import React from 'react';
import { ShieldCheck, HelpCircle, Compass } from 'lucide-react';
import type { FindingConfidence, Confidence } from '../../../../shared/types.js';

export interface ConfidenceBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  confidence: FindingConfidence | Confidence | string;
  size?: 'sm' | 'md';
}

const CONFIDENCE_CONFIG: Record<
  string,
  { label: string; icon: React.ComponentType<{ className?: string }>; style: string }
> = {
  confirmed: {
    label: 'Confirmed',
    icon: ShieldCheck,
    style: 'border-theme-border text-theme-text bg-theme-surface font-semibold',
  },
  Confirmed: {
    label: 'Confirmed',
    icon: ShieldCheck,
    style: 'border-theme-border text-theme-text bg-theme-surface font-semibold',
  },
  detected: {
    label: 'Detected',
    icon: ShieldCheck,
    style: 'border-theme-border text-theme-text bg-theme-surface font-semibold',
  },
  Detected: {
    label: 'Detected',
    icon: ShieldCheck,
    style: 'border-theme-border text-theme-text bg-theme-surface font-semibold',
  },
  likely: {
    label: 'Likely',
    icon: HelpCircle,
    style: 'border-theme-border text-theme-text-muted bg-theme-surface-active',
  },
  Likely: {
    label: 'Likely',
    icon: HelpCircle,
    style: 'border-theme-border text-theme-text-muted bg-theme-surface-active',
  },
  hypothesis: {
    label: 'Hypothesis',
    icon: Compass,
    style: 'border-dashed border-theme-border text-theme-text-muted bg-transparent',
  },
  Hypothesis: {
    label: 'Hypothesis',
    icon: Compass,
    style: 'border-dashed border-theme-border text-theme-text-muted bg-transparent',
  },
  unknown: {
    label: 'Unknown',
    icon: Compass,
    style: 'border-dashed border-theme-border text-theme-text-muted bg-transparent',
  },
  Unknown: {
    label: 'Unknown',
    icon: Compass,
    style: 'border-dashed border-theme-border text-theme-text-muted bg-transparent',
  },
};

export const ConfidenceBadge: React.FC<ConfidenceBadgeProps> = ({
  confidence,
  size = 'md',
  className = '',
  ...props
}) => {
  const key = String(confidence);
  const config = CONFIDENCE_CONFIG[key] || CONFIDENCE_CONFIG[key.toLowerCase()] || CONFIDENCE_CONFIG.unknown;
  const Icon = config.icon;

  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-xs gap-1' : 'px-2.5 py-1 text-xs gap-1.5';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  return (
    <span
      data-testid={`confidence-badge-${confidence}`}
      className={`inline-flex items-center font-medium rounded-full border ${config.style} ${sizeClasses} ${className}`}
      {...props}
    >
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
};
