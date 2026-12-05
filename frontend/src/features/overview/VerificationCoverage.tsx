import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { FindingVerification, FindingConfidence } from '../../../../shared/types.js';
import { Card } from '../../components/ui/Card.js';

export interface VerificationCoverageProps {
  byVerification: Record<FindingVerification, number>;
  byConfidence: Record<FindingConfidence, number>;
  className?: string;
}

interface BarSegmentDef<K extends string> {
  key: K;
  label: string;
  bgClass: string;
}

const VERIFICATION_SEGMENTS: Array<BarSegmentDef<FindingVerification>> = [
  { key: 'fix_verified', label: 'Fix verified', bgClass: 'bg-forest dark:bg-lime text-cream dark:text-forest' },
  { key: 'fix_proposed', label: 'Fix proposed', bgClass: 'bg-node-config text-near-black-green' },
  { key: 'reproduced', label: 'Reproduced', bgClass: 'bg-node-backend text-cream' },
  { key: 'not_tested', label: 'Not tested', bgClass: 'bg-theme-surface-active text-theme-text' },
];

const CONFIDENCE_SEGMENTS: Array<BarSegmentDef<FindingConfidence>> = [
  { key: 'confirmed', label: 'Confirmed', bgClass: 'bg-forest dark:bg-lime text-cream dark:text-forest' },
  { key: 'likely', label: 'Likely', bgClass: 'bg-node-frontend text-cream' },
  { key: 'hypothesis', label: 'Hypothesis', bgClass: 'bg-node-database text-white' },
];

const DEFAULT_ESTIMATED_BAR_WIDTH = 220;

export function getSegmentDisplayText(
  count: number,
  total: number,
  label: string,
  barWidthPx: number = DEFAULT_ESTIMATED_BAR_WIDTH
): string {
  if (count <= 0 || total <= 0) return '';
  const effectiveBarWidth = barWidthPx > 0 ? barWidthPx : DEFAULT_ESTIMATED_BAR_WIDTH;
  const segmentWidthPx = (count / total) * effectiveBarWidth;
  const fullLabel = `${count} ${label}`;
  const fullRequiredPx = fullLabel.length * 7.5 + 14;
  if (segmentWidthPx >= fullRequiredPx) {
    return fullLabel;
  }
  const countStr = String(count);
  const countRequiredPx = countStr.length * 7.5 + 8;
  if (segmentWidthPx >= countRequiredPx) {
    return countStr;
  }
  return '';
}

function StackedMetricBar<K extends string>({
  containerTestId,
  segmentPrefix,
  heading,
  total,
  segments,
  counts,
}: {
  containerTestId: string;
  segmentPrefix: string;
  heading: string;
  total: number;
  segments: Array<BarSegmentDef<K>>;
  counts: Record<K, number>;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [barWidth, setBarWidth] = useState<number>(DEFAULT_ESTIMATED_BAR_WIDTH);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setBarWidth(w);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, []);

  return (
    <div data-testid={containerTestId} className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-theme-text">{heading}</span>
        <span className="text-theme-text-muted text-xs font-mono tabular-nums">Total: {total}</span>
      </div>

      <div
        ref={barRef}
        className="w-full h-6 bg-theme-border/40 rounded-lg overflow-hidden flex"
        aria-hidden="true"
      >
        {total === 0 ? (
          <div className="w-full h-full flex items-center justify-center text-xs text-theme-text-muted">
            No findings
          </div>
        ) : (
          segments.map(({ key, label, bgClass }) => {
            const count = counts[key] ?? 0;
            if (count === 0) return null;
            const pct = (count / total) * 100;
            const displayText = getSegmentDisplayText(count, total, label, barWidth);
            return (
              <div
                key={key}
                data-testid={`${segmentPrefix}-${key}`}
                data-count={count}
                style={{ width: `${pct}%` }}
                title={`${label}: ${count}`}
                aria-label={`${label}: ${count}`}
                className={`${bgClass} h-full flex items-center justify-center px-1 text-xs font-bold whitespace-nowrap transition-all duration-500 ease-out motion-reduce:transition-none`}
              >
                {displayText && <span>{displayText}</span>}
              </div>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-theme-text-muted pt-1">
        {segments.map(({ key, label, bgClass }) => (
          <div key={key} className="flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-xs ${bgClass.split(' ')[0]}`} />
            <span>
              {label} ({counts[key] ?? 0})
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const VerificationCoverage: React.FC<VerificationCoverageProps> = ({
  byVerification,
  byConfidence,
  className = '',
}) => {
  const totalVerification = Object.values(byVerification).reduce((sum, n) => sum + n, 0);
  const totalConfidence = Object.values(byConfidence).reduce((sum, n) => sum + n, 0);
  const total = Math.max(totalVerification, totalConfidence);

  const summaryText = `${total} findings: ${byVerification.fix_verified ?? 0} verified, ${byVerification.fix_proposed ?? 0} fix proposed, ${byVerification.reproduced ?? 0} reproduced, ${byVerification.not_tested ?? 0} not tested; ${byConfidence.confirmed ?? 0} confirmed, ${byConfidence.likely ?? 0} likely, ${byConfidence.hypothesis ?? 0} hypothesis`;

  return (
    <Card className={`p-5 space-y-4 h-full flex flex-col justify-start ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-theme-border/60 pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />
          <h3 className="font-heading font-semibold text-sm text-theme-text uppercase tracking-wider">
            Verification & Confidence
          </h3>
        </div>
        <span className="text-xs text-theme-text-muted font-medium shrink-0">
          Evidence-based
        </span>
      </div>

      <p
        data-testid="verification-summary-text"
        className="text-xs text-theme-text font-medium leading-relaxed bg-theme-bg/60 p-2.5 rounded-lg border border-theme-border/70"
      >
        {summaryText}
      </p>

      <table className="sr-only" aria-label="Verification and confidence breakdown">
        <thead>
          <tr>
            <th scope="col">Dimension</th>
            <th scope="col">Status</th>
            <th scope="col">Count</th>
          </tr>
        </thead>
        <tbody>
          {VERIFICATION_SEGMENTS.map(({ key, label }) => (
            <tr key={`v-${key}`}>
              <td>Verification</td>
              <td>{label}</td>
              <td>{byVerification[key] ?? 0}</td>
            </tr>
          ))}
          {CONFIDENCE_SEGMENTS.map(({ key, label }) => (
            <tr key={`c-${key}`}>
              <td>Confidence</td>
              <td>{label}</td>
              <td>{byConfidence[key] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <StackedMetricBar
        containerTestId="stacked-bar-verification"
        segmentPrefix="v-segment"
        heading="Verification Status"
        total={totalVerification}
        segments={VERIFICATION_SEGMENTS}
        counts={byVerification}
      />

      <div className="pt-2 border-t border-theme-border/50">
        <StackedMetricBar
          containerTestId="stacked-bar-confidence"
          segmentPrefix="c-segment"
          heading="Confidence Level"
          total={totalConfidence}
          segments={CONFIDENCE_SEGMENTS}
          counts={byConfidence}
        />
      </div>
    </Card>
  );
};
