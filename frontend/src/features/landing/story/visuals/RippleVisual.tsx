import React from 'react';
import { Radio } from 'lucide-react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

export const RippleVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const { impactNoticeService } = SAMPLE_SCAN;
  const { rounds, totalAffected } = impactNoticeService;

  // Chapter 4 scrubbed progress
  const q = isReducedMotion ? 1 : progress;

  // Real cumulative rounds based on scrub progress q
  // q in [0.20, 0.45): activeRound 1 (2 items lit)
  // q in [0.45, 0.75): activeRound 2 (cumulative 5 items lit: 2 from R1 + 3 from R2)
  // q >= 0.75: activeRound 3 (cumulative 6 items lit: 2 from R1 + 3 from R2 + 1 from R3)
  const activeRound = isReducedMotion
    ? 3
    : q >= 0.75
    ? 3
    : q >= 0.45
    ? 2
    : q >= 0.20
    ? 1
    : 0;

  // Blast ring calculations: Ring k belongs to Round k
  // Ring 1 (Round 1): active over q in [0.2, 0.65]
  const r1Prog = mapProgress(q, 0.2, 0.65);
  const r1Scale = isReducedMotion ? 1.8 : 1 + r1Prog * 2.2;
  const r1Opacity = isReducedMotion ? 0.3 : r1Prog > 0 ? (r1Prog < 0.8 ? 0.75 : (1 - r1Prog) * 3.5 * 0.75) : 0;

  // Ring 2 (Round 2): active over q in [0.45, 0.85]
  const r2Prog = mapProgress(q, 0.45, 0.85);
  const r2Scale = isReducedMotion ? 2.2 : 1 + r2Prog * 2.4;
  const r2Opacity = isReducedMotion ? 0.3 : r2Prog > 0 ? (r2Prog < 0.8 ? 0.7 : (1 - r2Prog) * 3.5 * 0.7) : 0;

  // Ring 3 (Round 3): active over q in [0.75, 1.0]
  const r3Prog = mapProgress(q, 0.75, 1.0);
  const r3Scale = isReducedMotion ? 2.6 : 1 + r3Prog * 2.5;
  const r3Opacity = isReducedMotion ? 0.3 : r3Prog > 0 ? 0.2 + (1 - r3Prog * 0.5) * 0.45 : 0;

  const blastRings = [
    { scale: r1Scale, opacity: r1Opacity },
    { scale: r2Scale, opacity: r2Opacity },
    { scale: r3Scale, opacity: r3Opacity },
  ];

  // Real evidence path corresponding to active round
  const activeRoundIndex = activeRound > 0 ? activeRound - 1 : 0;
  const currentRoundData = rounds[activeRoundIndex] || rounds[0];
  const activeEvidenceLine = currentRoundData.evidenceLine;

  return (
    <div
      data-testid="visual-ripple"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header: Round Badges in single horizontal row & Sample Data Tag */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10 gap-2">
        <div className="flex items-center gap-2 overflow-x-auto min-w-0">
          {rounds.map((r) => {
            const isLit = isReducedMotion || r.round <= activeRound;
            return (
              <span
                key={r.round}
                data-testid={`ripple-round-badge-${r.round}`}
                data-active={isLit ? 'true' : 'false'}
                className={`font-mono text-[13px] sm:text-[14px] px-2.5 py-1 rounded-md border transition-colors duration-200 whitespace-nowrap ${
                  isLit
                    ? 'bg-[color-mix(in_srgb,var(--severity-high)_15%,transparent)] text-[var(--severity-high)] border-[var(--severity-high)] font-semibold'
                    : 'bg-theme-bg text-theme-text-muted border-theme-border font-medium'
                }`}
              >
                Round {r.round} · {r.count} {r.count === 1 ? 'item' : 'items'}
              </span>
            );
          })}
        </div>
        <SampleDataTag size="sm" className="flex-shrink-0 sm:text-[13px]" />
      </div>

      {/* Middle: Impact Radial Graph centered on noticeService.js with 3 Shockwave Blast Rings */}
      <div className="relative flex-1 my-3 min-h-0 flex flex-col items-center justify-center">
        {/* SVG Graph for nodes, connections, and blast shockwaves */}
        <div className="relative w-full h-[220px] flex items-center justify-center">
          {/* Blast Rings centered at (50%, 50%) */}
          {blastRings.map((ring, idx) => (
            <div
              key={idx}
              data-testid="ripple-blast-ring"
              data-ring-index={idx}
              className="absolute rounded-full border-2 border-[var(--severity-high)] pointer-events-none"
              style={{
                width: '100px',
                height: '100px',
                left: '50%',
                top: '50%',
                marginLeft: '-50px',
                marginTop: '-50px',
                transform: `scale(${ring.scale.toFixed(2)})`,
                opacity: ring.opacity.toFixed(2),
                boxShadow: '0 0 25px var(--glow-impact)',
                transition: isReducedMotion ? 'none' : 'transform 100ms linear, opacity 100ms linear',
              }}
              aria-hidden="true"
            />
          ))}

          <svg
            className="w-full h-full"
            viewBox="0 0 540 200"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Connections: Target (270, 100) -> Round 1 items */}
            <line
              x1="270"
              y1="100"
              x2="210"
              y2="60"
              stroke="var(--severity-high)"
              strokeWidth="2"
              className={`transition-opacity duration-300 ${activeRound >= 1 ? 'opacity-90' : 'opacity-20'}`}
            />
            <line
              x1="270"
              y1="100"
              x2="210"
              y2="140"
              stroke="var(--severity-high)"
              strokeWidth="2"
              className={`transition-opacity duration-300 ${activeRound >= 1 ? 'opacity-90' : 'opacity-20'}`}
            />

            {/* Connections: Round 1 (210, 60 notices.js) -> Round 2 items */}
            <line
              x1="210"
              y1="60"
              x2="120"
              y2="45"
              stroke="var(--severity-high)"
              strokeWidth="1.5"
              className={`transition-opacity duration-300 ${activeRound >= 2 ? 'opacity-90' : 'opacity-20'}`}
            />
            <line
              x1="210"
              y1="60"
              x2="120"
              y2="100"
              stroke="var(--severity-high)"
              strokeWidth="1.5"
              className={`transition-opacity duration-300 ${activeRound >= 2 ? 'opacity-90' : 'opacity-20'}`}
            />
            <line
              x1="210"
              y1="60"
              x2="120"
              y2="155"
              stroke="var(--severity-high)"
              strokeWidth="1.5"
              className={`transition-opacity duration-300 ${activeRound >= 2 ? 'opacity-90' : 'opacity-20'}`}
            />

            {/* Connections: Round 2 (120, 100 GET /api/notices) -> Round 3 (35, 100 NoticePage.tsx) */}
            <line
              x1="120"
              y1="100"
              x2="35"
              y2="100"
              stroke="var(--severity-high)"
              strokeWidth="1.5"
              className={`transition-opacity duration-300 ${activeRound >= 3 ? 'opacity-90' : 'opacity-20'}`}
            />

            {/* Center Target: noticeService.js */}
            <g className="vis-ripple-center" transform="translate(270, 100)">
              <circle
                r="26"
                fill="var(--theme-surface)"
                stroke="var(--severity-high)"
                strokeWidth="2.5"
                className="drop-shadow-[0_0_16px_var(--glow-impact)]"
              />
              <text y="-2" textAnchor="middle" fill="var(--theme-text)" fontSize="13" fontWeight="bold" fontFamily="var(--font-jetbrains-mono)">
                noticeSvc
              </text>
              <text y="13" textAnchor="middle" fill="var(--severity-high)" fontSize="13" fontWeight="semibold" fontFamily="var(--font-jetbrains-mono)">
                edit
              </text>
            </g>

            {/* Round 1 Items (2 items: notices.js, notices.test.js) */}
            <g
              data-testid="ripple-round-item"
              data-round="1"
              data-lit={activeRound >= 1 ? 'true' : 'false'}
              className={`vis-ripple-r1 ${activeRound >= 1 ? 'vis-ripple-lit' : ''}`}
              transform="translate(210, 60)"
            >
              <circle
                r="18"
                fill="var(--theme-surface)"
                stroke={activeRound >= 1 ? 'var(--severity-high)' : 'var(--theme-border)'}
                strokeWidth={activeRound >= 1 ? '2.5' : '1.5'}
              />
              <text y="5" textAnchor="middle" fill={activeRound >= 1 ? 'var(--theme-text)' : 'var(--theme-text-muted)'} fontSize="13" fontFamily="var(--font-jetbrains-mono)">
                notices
              </text>
            </g>

            <g
              data-testid="ripple-round-item"
              data-round="1"
              data-lit={activeRound >= 1 ? 'true' : 'false'}
              className={`vis-ripple-r1 ${activeRound >= 1 ? 'vis-ripple-lit' : ''}`}
              transform="translate(210, 140)"
            >
              <circle
                r="18"
                fill="var(--theme-surface)"
                stroke={activeRound >= 1 ? 'var(--severity-high)' : 'var(--theme-border)'}
                strokeWidth={activeRound >= 1 ? '2.5' : '1.5'}
              />
              <text y="5" textAnchor="middle" fill={activeRound >= 1 ? 'var(--theme-text)' : 'var(--theme-text-muted)'} fontSize="13" fontFamily="var(--font-jetbrains-mono)">
                test
              </text>
            </g>

            {/* Round 2 Items (3 items: server.js, GET /api/notices, POST /api/notices) */}
            <g
              data-testid="ripple-round-item"
              data-round="2"
              data-lit={activeRound >= 2 ? 'true' : 'false'}
              className={`vis-ripple-r2 ${activeRound >= 2 ? 'vis-ripple-lit' : ''}`}
              transform="translate(120, 45)"
            >
              <circle
                r="17"
                fill="var(--theme-surface)"
                stroke={activeRound >= 2 ? 'var(--severity-high)' : 'var(--theme-border)'}
                strokeWidth={activeRound >= 2 ? '2' : '1.5'}
              />
              <text y="5" textAnchor="middle" fill={activeRound >= 2 ? 'var(--theme-text)' : 'var(--theme-text-muted)'} fontSize="13" fontFamily="var(--font-jetbrains-mono)">
                server
              </text>
            </g>

            <g
              data-testid="ripple-round-item"
              data-round="2"
              data-lit={activeRound >= 2 ? 'true' : 'false'}
              className={`vis-ripple-r2 ${activeRound >= 2 ? 'vis-ripple-lit' : ''}`}
              transform="translate(120, 100)"
            >
              <circle
                r="17"
                fill="var(--theme-surface)"
                stroke={activeRound >= 2 ? 'var(--severity-high)' : 'var(--theme-border)'}
                strokeWidth={activeRound >= 2 ? '2' : '1.5'}
              />
              <text y="5" textAnchor="middle" fill={activeRound >= 2 ? 'var(--theme-text)' : 'var(--theme-text-muted)'} fontSize="13" fontFamily="var(--font-jetbrains-mono)">
                GET api
              </text>
            </g>

            <g
              data-testid="ripple-round-item"
              data-round="2"
              data-lit={activeRound >= 2 ? 'true' : 'false'}
              className={`vis-ripple-r2 ${activeRound >= 2 ? 'vis-ripple-lit' : ''}`}
              transform="translate(120, 155)"
            >
              <circle
                r="17"
                fill="var(--theme-surface)"
                stroke={activeRound >= 2 ? 'var(--severity-high)' : 'var(--theme-border)'}
                strokeWidth={activeRound >= 2 ? '2' : '1.5'}
              />
              <text y="5" textAnchor="middle" fill={activeRound >= 2 ? 'var(--theme-text)' : 'var(--theme-text-muted)'} fontSize="13" fontFamily="var(--font-jetbrains-mono)">
                POST api
              </text>
            </g>

            {/* Round 3 Item (1 item: NoticePage.tsx) */}
            <g
              data-testid="ripple-round-item"
              data-round="3"
              data-lit={activeRound >= 3 ? 'true' : 'false'}
              className={`vis-ripple-r3 ${activeRound >= 3 ? 'vis-ripple-lit' : ''}`}
              transform="translate(35, 100)"
            >
              <circle
                r="17"
                fill="var(--theme-surface)"
                stroke={activeRound >= 3 ? 'var(--severity-high)' : 'var(--theme-border)'}
                strokeWidth={activeRound >= 3 ? '2' : '1.5'}
              />
              <text y="5" textAnchor="middle" fill={activeRound >= 3 ? 'var(--theme-text)' : 'var(--theme-text-muted)'} fontSize="13" fontFamily="var(--font-jetbrains-mono)">
                NoticePage
              </text>
            </g>
          </svg>
        </div>

        {/* Real Evidence Path Box */}
        <div
          data-testid="ripple-evidence-line"
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-theme-surface border border-theme-border text-[13px] sm:text-[14px] font-mono text-theme-text shadow-sm z-10"
        >
          <span className="text-[var(--severity-high)] font-bold">Evidence:</span>
          <span className="font-medium truncate">{activeEvidenceLine}</span>
        </div>
      </div>

      {/* Bottom Counter Line */}
      <div className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <span
          data-testid="ripple-counter-line"
          className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text flex items-center gap-2"
        >
          <Radio className="w-4 h-4 text-[var(--severity-high)]" aria-hidden="true" />
          {totalAffected} affected nodes across 3 rounds
        </span>
        <span className="text-[13px] sm:text-[14px] text-theme-text-muted font-medium">
          Evidence-proven path
        </span>
      </div>
    </div>
  );
};
