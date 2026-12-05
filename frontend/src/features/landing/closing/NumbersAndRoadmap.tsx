import React from 'react';
import { Layers, CheckCircle2, CalendarClock, GitFork, AlertCircle, Network, FileText } from 'lucide-react';
import facts from './facts.json';

interface RoadmapItem {
  title: string;
  detail: string;
}

const ROADMAP: RoadmapItem[] = [
  {
    title: 'Accounts',
    detail: 'Planned.',
  },
  {
    title: 'Isolated code runner',
    detail: 'Planned.',
  },
  {
    title: 'Private repositories',
    detail: 'Planned.',
  },
  {
    title: 'More languages, Python first',
    detail: 'Planned.',
  },
  {
    title: 'Project Tour',
    detail: 'Planned.',
  },
];

export const NumbersAndRoadmap: React.FC = () => {
  return (
    <section
      id="numbers-and-roadmap"
      data-testid="numbers-and-roadmap-section"
      className="relative py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] scroll-mt-20"
      aria-labelledby="numbers-heading"
    >
      {/* 1. Numbers by the Script */}
      <div className="mb-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-mono tracking-wider uppercase text-theme-text-muted mb-2">
            Architecture
          </p>
          <h2
            id="numbers-heading"
            className="text-3xl sm:text-4xl font-semibold tracking-tight text-theme-text"
          >
            Numbers that describe the engine.
          </h2>
          <p className="mt-3 text-base text-theme-text-muted">
            All counts are generated from code inspection and sample scan snapshots at build time.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-6">
          <div
            data-testid="stat-checks"
            className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]"
          >
            <div className="flex items-center gap-2 text-forest dark:text-lime mb-3">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted">
                Rules
              </span>
            </div>
            <div
              data-testid="facts-checks-count"
              className="text-4xl sm:text-5xl font-bold font-mono text-theme-text mb-1"
            >
              {facts.checksCount}
            </div>
            <div className="text-sm text-theme-text-muted">
              Deterministic static checks
            </div>
          </div>

          <div
            data-testid="stat-levels"
            className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]"
          >
            <div className="flex items-center gap-2 text-forest dark:text-lime mb-3">
              <Layers className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted">
                Hierarchy
              </span>
            </div>
            <div
              data-testid="facts-levels-count"
              className="text-4xl sm:text-5xl font-bold font-mono text-theme-text mb-1"
            >
              {facts.levelsCount}
            </div>
            <div className="text-sm text-theme-text-muted">
              Graph depth zoom levels
            </div>
          </div>

          <div
            data-testid="stat-demo-files"
            className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]"
          >
            <div className="flex items-center gap-2 text-forest dark:text-lime mb-3">
              <FileText className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted">
                Files
              </span>
            </div>
            <div
              data-testid="facts-files-count"
              className="text-4xl sm:text-5xl font-bold font-mono text-theme-text mb-1"
            >
              {facts.demoTotals.files}
            </div>
            <div className="text-sm text-theme-text-muted">
              Source files in sample repository
            </div>
          </div>

          <div
            data-testid="stat-demo-nodes"
            className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]"
          >
            <div className="flex items-center gap-2 text-forest dark:text-lime mb-3">
              <Network className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted">
                Nodes
              </span>
            </div>
            <div
              data-testid="facts-nodes-count"
              className="text-4xl sm:text-5xl font-bold font-mono text-theme-text mb-1"
            >
              {facts.demoTotals.nodes}
            </div>
            <div className="text-sm text-theme-text-muted">
              Indexed dependency nodes
            </div>
          </div>

          <div
            data-testid="stat-demo-edges"
            className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]"
          >
            <div className="flex items-center gap-2 text-forest dark:text-lime mb-3">
              <GitFork className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted">
                Edges
              </span>
            </div>
            <div
              data-testid="facts-edges-count"
              className="text-4xl sm:text-5xl font-bold font-mono text-theme-text mb-1"
            >
              {facts.demoTotals.edges}
            </div>
            <div className="text-sm text-theme-text-muted">
              Graph connections (imports, calls, serves)
            </div>
          </div>

          <div
            data-testid="stat-demo-findings"
            className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)]"
          >
            <div className="flex items-center gap-2 text-forest dark:text-lime mb-3">
              <AlertCircle className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono uppercase tracking-wider text-theme-text-muted">
                Findings
              </span>
            </div>
            <div
              data-testid="facts-findings-count"
              className="text-4xl sm:text-5xl font-bold font-mono text-theme-text mb-1"
            >
              {facts.demoTotals.findings}
            </div>
            <div className="text-sm text-theme-text-muted">
              Static analysis findings
            </div>
          </div>
        </div>
      </div>

      {/* 2. Coming Next Roadmap */}
      <div data-testid="coming-next-section">
        <div className="max-w-2xl mb-12">
          <div className="flex items-center gap-2 text-theme-text-muted mb-2">
            <CalendarClock className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
            <p className="text-xs font-mono tracking-wider uppercase">
              Roadmap
            </p>
          </div>
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-theme-text">
            Coming next.
          </h2>
          <p className="mt-3 text-base text-theme-text-muted">
            Capabilities planned for upcoming iterations of Ripple AI.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {ROADMAP.map((item) => (
            <div
              key={item.title}
              data-testid={`roadmap-item-${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono lowercase tracking-wider text-theme-text-muted">
                    planned
                  </span>
                </div>
                <h3 className="text-base font-semibold text-theme-text mb-2 tracking-tight">
                  {item.title}
                </h3>
                <p className="text-sm text-theme-text-muted leading-relaxed">
                  {item.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
