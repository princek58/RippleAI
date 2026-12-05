import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import type {
  RequestJourney,
  JourneyStepType,
  Confidence,
} from '../../../../shared/types.js';
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge.js';
import {
  Layout,
  Globe,
  FileCode,
  Server,
  Cpu,
  Layers,
  Database,
  Settings,
  AlertTriangle,
  Play,
  Pause,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';

export interface JourneyStepperProps {
  journeys: RequestJourney[];
  brokenCalls?: RequestJourney[];
  defaultJourneyId?: string | null;
  onSelectJourney?: (journey: RequestJourney) => void;
}

export function getStepIcon(type: JourneyStepType) {
  switch (type) {
    case 'client_component':
      return <Layout className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'api_endpoint':
      return <Globe className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'route_handler':
      return <FileCode className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'server_mount':
      return <Server className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'service':
      return <Cpu className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'model':
      return <Layers className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'database':
      return <Database className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    case 'config':
      return <Settings className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
    default:
      return <FileCode className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />;
  }
}

export function formatStepTypeLabel(type: JourneyStepType): string {
  switch (type) {
    case 'client_component':
      return 'Client component';
    case 'api_endpoint':
      return 'API endpoint';
    case 'route_handler':
      return 'Route handler';
    case 'server_mount':
      return 'Server mount (branch)';
    case 'service':
      return 'Service';
    case 'model':
      return 'Model';
    case 'database':
      return 'Database client';
    case 'config':
      return 'Environment variable';
    default:
      return type;
  }
}

export function formatRelationWord(relation?: string): string {
  if (!relation) return '';
  switch (relation) {
    case 'calls':
      return 'calls';
    case 'serves':
      return 'served by';
    case 'imports':
      return 'imports';
    case 'mounts':
      return 'mounted by';
    case 'reads':
      return 'reads';
    default:
      return relation;
  }
}

export function getLineStyleClass(confidence?: Confidence): string {
  switch (confidence) {
    case 'Likely':
      return 'border-dashed';
    case 'Unknown':
      return 'border-dotted';
    case 'Detected':
    default:
      return 'border-solid';
  }
}

export const JourneyStepper: React.FC<JourneyStepperProps> = ({
  journeys,
  brokenCalls = [],
  defaultJourneyId,
  onSelectJourney,
}) => {
  // Combine journeys and brokenCalls for picker
  const allJourneys = useMemo(() => {
    return [...journeys, ...brokenCalls];
  }, [journeys, brokenCalls]);

  // Default selection: journey with most steps
  const initialJourneyId = useMemo(() => {
    if (defaultJourneyId && allJourneys.some((j) => j.id === defaultJourneyId)) {
      return defaultJourneyId;
    }
    if (allJourneys.length === 0) return null;
    let chosen = allJourneys[0];
    for (let i = 1; i < allJourneys.length; i++) {
      if (allJourneys[i].steps.length > chosen.steps.length) {
        chosen = allJourneys[i];
      }
    }
    return chosen.id;
  }, [allJourneys, defaultJourneyId]);

  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(initialJourneyId);
  const activeJourney = useMemo(() => {
    return allJourneys.find((j) => j.id === selectedJourneyId) || allJourneys[0] || null;
  }, [allJourneys, selectedJourneyId]);

  const [selectedStepIndex, setSelectedStepIndex] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isHoveredOrFocused, setIsHoveredOrFocused] = useState<boolean>(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false);

  // Check prefers-reduced-motion media query
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);

  // When journey changes, reset step to 1 and stop play
  useEffect(() => {
    setSelectedStepIndex(1);
    setIsPlaying(false);
  }, [selectedJourneyId]);

  const totalSteps = activeJourney?.steps?.length || 0;

  // Auto-play timer: 1.2s interval
  useEffect(() => {
    if (!isPlaying || prefersReducedMotion || isHoveredOrFocused) return;

    const timer = setInterval(() => {
      setSelectedStepIndex((prev) => {
        if (prev >= totalSteps) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1200);

    return () => clearInterval(timer);
  }, [isPlaying, prefersReducedMotion, isHoveredOrFocused, totalSteps]);

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedStepIndex((prev) => Math.min(totalSteps, prev + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedStepIndex((prev) => Math.max(1, prev - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSelectedStepIndex(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSelectedStepIndex(totalSteps);
      }
    },
    [totalSteps]
  );

  const selectedStep = useMemo(() => {
    if (!activeJourney || !activeJourney.steps) return null;
    return (
      activeJourney.steps.find((s) => s.stepIndex === selectedStepIndex) ||
      activeJourney.steps[0]
    );
  }, [activeJourney, selectedStepIndex]);

  // Count only main-chain steps (non server_mount)
  const mainChainSteps = useMemo(() => {
    return (activeJourney?.steps || []).filter((s) => s.type !== 'server_mount');
  }, [activeJourney]);

  const mainChainTotal = mainChainSteps.length;

  const currentMainIndex = useMemo(() => {
    if (!selectedStep) return 1;
    if (selectedStep.type === 'server_mount') return null;
    const idx = mainChainSteps.findIndex((s) => s.stepIndex === selectedStep.stepIndex);
    return idx >= 0 ? idx + 1 : 1;
  }, [mainChainSteps, selectedStep]);

  if (!activeJourney) {
    return (
      <div className="p-4 rounded-lg border border-theme-border bg-theme-surface text-center text-theme-text-muted text-sm">
        No request journeys available to display.
      </div>
    );
  }

  const isBrokenJourney = brokenCalls.some((b) => b.id === activeJourney.id);
  const findingId = activeJourney.findingId;

  return (
    <div
      className="space-y-4"
      onMouseEnter={() => setIsHoveredOrFocused(true)}
      onMouseLeave={() => setIsHoveredOrFocused(false)}
      onFocus={() => setIsHoveredOrFocused(true)}
      onBlur={() => setIsHoveredOrFocused(false)}
    >
      {/* 1. Journey Picker */}
      <div>
        <h4 className="font-medium text-xs uppercase tracking-wider text-theme-text-muted mb-2">
          Select a Request Flow ({allJourneys.length})
        </h4>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Request journeys">
          {allJourneys.map((j) => {
            const isSelected = activeJourney.id === j.id;
            const isUnresolved =
              j.method === 'Unknown' ||
              j.confidence === 'Unknown' ||
              (j.unresolvedNotes && j.unresolvedNotes.length > 0) ||
              brokenCalls.some((b) => b.id === j.id);

            return (
              <button
                key={j.id}
                type="button"
                aria-label={`${j.method} ${j.endpoint}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedJourneyId(j.id);
                  onSelectJourney?.(j);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-theme-accent ${isSelected
                    ? 'border-theme-border font-semibold bg-theme-surface-active text-theme-text'
                    : 'border-theme-border hover:bg-theme-surface-active text-theme-text'
                  }`}
              >
                <span className="font-mono px-1 py-0.5 rounded bg-theme-surface border border-theme-border text-xs">
                  {j.method}
                </span>
                <span className="truncate max-w-[180px] sm:max-w-none">{j.endpoint}</span>
                {isUnresolved && (
                  <span
                    data-testid="unknown-mark"
                    className="px-1 py-0.2 rounded bg-theme-surface text-xs text-theme-text-muted border border-theme-border"
                  >
                    Unknown
                  </span>
                )}
                <span className="text-theme-text-muted text-xs font-mono">
                  <span>· </span>
                  <span>{j.steps.length} {j.steps.length === 1 ? 'step' : 'steps'}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Controls & Detail Strip */}
      <div className="p-3 rounded-lg border border-theme-border bg-theme-surface flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2" data-testid="stepper-detail-strip">
          <div className="font-medium text-theme-text" data-testid="stepper-step-count">
            {selectedStep?.type === 'server_mount'
              ? 'Branch'
              : `Step ${currentMainIndex} of ${mainChainTotal}`}
          </div>
          {selectedStep && (
            <div className="text-theme-text-muted flex items-center gap-1.5">
              <span>·</span>
              <span className="font-medium text-theme-text text-xs" data-testid="stepper-type-label">
                {formatStepTypeLabel(selectedStep.type)}
              </span>
              {selectedStep.relationToNext && (
                <>
                  <span>·</span>
                  <span className="text-theme-text font-medium">
                    {formatRelationWord(selectedStep.relationToNext)}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {prefersReducedMotion ? (
            <span className="text-xs text-theme-text-muted italic">
              Auto-play disabled (reduced motion)
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              disabled={prefersReducedMotion}
              aria-label={isPlaying ? 'Pause play through' : 'Play through request steps'}
              className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1 rounded border border-theme-border bg-theme-surface-active hover:bg-theme-surface text-theme-text font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-theme-accent"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
                  <span>Play through</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedStepIndex(1);
              setIsPlaying(false);
            }}
            aria-label="Reset to step 1"
            className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1 rounded border border-theme-border hover:bg-theme-surface-active text-theme-text-muted transition-colors focus:outline-none focus:ring-2 focus:ring-theme-accent"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 3. Stepper Vertical Track */}
      <ol
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-label="Journey steps"
        className="relative focus:outline-none focus:ring-2 focus:ring-theme-accent rounded-lg p-2"
      >
        {activeJourney.steps.map((step, idx) => {
          const isSelected = step.stepIndex === selectedStepIndex;
          const isMount = step.type === 'server_mount';
          const relation = formatRelationWord(step.relationToNext);
          const isNamedOnly = step.type === 'config';
          const isLastStep = idx === activeJourney.steps.length - 1;

          // If step is server_mount, render as an indented side branch
          if (isMount) {
            return (
              <li
                key={`mount-${step.stepIndex}`}
                data-testid="server-mount-branch"
                onClick={() => setSelectedStepIndex(step.stepIndex)}
                className="relative my-3 ml-6 pl-6 border-l-2 border-theme-border focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded cursor-pointer"
              >
                {/* Horizontal stub connecting to handler */}
                <div
                  className="absolute -left-[2px] top-4 w-5 h-0.5 bg-theme-border"
                  aria-hidden="true"
                />

                <span className="text-xs font-semibold text-theme-text-muted uppercase tracking-wider mb-1 block">
                  mounted by
                </span>

                <div
                  data-testid="server-mount-step"
                  aria-current={isSelected ? 'step' : undefined}
                  style={
                    isSelected
                      ? {
                        boxShadow:
                          '0 0 12px color-mix(in srgb, var(--theme-accent) 30%, transparent)',
                      }
                      : undefined
                  }
                  className={`p-3 rounded-lg border transition-all duration-150 ${isSelected
                      ? 'border-theme-accent bg-theme-surface'
                      : 'border-theme-border bg-theme-surface-active hover:border-theme-border'
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {getStepIcon(step.type)}
                      <span className="font-medium text-xs text-theme-text truncate" title={step.label}>
                        {step.label}
                      </span>
                      <span className="sr-only">({step.type})</span>
                    </div>
                    <ConfidenceBadge confidence={step.confidence} />
                  </div>
                  <div
                    className="text-xs font-mono text-theme-text-muted break-all min-w-0 mt-1"
                    title={step.path}
                  >
                    {step.path}
                  </div>
                </div>
              </li>
            );
          }

          const lineStyleClass = getLineStyleClass(step.confidence);

          return (
            <li
              key={`step-${step.stepIndex}`}
              aria-current={isSelected ? 'step' : undefined}
              onClick={() => setSelectedStepIndex(step.stepIndex)}
              className="relative pl-10 pb-6 last:pb-2 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
            >
              {/* Connecting line to next step */}
              {!isLastStep && (
                <div
                  data-confidence={step.confidence}
                  className={`absolute left-4 top-8 bottom-0 w-0 border-l-2 ${lineStyleClass} border-theme-border transition-all duration-200`}
                  aria-hidden="true"
                >
                  {/* Relation label on the line */}
                  {relation && (
                    <div className="absolute left-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-theme-surface border border-theme-border text-xs font-medium text-theme-text-muted whitespace-nowrap shadow-sm">
                      {relation}
                    </div>
                  )}
                </div>
              )}

              {/* Step indicator dot */}
              <div
                className={`absolute left-4 top-3 -translate-x-1/2 w-6 h-6 rounded-full border flex items-center justify-center font-mono text-xs font-bold transition-colors ${isSelected
                    ? 'border-theme-accent bg-theme-accent text-theme-near-black-green ring-2 ring-theme-accent'
                    : 'border-theme-border bg-theme-surface text-theme-text'
                  }`}
              >
                {step.stepIndex}
              </div>

              {/* Step card */}
              <div
                style={
                  isSelected
                    ? {
                      boxShadow:
                        '0 0 12px color-mix(in srgb, var(--theme-accent) 30%, transparent)',
                    }
                    : undefined
                }
                className={`p-3 rounded-lg border transition-all duration-150 ${isSelected
                    ? 'border-theme-accent bg-theme-surface'
                    : 'border-theme-border bg-theme-surface-active hover:bg-theme-surface'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {getStepIcon(step.type)}
                    <span className="font-semibold text-xs text-theme-text truncate" title={step.label}>
                      {step.label}
                    </span>
                    <span className="sr-only">({step.type})</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {step.line && (
                      <span className="text-xs font-mono text-theme-text-muted">
                        line {step.line}
                      </span>
                    )}
                    <ConfidenceBadge confidence={step.confidence} />
                  </div>
                </div>

                {/* Path info */}
                {!isNamedOnly && step.path && step.path !== step.label && (
                  <div
                    className="text-xs font-mono text-theme-text-muted break-all min-w-0 mt-1"
                    title={step.path}
                  >
                    {step.path}
                  </div>
                )}

                {/* Config readers display */}
                {step.type === 'config' && step.label.includes('(read by') && (
                  <div className="text-xs text-theme-text-muted mt-1 italic">
                    Loaded from environment
                  </div>
                )}
              </div>
            </li>
          );
        })}

        {/* Broken-call missing handler end cap */}
        {isBrokenJourney && (
          <li className="relative pl-10 pt-2" data-testid="broken-end-cap">
            <div className="absolute left-4 top-4 -translate-x-1/2 w-6 h-6 rounded-full border border-dashed border-severity-medium bg-theme-surface flex items-center justify-center">
              <AlertTriangle className="w-3.5 h-3.5 text-severity-medium" aria-hidden="true" />
            </div>

            <div className="p-3 rounded-lg border border-dashed border-severity-medium bg-theme-surface-active space-y-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-xs text-severity-medium">
                  no matching handler
                </span>
                <span className="px-1.5 py-0.5 rounded bg-theme-surface border border-theme-border font-mono text-xs text-theme-text-muted">
                  broken endpoint
                </span>
              </div>

              {activeJourney.unresolvedNotes && activeJourney.unresolvedNotes[0] && (
                <p className="text-xs text-theme-text-muted">
                  {activeJourney.unresolvedNotes[0]}
                </p>
              )}

              {findingId && (
                <div className="pt-1">
                  <Link
                    to={`/app/investigations?finding=${encodeURIComponent(findingId)}`}
                    className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 text-xs font-semibold text-theme-primary hover:underline"
                  >
                    <span>See the finding</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </li>
        )}
      </ol>

      {/* 4. Database Access Note & Unresolved Notes Summary */}
      {activeJourney.databaseAccess && activeJourney.databaseAccess.detected && (
        <div className="p-3 rounded-lg border border-theme-border bg-theme-surface text-xs space-y-1">
          <div className="font-semibold text-theme-text flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
            <span>Database Access</span>
          </div>
          <p className="text-theme-text-muted">
            {activeJourney.databaseAccess.note}
          </p>
        </div>
      )}
    </div>
  );
};
