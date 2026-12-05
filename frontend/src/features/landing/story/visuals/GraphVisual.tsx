import React from 'react';
import { Network } from 'lucide-react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

const LEVEL_CHIPS = ['L1 Project', 'L2 Module', 'L3 Code', 'L4 Evidence'];

export const GraphVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const { files, nodes, edges, unresolvedEdges } = SAMPLE_SCAN.totals;

  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  // Active level calculation: L1..L4 lighting up with progress
  const activeLevelIdx = isReducedMotion
    ? 3
    : Math.min(3, Math.floor(effectProgress * 4));

  // Node and edge reveal progress thresholds
  const nodeCount = 10;
  const litNodeCount = isReducedMotion ? nodeCount : Math.floor(effectProgress * nodeCount) + 1;

  return (
    <div
      data-testid="visual-graph"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header with Level Chips & Sample Data Tag */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10 gap-2">
        <div className="flex items-center gap-2 overflow-x-auto min-w-0">
          {LEVEL_CHIPS.map((chip, idx) => {
            const isLit = idx <= activeLevelIdx;
            return (
              <span
                key={chip}
                data-testid={`graph-level-chip-${idx + 1}`}
                className={`font-mono text-[13px] sm:text-[14px] px-2.5 py-1 rounded-md border transition-colors duration-200 whitespace-nowrap ${
                  isLit
                    ? 'bg-[color-mix(in_srgb,var(--theme-accent)_15%,transparent)] text-forest dark:text-lime border-[color-mix(in_srgb,var(--theme-accent)_60%,transparent)] font-semibold'
                    : 'bg-theme-bg text-theme-text-muted border-theme-border font-medium'
                }`}
              >
                {chip}
              </span>
            );
          })}
        </div>
        <SampleDataTag size="sm" className="flex-shrink-0 sm:text-[13px]" />
      </div>

      {/* Middle: Real Graph SVG Layout */}
      <div className="relative flex-1 my-3 min-h-0 flex items-center justify-center">
        <svg
          className="w-full h-full flex-1"
          viewBox="0 0 540 210"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Resolved Edges */}
          <line
            className="vis-graph-edge"
            x1="80"
            y1="50"
            x2="190"
            y2="95"
            stroke="var(--theme-border)"
            strokeWidth="1.5"
            strokeDasharray="140"
            strokeDashoffset={isReducedMotion || effectProgress >= 0.2 ? '0' : '140'}
            opacity={isReducedMotion || effectProgress >= 0.15 ? 0.9 : 0.2}
          />
          <line
            className="vis-graph-edge"
            x1="190"
            y1="95"
            x2="310"
            y2="95"
            stroke="var(--theme-accent)"
            strokeWidth="1.5"
            strokeDasharray="120"
            strokeDashoffset={isReducedMotion || effectProgress >= 0.4 ? '0' : '120'}
            opacity={isReducedMotion || effectProgress >= 0.35 ? 1 : 0.2}
          />
          <line
            className="vis-graph-edge"
            x1="310"
            y1="95"
            x2="430"
            y2="55"
            stroke="var(--theme-accent)"
            strokeWidth="1.5"
            strokeDasharray="130"
            strokeDashoffset={isReducedMotion || effectProgress >= 0.6 ? '0' : '130'}
            opacity={isReducedMotion || effectProgress >= 0.5 ? 1 : 0.2}
          />
          <line
            className="vis-graph-edge"
            x1="310"
            y1="95"
            x2="430"
            y2="145"
            stroke="var(--theme-accent)"
            strokeWidth="1.5"
            strokeDasharray="130"
            strokeDashoffset={isReducedMotion || effectProgress >= 0.7 ? '0' : '130'}
            opacity={isReducedMotion || effectProgress >= 0.6 ? 1 : 0.2}
          />
          <line
            className="vis-graph-edge"
            x1="190"
            y1="95"
            x2="190"
            y2="165"
            stroke="var(--theme-border)"
            strokeWidth="1.5"
            strokeDasharray="70"
            strokeDashoffset={isReducedMotion || effectProgress >= 0.5 ? '0' : '70'}
            opacity={isReducedMotion || effectProgress >= 0.4 ? 0.9 : 0.2}
          />
          <line
            className="vis-graph-edge"
            x1="80"
            y1="165"
            x2="190"
            y2="165"
            stroke="var(--theme-border)"
            strokeWidth="1.5"
            strokeDasharray="110"
            strokeDashoffset={isReducedMotion || effectProgress >= 0.55 ? '0' : '110'}
            opacity={isReducedMotion || effectProgress >= 0.45 ? 0.9 : 0.2}
          />

          {/* Unresolved Edges (dashed with warning accent) */}
          <line
            className="vis-graph-edge"
            x1="80"
            y1="50"
            x2="80"
            y2="110"
            stroke="var(--severity-high)"
            strokeWidth="2"
            strokeDasharray="5 5"
            opacity={isReducedMotion || effectProgress >= 0.3 ? 0.95 : 0.2}
          />

          {/* Graph Nodes */}
          {/* Module: Server */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(80, 50)"
            opacity={litNodeCount >= 1 ? 1 : 0.3}
          >
            <circle r="18" fill="var(--theme-surface)" stroke="var(--theme-border)" strokeWidth="1.5" />
            <text y="5" textAnchor="middle" fill="var(--theme-text)" fontSize="14" fontFamily="var(--font-jetbrains-mono)">
              server
            </text>
          </g>

          {/* Module: Notices Route */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(190, 95)"
            opacity={litNodeCount >= 2 ? 1 : 0.3}
          >
            <circle r="18" fill="var(--theme-surface)" stroke="var(--theme-border)" strokeWidth="1.5" />
            <text y="5" textAnchor="middle" fill="var(--theme-text)" fontSize="14" fontFamily="var(--font-jetbrains-mono)">
              notices
            </text>
          </g>

          {/* Service: noticeService.js */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(310, 95)"
            opacity={litNodeCount >= 3 ? 1 : 0.3}
          >
            <circle
              r="22"
              fill="var(--theme-surface)"
              stroke="var(--theme-accent)"
              strokeWidth="2.5"
              className="drop-shadow-[0_0_10px_var(--glow-primary)]"
            />
            <text y="5" textAnchor="middle" fill="var(--theme-accent)" fontSize="14" fontWeight="bold" fontFamily="var(--font-jetbrains-mono)">
              svc
            </text>
          </g>

          {/* Model: Notice.js */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(430, 55)"
            opacity={litNodeCount >= 4 ? 1 : 0.3}
          >
            <circle r="17" fill="var(--theme-surface)" stroke="var(--theme-border)" strokeWidth="1.5" />
            <text y="5" textAnchor="middle" fill="var(--theme-text)" fontSize="14" fontFamily="var(--font-jetbrains-mono)">
              model
            </text>
          </g>

          {/* Utils: helpers.js */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(430, 145)"
            opacity={litNodeCount >= 5 ? 1 : 0.3}
          >
            <circle r="17" fill="var(--theme-surface)" stroke="var(--theme-border)" strokeWidth="1.5" />
            <text y="5" textAnchor="middle" fill="var(--theme-text)" fontSize="14" fontFamily="var(--font-jetbrains-mono)">
              helper
            </text>
          </g>

          {/* Test: notices.test.js */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(190, 165)"
            opacity={litNodeCount >= 6 ? 1 : 0.3}
          >
            <circle r="17" fill="var(--theme-surface)" stroke="var(--theme-border)" strokeWidth="1.5" />
            <text y="5" textAnchor="middle" fill="var(--theme-text)" fontSize="14" fontFamily="var(--font-jetbrains-mono)">
              test
            </text>
          </g>

          {/* Unresolved Import Target Node */}
          <g
            className="vis-graph-node transition-transform duration-200"
            transform="translate(80, 110)"
            opacity={litNodeCount >= 7 ? 1 : 0.3}
          >
            <circle r="16" fill="var(--theme-surface)" stroke="var(--severity-high)" strokeWidth="2" strokeDasharray="4 4" />
            <text y="5" textAnchor="middle" fill="var(--severity-high)" fontSize="14" fontWeight="bold" fontFamily="var(--font-jetbrains-mono)">
              ?
            </text>
          </g>
        </svg>

        {/* Legend for Unresolved Edges */}
        <div className="absolute bottom-1 right-2 flex items-center gap-2 px-2.5 py-1 rounded bg-theme-surface border border-theme-border text-[13px] sm:text-[14px] font-mono text-[var(--severity-high)] font-medium shadow-xs">
          <span className="w-3.5 border-b-2 border-dashed border-[var(--severity-high)]" />
          <span>dashed = could not be resolved</span>
        </div>
      </div>

      {/* Bottom Totals Line with REAL counts */}
      <div className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <span
          data-testid="graph-totals-line"
          className="font-mono text-[13px] sm:text-[14px] font-bold text-theme-text flex items-center gap-2"
        >
          <Network className="w-4 h-4 text-theme-primary" aria-hidden="true" />
          {files} files · {nodes} nodes · {edges} edges · {unresolvedEdges} unresolved
        </span>
        <span className="text-[13px] sm:text-[14px] text-theme-text-muted font-medium">
          Multi-level AST
        </span>
      </div>
    </div>
  );
};
