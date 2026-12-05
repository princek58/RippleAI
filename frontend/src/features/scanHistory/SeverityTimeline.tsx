import React from 'react';
import type { Scan } from '../../../../shared/types.js';

export interface SeverityTimelineProps {
  scans: Scan[];
}

interface ScanSeverityPoint {
  id: string;
  startedAt: string;
  formattedDate: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
}

export function formatTimelineDate(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export const SeverityTimeline: React.FC<SeverityTimelineProps> = ({ scans }) => {
  // Only completed scans are included in the timeline
  const completedScans = (scans || [])
    .filter((s) => s.status === 'completed' && s.counts)
    .slice()
    // chronological order: oldest to newest (left to right)
    .sort((a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime())
    .slice(-10);

  if (completedScans.length === 0) {
    return null;
  }

  const points: ScanSeverityPoint[] = completedScans.map((s) => {
    const c = s.counts?.bySeverity;
    const critical = c?.critical ?? 0;
    const high = c?.high ?? 0;
    const medium = c?.medium ?? 0;
    const low = c?.low ?? 0;
    const total = critical + high + medium + low;
    return {
      id: s.id,
      startedAt: s.started_at,
      formattedDate: formatTimelineDate(s.started_at),
      critical,
      high,
      medium,
      low,
      total,
    };
  });

  const maxTotal = Math.max(1, ...points.map((p) => p.total));
  const latestPoint = points[points.length - 1];

  const svgWidth = 480;
  const svgHeight = 140;
  const paddingLeft = 32;
  const paddingRight = 16;
  const paddingTop = 12;
  const paddingBottom = 28;
  const plotWidth = svgWidth - paddingLeft - paddingRight;
  const plotHeight = svgHeight - paddingTop - paddingBottom;

  const barWidth = Math.min(36, Math.max(12, Math.floor(plotWidth / (points.length * 1.6))));
  const barSpacing = plotWidth / points.length;

  const isSingle = points.length === 1;

  const summaryText = isSingle
    ? `Baseline scan with ${latestPoint.total} total findings: ${latestPoint.critical} critical, ${latestPoint.high} high, ${latestPoint.medium} medium, ${latestPoint.low} low.`
    : `Across ${points.length} retained completed scans, latest findings total ${latestPoint.total}: ${latestPoint.critical} critical, ${latestPoint.high} high, ${latestPoint.medium} medium, ${latestPoint.low} low.`;

  return (
    <div
      data-testid="severity-timeline"
      className="p-3 bg-theme-surface border border-theme-border rounded-lg shadow-2xs space-y-2 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 id="severity-timeline-title" className="font-semibold text-theme-text text-xs">
          Findings Severity Over Scans
        </h4>
        <span className="text-xs text-theme-text-muted">
          {isSingle ? '1 completed scan (baseline)' : `${points.length} completed scans`}
        </span>
      </div>

      <p className="text-xs text-theme-text-muted leading-relaxed" data-testid="severity-timeline-summary">
        {summaryText}
      </p>

      {/* Pure SVG Stacked Bar Timeline */}
      <div className="w-full overflow-x-auto">
        <svg
          role="img"
          data-testid="severity-timeline-svg"
          aria-labelledby="severity-timeline-title"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full max-w-xl h-auto block select-none"
        >
          {/* Baseline guide line */}
          <line
            x1={paddingLeft}
            y1={paddingTop + plotHeight}
            x2={svgWidth - paddingRight}
            y2={paddingTop + plotHeight}
            stroke="currentColor"
            strokeOpacity="0.2"
            strokeWidth="1"
          />

          {/* Y-axis tick mark */}
          <text
            x={paddingLeft - 6}
            y={paddingTop + 10}
            textAnchor="end"
            fontSize="9"
            fill="currentColor"
            opacity="0.6"
            fontFamily="monospace"
          >
            {maxTotal}
          </text>
          <text
            x={paddingLeft - 6}
            y={paddingTop + plotHeight}
            textAnchor="end"
            fontSize="9"
            fill="currentColor"
            opacity="0.6"
            fontFamily="monospace"
          >
            0
          </text>

          {/* Stacked bars for each scan point */}
          {points.map((pt, i) => {
            const xCenter = paddingLeft + i * barSpacing + barSpacing / 2;
            const x = xCenter - barWidth / 2;
            const scale = plotHeight / maxTotal;

            const hCrit = pt.critical * scale;
            const hHigh = pt.high * scale;
            const hMed = pt.medium * scale;
            const hLow = pt.low * scale;

            let currentY = paddingTop + plotHeight;

            // Low severity
            currentY -= hLow;
            const yLow = currentY;

            // Medium severity
            currentY -= hMed;
            const yMed = currentY;

            // High severity
            currentY -= hHigh;
            const yHigh = currentY;

            // Critical severity
            currentY -= hCrit;
            const yCrit = currentY;

            return (
              <g key={pt.id} data-testid={`severity-timeline-bar-${pt.id}`}>
                {/* Low */}
                {hLow > 0 && (
                  <rect
                    x={x}
                    y={yLow}
                    width={barWidth}
                    height={hLow}
                    fill="var(--severity-low)"
                    rx="1"
                  >
                    <title>{`Low: ${pt.low}`}</title>
                  </rect>
                )}
                {/* Medium */}
                {hMed > 0 && (
                  <rect
                    x={x}
                    y={yMed}
                    width={barWidth}
                    height={hMed}
                    fill="var(--severity-medium)"
                    rx="1"
                  >
                    <title>{`Medium: ${pt.medium}`}</title>
                  </rect>
                )}
                {/* High */}
                {hHigh > 0 && (
                  <rect
                    x={x}
                    y={yHigh}
                    width={barWidth}
                    height={hHigh}
                    fill="var(--severity-high)"
                    rx="1"
                  >
                    <title>{`High: ${pt.high}`}</title>
                  </rect>
                )}
                {/* Critical */}
                {hCrit > 0 && (
                  <rect
                    x={x}
                    y={yCrit}
                    width={barWidth}
                    height={hCrit}
                    fill="var(--severity-critical)"
                    rx="1"
                  >
                    <title>{`Critical: ${pt.critical}`}</title>
                  </rect>
                )}

                {/* X-axis date label */}
                <text
                  x={xCenter}
                  y={paddingTop + plotHeight + 14}
                  textAnchor="middle"
                  fontSize="9"
                  fill="currentColor"
                  opacity="0.75"
                  fontFamily="sans-serif"
                >
                  {i === points.length - 1 ? 'Latest' : `Scan ${i + 1}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-theme-text-muted">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: 'var(--severity-critical)' }} />
          Critical
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: 'var(--severity-high)' }} />
          High
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: 'var(--severity-medium)' }} />
          Medium
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: 'var(--severity-low)' }} />
          Low
        </span>
      </div>

      {/* Visually-hidden accessible data table */}
      <table className="sr-only" data-testid="severity-timeline-table">
        <caption>Findings severity distribution across retained scans</caption>
        <thead>
          <tr>
            <th scope="col">Scan</th>
            <th scope="col">Date</th>
            <th scope="col">Critical</th>
            <th scope="col">High</th>
            <th scope="col">Medium</th>
            <th scope="col">Low</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {points.map((pt, idx) => (
            <tr key={pt.id}>
              <td>{idx + 1}</td>
              <td>{pt.formattedDate}</td>
              <td>{pt.critical}</td>
              <td>{pt.high}</td>
              <td>{pt.medium}</td>
              <td>{pt.low}</td>
              <td>{pt.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
