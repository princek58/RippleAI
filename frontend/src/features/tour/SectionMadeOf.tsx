import React, { useState } from 'react';
import type { TourInventory, TourEnvVariable } from '../../../../shared/types.js';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge.js';
import { Code2, FileCode, Settings, FileWarning, Key } from 'lucide-react';

export interface SectionMadeOfProps {
  inventory: TourInventory;
  envVariables?: TourEnvVariable[];
  routesAnalysed?: boolean;
}

const CollapsibleContainer: React.FC<{
  children: React.ReactNode;
  count: number;
  limit?: number;
  className?: string;
}> = ({ children, count, limit = 8, className = '' }) => {
  const [expanded, setExpanded] = useState(false);
  const isOverflowing = count > limit;

  return (
    <div className={className}>
      <div
        className={`transition-all duration-200 ${isOverflowing && !expanded
            ? 'max-h-[300px] overflow-hidden relative after:absolute after:bottom-0 after:left-0 after:right-0 after:h-12 after:bg-gradient-to-t after:from-theme-surface after:to-transparent after:pointer-events-none'
            : ''
          }`}
      >
        {children}
      </div>
      {isOverflowing && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="mt-2 min-h-[40px] px-2 py-2 text-xs font-semibold text-forest dark:text-lime hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded inline-flex items-center gap-1 cursor-pointer"
        >
          {expanded ? 'Show less' : `Show all (${count})`}
        </button>
      )}
    </div>
  );
};

export const SectionMadeOf: React.FC<SectionMadeOfProps> = ({
  inventory,
  envVariables,
  routesAnalysed = false,
}) => {
  const envVars = envVariables || inventory?.envVariables || [];
  const languages = inventory?.languages || [];
  const totalLibs = (inventory.frameworks?.length || 0) + (inventory.libraries?.length || 0);

  return (
    <Card className="flex flex-col h-full" data-testid="section-made-of">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Code2 className="w-5 h-5 text-theme-text-muted" aria-hidden="true" />
          <CardTitle>What it is made of</CardTitle>
        </div>
      </CardHeader>

      <div className="space-y-5 text-sm">
        {/* Languages & Percentages as Bars */}
        <div>
          <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted mb-2">
            Languages ({languages.length})
          </h4>
          <CollapsibleContainer count={languages.length} limit={8}>
            <div className="space-y-2.5">
              {languages.map((lang) => {
                const clampedPct = Math.min(100, Math.max(0, lang.percentage));
                const accessibleText = `${lang.name} ${lang.fileCount} ${lang.fileCount === 1 ? 'file' : 'files'} ${lang.percentage}%`;

                return (
                  <div key={lang.name} className="space-y-1">
                    <div className="flex justify-between items-center text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-theme-text">{lang.name}</span>
                        {lang.name === 'Python' && (
                          <span
                            data-testid="python-imports-badge"
                            title={
                              routesAnalysed
                                ? 'Python support covers imports, web routes, circular imports, isolated files, env variables and secrets. Runtime behaviour is not analysed yet.'
                                : 'Python support covers imports, circular imports, isolated files, env variables and secrets. Web routes and runtime behaviour are not analysed yet.'
                            }
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-theme-surface-active text-theme-text-secondary border border-theme-border cursor-help"
                          >
                            {routesAnalysed ? 'Imports & routes analysed' : 'Imports analysed'}
                          </span>
                        )}
                      </div>
                      <span className="text-theme-text-muted text-xs font-mono tabular-nums">
                        {lang.fileCount} {lang.fileCount === 1 ? 'file' : 'files'} ({lang.percentage}%)
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={accessibleText}
                      aria-valuenow={clampedPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="w-full h-2 rounded-full bg-theme-surface-active overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300 motion-reduce:transition-none"
                        style={{
                          width: `${clampedPct}%`,
                          backgroundColor: 'var(--theme-accent)',
                        }}
                      />
                    </div>
                    <span className="sr-only">{accessibleText}</span>
                  </div>
                );
              })}
            </div>
          </CollapsibleContainer>
        </div>

        {/* Frameworks & Libraries */}
        {totalLibs > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted mb-2">
              Frameworks & Libraries ({totalLibs})
            </h4>
            <CollapsibleContainer count={totalLibs} limit={12}>
              <div className="flex flex-wrap gap-2">
                {inventory.frameworks?.map((fw) => (
                  <div
                    key={fw.name}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-theme-border bg-theme-surface-active text-xs"
                  >
                    <span className="font-medium text-theme-text">{fw.name}</span>
                    {fw.confidence && <ConfidenceBadge confidence={fw.confidence} />}
                  </div>
                ))}
                {inventory.libraries?.map((lib) => (
                  <div
                    key={lib.name}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-theme-border bg-theme-surface-active text-xs"
                  >
                    <span className="font-medium text-theme-text">{lib.name}</span>
                    {lib.version && (
                      <span className="text-xs font-mono text-theme-text-muted tabular-nums">
                        v{lib.version}
                      </span>
                    )}
                    {lib.category && (
                      <span className="text-xs text-theme-text-muted font-mono">
                        ({lib.category})
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </CollapsibleContainer>
          </div>
        )}

        {/* Entrypoints */}
        {inventory.entrypoints && inventory.entrypoints.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted mb-2">
              Primary Entrypoints ({inventory.entrypoints.length})
            </h4>
            <CollapsibleContainer count={inventory.entrypoints.length} limit={6}>
              <ul className="space-y-1.5">
                {inventory.entrypoints.map((ep) => (
                  <li
                    key={ep.path}
                    className="flex items-center justify-between gap-2 p-2 rounded-md border border-theme-border bg-theme-surface-active text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileCode className="w-3.5 h-3.5 shrink-0 text-theme-text-muted" aria-hidden="true" />
                      <code className="font-mono text-theme-text truncate" title={ep.path}>{ep.path}</code>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ep.role && (
                        <span className="text-theme-text-muted text-xs font-medium">
                          {ep.role}
                        </span>
                      )}
                      {ep.confidence && <ConfidenceBadge confidence={ep.confidence} />}
                    </div>
                  </li>
                ))}
              </ul>
            </CollapsibleContainer>
          </div>
        )}

        {/* Configuration files */}
        {inventory.configFiles && inventory.configFiles.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted mb-2">
              Configuration Templates ({inventory.configFiles.length})
            </h4>
            <CollapsibleContainer count={inventory.configFiles.length} limit={10}>
              <div className="flex flex-wrap gap-1.5">
                {inventory.configFiles.map((cfg) => (
                  <span
                    key={cfg}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-theme-border font-mono text-xs text-theme-text bg-theme-surface-active"
                    title={cfg}
                  >
                    <Settings className="w-3 h-3 text-theme-text-muted" aria-hidden="true" />
                    {cfg}
                  </span>
                ))}
              </div>
            </CollapsibleContainer>
          </div>
        )}

        {/* Environment Variables list */}
        {envVars && envVars.length > 0 && (
          <div>
            <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted mb-2">
              Environment Variables ({envVars.length})
            </h4>
            <CollapsibleContainer count={envVars.length} limit={8}>
              <div className="space-y-1.5">
                {envVars.map((ev, idx) => {
                  const declared = ev.declaredInTemplate;
                  const readers = (ev.readBy || []).join(', ') || 'no reader found';

                  return (
                    <div
                      key={ev.name}
                      className="grid grid-cols-[2rem_1fr_auto] items-center gap-2 p-2 rounded-lg border border-theme-border bg-theme-surface-active text-xs"
                    >
                      <span className="text-theme-text-muted font-mono tabular-nums text-xs select-none">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Key className="w-3.5 h-3.5 text-theme-text-muted shrink-0" aria-hidden="true" />
                          <code className="font-mono font-bold text-theme-text truncate" title={ev.name}>
                            {ev.name}
                          </code>
                        </div>
                        {ev.readBy && ev.readBy.length > 0 && (
                          <p className="text-xs text-theme-text-muted font-mono truncate mt-0.5" title={`read by ${readers}`}>
                            read by {readers}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 flex items-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${declared
                              ? 'border-forest dark:border-lime text-forest dark:text-lime bg-theme-surface'
                              : 'border-theme-border text-theme-text-muted bg-theme-surface'
                            }`}
                        >
                          {declared ? 'declared' : 'not declared'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CollapsibleContainer>
          </div>
        )}

        {/* Note when no package.json */}
        {inventory.note && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg border border-theme-border bg-theme-surface-active text-xs text-theme-text-muted">
            <FileWarning className="w-4 h-4 shrink-0 text-theme-text-muted mt-0.5" aria-hidden="true" />
            <span>{inventory.note}</span>
          </div>
        )}
      </div>
    </Card>
  );
};
