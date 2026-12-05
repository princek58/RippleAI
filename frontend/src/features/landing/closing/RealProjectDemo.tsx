import React from 'react';
import { Link } from 'react-router-dom';
import { FileCode, AlertTriangle, GitFork, ArrowRight } from 'lucide-react';
import { SAMPLE_SCAN } from '../story/sampleScan.js';
import { SampleDataTag } from './SampleDataTag.js';

const SEVERITY_CONFIG: Record<
  string,
  { bg: string; border: string; text: string }
> = {
  critical: {
    bg: 'bg-[color-mix(in_srgb,var(--severity-critical)_12%,transparent)]',
    border: 'border-[color-mix(in_srgb,var(--severity-critical)_30%,transparent)]',
    text: 'text-[var(--severity-critical)]',
  },
  high: {
    bg: 'bg-[color-mix(in_srgb,var(--severity-high)_12%,transparent)]',
    border: 'border-[color-mix(in_srgb,var(--severity-high)_30%,transparent)]',
    text: 'text-[var(--severity-high)]',
  },
  medium: {
    bg: 'bg-[color-mix(in_srgb,var(--severity-medium)_12%,transparent)]',
    border: 'border-[color-mix(in_srgb,var(--severity-medium)_30%,transparent)]',
    text: 'text-[var(--severity-medium)]',
  },
  low: {
    bg: 'bg-[color-mix(in_srgb,var(--severity-low)_12%,transparent)]',
    border: 'border-[color-mix(in_srgb,var(--severity-low)_30%,transparent)]',
    text: 'text-[var(--severity-low)]',
  },
};

export const RealProjectDemo: React.FC = () => {
  const { files, findings, impactNoticeService } = SAMPLE_SCAN;

  // Group findings dynamically by severity; only retain severities that exist (count > 0)
  const SEVERITY_ORDER: Array<'critical' | 'high' | 'medium' | 'low'> = [
    'critical',
    'high',
    'medium',
    'low',
  ];

  const severityGroups = SEVERITY_ORDER.map((sev) => {
    const matching = findings.filter((f) => f.severity === sev);
    return {
      severity: sev,
      count: matching.length,
    };
  }).filter((group) => group.count > 0);

  const totalImpacted = impactNoticeService.totalAffected;

  return (
    <section
      id="real-project-demo"
      data-testid="real-project-demo-section"
      className="relative py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] scroll-mt-20"
      aria-labelledby="real-project-heading"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
        <div className="max-w-2xl">
          <div className="flex items-center gap-3 mb-3">
            <p className="text-xs font-mono tracking-wider uppercase text-theme-text-muted">
              Project Snapshot
            </p>
            <SampleDataTag />
          </div>
          <h2
            id="real-project-heading"
            className="text-3xl sm:text-4xl font-semibold tracking-tight text-theme-text"
          >
            See it on a real project.
          </h2>
          <p className="mt-3 text-base text-theme-text-muted leading-relaxed">
            Every metric below comes directly from a real scan of an open-source ERP sample repository.
            No simulated data, no backend requests needed.
          </p>
        </div>

        <div>
          <Link
            to="/app/projects"
            data-testid="open-app-demo-btn"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-sm text-forest bg-lime hover:bg-[color-mix(in_srgb,var(--color-lime)_90%,white)] transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-lime focus:ring-offset-2 focus:ring-offset-theme-bg min-h-[44px]"
          >
            <span>Open the app</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
        {/* 1. 17-File Repository Grid */}
        <div
          data-testid="demo-files-card"
          className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex flex-col"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 text-theme-text font-semibold text-sm">
              <FileCode className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
              <span>Repository files</span>
            </div>
            <span
              data-testid="demo-file-count"
              className="font-mono text-xs px-2 py-0.5 rounded-md bg-theme-surface border border-theme-border text-theme-text-muted"
            >
              {files.length} {files.length === 1 ? 'file' : 'files'}
            </span>
          </div>

          <div
            data-testid="demo-files-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5 overflow-y-auto max-h-[340px] pr-1 font-mono text-xs"
          >
            {files.map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[color-mix(in_srgb,var(--theme-surface-active)_40%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] text-theme-text"
              >
                <span className="truncate max-w-[180px]" title={file.path}>
                  {file.name}
                </span>
                <span className="text-xs px-1.5 py-0.5 rounded bg-theme-surface border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] text-theme-text-muted uppercase">
                  {file.kind}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 2. 9 Findings Breakdown */}
        <div
          data-testid="demo-findings-card"
          className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex flex-col"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-theme-text font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-500" aria-hidden="true" />
              <span>Static check findings</span>
            </div>
            <span
              data-testid="demo-finding-count"
              className="font-mono text-xs px-2 py-0.5 rounded-md bg-theme-surface border border-theme-border text-theme-text-muted"
            >
              {findings.length} {findings.length === 1 ? 'finding' : 'findings'}
            </span>
          </div>

          {/* Severity summary line */}
          <div
            data-testid="demo-severity-summary"
            className="text-xs text-theme-text-muted font-mono mb-3"
          >
            {severityGroups.map((g) => `${g.count} ${g.severity}`).join(', ')} · total {findings.length}
          </div>

          {/* Severity Counters (computed dynamically; only severities with count > 0) */}
          <div
            data-testid="demo-severity-counters"
            className={`grid gap-2 mb-4 ${
              severityGroups.length === 1
                ? 'grid-cols-1'
                : severityGroups.length === 2
                ? 'grid-cols-2'
                : 'grid-cols-3'
            }`}
          >
            {severityGroups.map((group) => {
              const cfg = SEVERITY_CONFIG[group.severity] || {
                bg: 'bg-theme-surface',
                border: 'border-theme-border',
                text: 'text-theme-text',
              };
              return (
                <div
                  key={group.severity}
                  data-testid={`demo-severity-${group.severity}`}
                  className={`p-2.5 rounded-xl border text-center ${cfg.bg} ${cfg.border}`}
                >
                  <div
                    data-testid={`demo-severity-${group.severity}-count`}
                    className={`text-lg font-bold font-mono ${cfg.text}`}
                  >
                    {group.count}
                  </div>
                  <div className="text-xs text-theme-text-muted uppercase font-mono tracking-wider">
                    {group.severity}
                  </div>
                  <span className="sr-only">
                    {group.count} {group.severity} {group.count === 1 ? 'finding' : 'findings'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Sample Findings list */}
          <div className="space-y-2 overflow-y-auto max-h-[240px] pr-1">
            {findings.slice(0, 4).map((f) => (
              <div
                key={f.id}
                className="p-2.5 rounded-lg bg-[color-mix(in_srgb,var(--theme-surface-active)_40%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] text-xs"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-theme-text truncate" title={f.title}>
                    {f.title}
                  </span>
                  <span
                    className={`text-xs font-mono px-1.5 py-0.5 rounded uppercase ${
                      f.severity === 'high'
                        ? 'text-[var(--severity-high)] bg-[color-mix(in_srgb,var(--severity-high)_12%,transparent)]'
                        : f.severity === 'medium'
                        ? 'text-[var(--severity-medium)] bg-[color-mix(in_srgb,var(--severity-medium)_12%,transparent)]'
                        : 'text-[var(--severity-low)] bg-[color-mix(in_srgb,var(--severity-low)_12%,transparent)]'
                    }`}
                  >
                    {f.severity}
                  </span>
                </div>
                <div className="font-mono text-xs text-theme-text-muted truncate">
                  {f.file}
                </div>
              </div>
            ))}
            {findings.length > 4 && (
              <div className="text-center pt-2">
                <span className="text-xs font-mono text-theme-text-muted">
                  + {findings.length - 4} more {findings.length - 4 === 1 ? 'finding' : 'findings'} in sample
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 3. Blast Radius & Impact (6 items in 3 rounds) */}
        <div
          data-testid="demo-impact-card"
          className="p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] flex flex-col"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 text-theme-text font-semibold text-sm">
              <GitFork className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
              <span>Blast radius expansion</span>
            </div>
            <span
              data-testid="demo-impact-count"
              className="font-mono text-xs px-2 py-0.5 rounded-md bg-theme-surface border border-theme-border text-theme-text-muted"
            >
              {totalImpacted} {totalImpacted === 1 ? 'item' : 'items'} affected
            </span>
          </div>

          <div className="text-xs text-theme-text-muted mb-3 font-mono truncate">
            Target: <span className="text-theme-text">{impactNoticeService.target}</span>
          </div>

          <div className="space-y-3 overflow-y-auto max-h-[270px] pr-1">
            {impactNoticeService.rounds.map((round) => (
              <div
                key={round.round}
                data-testid={`demo-impact-round-${round.round}`}
                className="p-3 rounded-xl bg-[color-mix(in_srgb,var(--theme-surface-active)_40%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)]"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-theme-text">
                    Round {round.round}
                  </span>
                  <span
                    data-testid={`demo-impact-round-count-${round.round}`}
                    className="font-mono text-xs text-theme-text-muted"
                  >
                    {round.items.length} {round.items.length === 1 ? 'item' : 'items'}
                  </span>
                  <span className="sr-only">
                    Round {round.round} · {round.items.length} {round.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <div className="space-y-1">
                  {round.items.map((item) => (
                    <div
                      key={item.id}
                      className="font-mono text-xs text-theme-text-muted truncate flex items-center gap-1.5"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-forest dark:bg-lime shrink-0" />
                      <span className="truncate" title={item.path}>
                        {item.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
