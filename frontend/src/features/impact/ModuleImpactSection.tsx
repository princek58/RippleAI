import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  AlertCircle,
  RefreshCw,
  HelpCircle,
} from 'lucide-react';
import { api, ApiClientError, getFriendlyErrorMessage } from '../../lib/api.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import type { ProjectModuleItem, ModuleImpactResult } from '../../../../shared/types.js';

export interface ModuleImpactSectionProps {
  projectId: string;
  initialModuleId?: string;
  onNavigateFocus?: (nodeId: string) => void;
}

export const ModuleImpactSection: React.FC<ModuleImpactSectionProps> = ({
  projectId,
  initialModuleId,
}) => {
  const [modules, setModules] = useState<ProjectModuleItem[]>([]);
  const [isLoadingModules, setIsLoadingModules] = useState<boolean>(true);
  const [modulesError, setModulesError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(
    initialModuleId || null
  );
  const [lang, setLang] = useState<'en' | 'hi'>('en');

  const [impactData, setImpactData] = useState<ModuleImpactResult | null>(null);
  const [isLoadingImpact, setIsLoadingImpact] = useState<boolean>(false);
  const [impactError, setImpactError] = useState<string | null>(null);

  const [expandedWhy, setExpandedWhy] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<boolean>(false);

  // 1. Fetch modules list
  const fetchModules = useCallback(async () => {
    if (!projectId) return;
    setIsLoadingModules(true);
    setModulesError(null);
    try {
      const items = await api.getProjectModules(projectId);
      setModules(items);
      setIsLoadingModules(false);

      // Auto-select initialModuleId if provided, or first module if none selected
      if (initialModuleId && items.some((m) => m.id === initialModuleId)) {
        setSelectedModuleId(initialModuleId);
      } else if (!selectedModuleId && items.length > 0) {
        setSelectedModuleId(items[0].id);
      }
    } catch (err: unknown) {
      setIsLoadingModules(false);
      if (err instanceof ApiClientError) {
        setModulesError(err.message || getFriendlyErrorMessage(err));
      } else if (err instanceof Error) {
        setModulesError(err.message);
      } else {
        setModulesError('Backend is not reachable');
      }
    }
  }, [projectId, initialModuleId]);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  // 2. Fetch module impact when selectedModuleId or lang changes
  const fetchModuleImpact = useCallback(async () => {
    if (!projectId || !selectedModuleId) {
      setImpactData(null);
      return;
    }
    setIsLoadingImpact(true);
    setImpactError(null);
    try {
      const res = await api.getModuleImpact(projectId, selectedModuleId, { lang });
      setImpactData(res);
      setIsLoadingImpact(false);
    } catch (err: unknown) {
      setIsLoadingImpact(false);
      if (err instanceof ApiClientError) {
        setImpactError(err.message || getFriendlyErrorMessage(err));
      } else if (err instanceof Error) {
        setImpactError(err.message);
      } else {
        setImpactError('Backend is not reachable');
      }
    }
  }, [projectId, selectedModuleId, lang]);

  useEffect(() => {
    fetchModuleImpact();
  }, [fetchModuleImpact]);

  // 3. Filtered modules
  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter((m) => m.label.toLowerCase().includes(q));
  }, [modules, searchQuery]);

  // 4. Toggle Why drawer
  const toggleWhy = (modId: string) => {
    setExpandedWhy((prev) => {
      const next = new Set(prev);
      if (next.has(modId)) {
        next.delete(modId);
      } else {
        next.add(modId);
      }
      return next;
    });
  };

  // 5. Handle Copy Explanation
  const handleCopy = async () => {
    if (!impactData?.explanation) return;
    try {
      await navigator.clipboard.writeText(impactData.explanation);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is not available
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search Input & Language Toggle */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-theme-text-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            data-testid="module-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search modules..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-theme-bg border border-theme-border text-theme-text placeholder:text-theme-text-muted focus:outline-none focus:ring-2 focus:ring-forest dark:focus:ring-lime"
          />
        </div>

        {/* Language Toggle: English | Hinglish */}
        <div data-testid="impact-lang-toggle" className="inline-flex p-1 rounded-xl bg-theme-bg border border-theme-border self-start sm:self-auto">
          <button
            type="button"
            data-testid="impact-lang-en"
            onClick={() => setLang('en')}
            className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${
              lang === 'en'
                ? 'bg-theme-surface text-theme-text shadow-xs font-semibold'
                : 'text-theme-text-muted hover:text-theme-text'
            }`}
          >
            English
          </button>
          <button
            type="button"
            data-testid="impact-lang-hi"
            onClick={() => setLang('hi')}
            className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${
              lang === 'hi'
                ? 'bg-theme-surface text-theme-text shadow-xs font-semibold'
                : 'text-theme-text-muted hover:text-theme-text'
            }`}
          >
            Hinglish
          </button>
        </div>
      </div>

      {/* Modules Horizontal / Grid Selection Bar */}
      <div>
        <div className="text-xs font-semibold text-theme-text-muted uppercase tracking-wider mb-2">
          Select Module ({modules.length})
        </div>

        {isLoadingModules && (
          <div data-testid="modules-loading-skeleton" className="flex gap-2 overflow-x-auto pb-2">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-14 w-32 shrink-0 rounded-xl" />
            ))}
          </div>
        )}

        {!isLoadingModules && modulesError && (
          <div className="p-3 rounded-xl border border-severity-critical bg-theme-bg text-theme-text flex items-center justify-between text-xs">
            <span className="text-severity-critical">{modulesError}</span>
            <button
              type="button"
              onClick={fetchModules}
              className="px-2 py-1 rounded bg-theme-surface border border-theme-border text-xs flex items-center gap-1 hover:bg-theme-surface-active"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {!isLoadingModules && !modulesError && (
          <div
            data-testid="module-list"
            className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin"
          >
            {filteredModules.map((mod) => {
              const isSelected = mod.id === selectedModuleId;
              return (
                <button
                  key={mod.id}
                  type="button"
                  data-testid={`module-item-${mod.label}`}
                  onClick={() => setSelectedModuleId(mod.id)}
                  className={`shrink-0 p-2.5 rounded-xl border text-left transition-all ${
                    isSelected
                      ? 'border-forest dark:border-lime bg-theme-surface shadow-xs ring-1 ring-forest dark:ring-lime'
                      : 'border-theme-border bg-theme-surface hover:bg-theme-surface-active text-theme-text'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs text-theme-text">
                    <Layers className="w-3.5 h-3.5 text-forest dark:text-lime" aria-hidden="true" />
                    <span>{mod.label}</span>
                  </div>
                  <div className="text-2xs text-theme-text-muted mt-1">
                    {mod.fileCount} {mod.fileCount === 1 ? 'file' : 'files'}
                  </div>
                  <div className="text-2xs text-theme-text-muted">
                    {mod.directDependentsCount} dependents
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Module Impact Content */}
      <div className="space-y-4 pt-2">
        {isLoadingImpact && (
          <div className="space-y-3">
            <Skeleton className="h-6 w-48 rounded-lg" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
        )}

        {!isLoadingImpact && impactError && (
          <div
            data-testid="impact-error-banner"
            className="p-4 rounded-xl border border-severity-critical bg-theme-bg text-theme-text space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-severity-critical shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-sm">Module impact error</p>
                <p className="text-xs text-theme-text-muted mt-0.5">{impactError}</p>
              </div>
            </div>
            <button
              type="button"
              data-testid="impact-retry-btn"
              onClick={fetchModuleImpact}
              className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg bg-theme-surface border border-theme-border text-xs font-semibold text-theme-text hover:bg-theme-surface-active transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {!isLoadingImpact && !impactError && impactData && (
          <>
            {/* Header: Selected Module & Totals */}
            <div className="p-3.5 rounded-xl border border-theme-border bg-theme-surface flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-heading font-bold text-sm text-theme-text">
                    Module: {impactData.module.label}
                  </span>
                  <span className="px-2 py-0.5 rounded text-2xs font-semibold bg-theme-bg border border-theme-border text-theme-text-muted">
                    {impactData.module.fileCount} {impactData.module.fileCount === 1 ? 'file' : 'files'}
                  </span>
                </div>
                <div className="text-xs text-theme-text-muted mt-0.5">
                  Reverse dependency impact (who breaks if this module changes)
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-center px-3 py-1.5 rounded-lg bg-theme-bg border border-theme-border">
                  <div className="text-xs font-bold text-theme-text">{impactData.totals.modules}</div>
                  <div className="text-2xs text-theme-text-muted uppercase">Modules</div>
                </div>
                <div className="text-center px-3 py-1.5 rounded-lg bg-theme-bg border border-theme-border">
                  <div className="text-xs font-bold text-theme-text">{impactData.totals.files}</div>
                  <div className="text-2xs text-theme-text-muted uppercase">Files</div>
                </div>
              </div>
            </div>

            {/* Explanation Box with Copy Button */}
            {impactData.explanation && (
              <div
                data-testid="impact-explanation-box"
                className="p-3.5 rounded-xl border border-theme-border bg-theme-bg space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-theme-text">
                    <span>Explanation ({lang === 'hi' ? 'Hinglish' : 'English'})</span>
                  </div>
                  <button
                    type="button"
                    data-testid="copy-explanation-btn"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-theme-surface border border-theme-border text-xs text-theme-text hover:bg-theme-surface-active transition-colors"
                    aria-label="Copy explanation to clipboard"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-forest dark:text-lime" />
                        <span className="text-forest dark:text-lime font-medium">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-theme-text-muted" />
                        <span>Copy explanation</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-theme-text leading-relaxed whitespace-pre-wrap">
                  {impactData.explanation}
                </p>
              </div>
            )}

            {/* Empty State: Totals modules === 0 */}
            {impactData.totals.modules === 0 && (
              <div
                data-testid="module-impact-empty"
                className="p-6 text-center text-theme-text-muted text-xs border border-dashed border-theme-border rounded-xl space-y-1"
              >
                <p className="font-semibold text-sm text-theme-text">No dependent modules</p>
                <p>No other modules depend on this module.</p>
              </div>
            )}

            {/* Ordered Rounds Breakdown */}
            {impactData.rounds.length > 0 && (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-theme-text-muted uppercase tracking-wider">
                  Impact Progression by Round
                </div>

                {impactData.rounds.map((round) => (
                  <div
                    key={round.round}
                    data-testid={`module-round-${round.round}`}
                    className="p-3.5 rounded-xl border border-theme-border bg-theme-surface space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-forest text-white dark:bg-lime dark:text-forest text-2xs font-bold flex items-center justify-center">
                          {round.round}
                        </span>
                        <span className="font-bold text-xs text-theme-text">
                          Round {round.round} (
                          {round.round === 1 ? 'Direct Dependents' : 'Transitive Dependents'})
                        </span>
                      </div>
                      <span className="text-2xs text-theme-text-muted font-medium">
                        {round.modules.length} {round.modules.length === 1 ? 'module' : 'modules'}
                      </span>
                    </div>

                    {/* Modules in this round */}
                    <div className="space-y-2">
                      {round.modules.map((m) => {
                        const isWhyOpen = expandedWhy.has(m.id);
                        return (
                          <div
                            key={m.id}
                            data-testid={`module-chip-${m.label}`}
                            className="p-3 rounded-lg border border-theme-border bg-theme-bg space-y-2"
                          >
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-theme-text">{m.label}</span>
                                <span className="text-2xs px-1.5 py-0.5 rounded bg-theme-surface border border-theme-border text-theme-text-muted">
                                  {m.fileCount} {m.fileCount === 1 ? 'file' : 'files'}
                                </span>
                              </div>

                              {m.evidence && m.evidence.length > 0 && (
                                <button
                                  type="button"
                                  data-testid="module-why-toggle"
                                  data-testid-why={`module-why-toggle-${m.label}`}
                                  onClick={() => toggleWhy(m.id)}
                                  className="inline-flex items-center gap-1 text-2xs font-semibold text-forest dark:text-lime hover:underline"
                                  aria-expanded={isWhyOpen}
                                >
                                  <HelpCircle className="w-3 h-3" aria-hidden="true" />
                                  <span>Why ({m.evidence.length})</span>
                                  {isWhyOpen ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>

                            {/* Why Evidence Drawer */}
                            {isWhyOpen && m.evidence && (
                              <div
                                data-testid="module-evidence-list"
                                className="pt-2 border-t border-theme-border space-y-1.5"
                              >
                                <div className="text-2xs font-semibold text-theme-text-muted uppercase">
                                  Evidence Connections:
                                </div>
                                <div className="space-y-1 max-h-48 overflow-y-auto">
                                  {m.evidence.map((ev, eIdx) => (
                                    <div
                                      key={eIdx}
                                      className="p-1.5 rounded bg-theme-surface border border-theme-border text-2xs font-code text-theme-text flex items-center justify-between gap-2"
                                    >
                                      <div className="truncate flex-1">
                                        <span className="font-semibold text-forest dark:text-lime">
                                          {ev.dependentPath}
                                        </span>
                                        <span className="text-theme-text-muted mx-1">→</span>
                                        <span>{ev.dependencyPath}</span>
                                      </div>
                                      <span className="text-2xs text-theme-text-muted shrink-0">
                                        ({ev.relation}
                                        {ev.line !== undefined && ev.line !== null
                                          ? `, line ${ev.line}`
                                          : ''}
                                        )
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Possibly Affected Section (Runtime / Dynamic) */}
            {impactData.possible.length > 0 && (
              <div
                data-testid="module-possible-block"
                className="p-3.5 rounded-xl border border-dashed border-theme-border bg-theme-surface space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded text-2xs font-bold uppercase bg-theme-bg border border-theme-border text-theme-text-muted">
                      Possible
                    </span>
                    <span className="font-bold text-xs text-theme-text">
                      Possibly Affected (Runtime / Unresolved)
                    </span>
                  </div>
                  <span className="text-2xs text-theme-text-muted font-medium">
                    {impactData.possible.length}{' '}
                    {impactData.possible.length === 1 ? 'module' : 'modules'}
                  </span>
                </div>

                <div className="space-y-2">
                  {impactData.possible.map((pm) => {
                    const isWhyOpen = expandedWhy.has(pm.id);
                    return (
                      <div
                        key={pm.id}
                        data-testid={`module-chip-${pm.label}`}
                        className="p-3 rounded-lg border border-theme-border bg-theme-bg space-y-2"
                      >
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-theme-text">{pm.label}</span>
                            <span className="text-2xs px-1.5 py-0.5 rounded bg-theme-surface border border-theme-border text-theme-text-muted">
                              {pm.fileCount} {pm.fileCount === 1 ? 'file' : 'files'}
                            </span>
                          </div>

                          {pm.evidence && pm.evidence.length > 0 && (
                            <button
                              type="button"
                              data-testid="module-why-toggle"
                              data-testid-why={`module-why-toggle-${pm.label}`}
                              onClick={() => toggleWhy(pm.id)}
                              className="inline-flex items-center gap-1 text-2xs font-semibold text-forest dark:text-lime hover:underline"
                              aria-expanded={isWhyOpen}
                            >
                              <HelpCircle className="w-3 h-3" aria-hidden="true" />
                              <span>Why ({pm.evidence.length})</span>
                              {isWhyOpen ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>

                        {/* Why Evidence Drawer */}
                        {isWhyOpen && pm.evidence && (
                          <div
                            data-testid="module-evidence-list"
                            className="pt-2 border-t border-theme-border space-y-1.5"
                          >
                            <div className="text-2xs font-semibold text-theme-text-muted uppercase">
                              Possible Connections:
                            </div>
                            <div className="space-y-1 max-h-48 overflow-y-auto">
                              {pm.evidence.map((ev, eIdx) => (
                                <div
                                  key={eIdx}
                                  className="p-1.5 rounded bg-theme-surface border border-theme-border text-2xs font-code text-theme-text flex items-center justify-between gap-2"
                                >
                                  <div className="truncate flex-1">
                                    <span className="font-semibold text-forest dark:text-lime">
                                      {ev.dependentPath}
                                    </span>
                                    <span className="text-theme-text-muted mx-1">→</span>
                                    <span>{ev.dependencyPath}</span>
                                  </div>
                                  <span className="text-2xs text-theme-text-muted shrink-0">
                                    ({ev.relation}
                                    {ev.line !== undefined && ev.line !== null
                                      ? `, line ${ev.line}`
                                      : ''}
                                    )
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
