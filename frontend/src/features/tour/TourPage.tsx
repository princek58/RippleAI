import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useProjects } from '../../lib/projectContext.js';
import type { ProjectTourResponse } from '../../../../shared/types.js';
import { getProjectTour, ApiClientError } from './tourApi.js';
import { SectionMadeOf } from './SectionMadeOf.js';
import { SectionConnect } from './SectionConnect.js';
import { SectionRequestTravels } from './SectionRequestTravels.js';
import { SectionPatterns } from './SectionPatterns.js';
import { SectionWalkthrough } from './SectionWalkthrough.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Button } from '../../components/ui/Button.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import { SeverityBadge } from '../../components/ui/SeverityBadge.js';
import {
  FolderOpen,
  Compass,
  AlertCircle,
  RefreshCw,
  Clock,
  ArrowRight,
  ArrowLeft,
  Download,
} from 'lucide-react';
import {
  buildTourMarkdown,
  sanitizeTourFileName,
  type TourExportNarrative,
} from './buildTourMarkdown.js';

type TourErrorCode = 'SCAN_REQUIRED' | 'PROJECT_FILES_MISSING' | '404' | 'GENERIC';

interface TourErrorState {
  code: TourErrorCode;
  message: string;
}

export const TourPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedProjectId, selectedProject, isLoading: isProjectLoading } = useProjects();

  const [tour, setTour] = useState<ProjectTourResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<TourErrorState | null>(null);
  const [activeNarrative, setActiveNarrative] = useState<TourExportNarrative | null>(null);

  const handleDownloadMarkdown = useCallback(() => {
    if (!tour) return;
    const markdown = buildTourMarkdown(tour, activeNarrative);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeTourFileName(selectedProject?.name || 'project-tour');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [tour, activeNarrative, selectedProject]);

  const fetchTour = useCallback(async (projectId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getProjectTour(projectId);
      setTour(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (
          err.code === 'SCAN_REQUIRED' ||
          err.status === 409 ||
          err.message?.includes('SCAN_REQUIRED')
        ) {
          setError({
            code: 'SCAN_REQUIRED',
            message: 'Scan this project first',
          });
          return;
        }
        if (
          err.code === 'PROJECT_FILES_MISSING' ||
          err.message?.includes('PROJECT_FILES_MISSING')
        ) {
          setError({
            code: 'PROJECT_FILES_MISSING',
            message: 'Project files are missing. Upload the ZIP again.',
          });
          return;
        }
        if (err.status === 404) {
          setError({
            code: '404',
            message: 'Project not found',
          });
          return;
        }
      }
      setError({
        code: 'GENERIC',
        message: err instanceof Error ? err.message : 'Failed to load project tour',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      fetchTour(selectedProjectId);
    } else {
      setTour(null);
      setError(null);
    }
  }, [selectedProjectId, fetchTour]);

  // State 1: No project selected
  if (!isProjectLoading && (!selectedProjectId || !selectedProject)) {
    return (
      <div className="w-full py-4 space-y-4">
        <div>
          <Link
            to="/app/overview"
            data-testid="tour-back-to-overview-link"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-1 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to overview</span>
          </Link>
        </div>
        <EmptyState
          icon={<FolderOpen className="w-6 h-6" aria-hidden="true" />}
          title="No project selected"
          description="Select a project to explore its tour."
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate('/app/projects')}
              className="gap-1.5"
            >
              <span>Go to Projects</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          }
        />
      </div>
    );
  }

  // State 2: Loading skeleton
  if (isProjectLoading || isLoading) {
    return (
      <div className="w-full space-y-6" aria-busy="true" aria-label="Loading project tour">
        {/* Header Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl border border-theme-border bg-theme-surface">
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-44 rounded-lg" />
          </div>
        </div>

        {/* Findings Strip Skeleton */}
        <div className="p-4 rounded-xl border border-theme-border bg-theme-surface space-y-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
          </div>
        </div>

        {/* Two-Column Skeletons */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="space-y-6">
            <Skeleton className="h-80 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
          <div className="space-y-6">
            <Skeleton className="h-80 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>

        {/* Walkthrough Skeleton */}
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  // State 3: Error states
  if (error) {
    if (error.code === 'SCAN_REQUIRED') {
      return (
        <div className="w-full py-4 space-y-4">
          <div>
            <Link
              to="/app/overview"
              data-testid="tour-back-to-overview-link"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-1 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to overview</span>
            </Link>
          </div>
          <EmptyState
            icon={<Compass className="w-6 h-6 text-theme-text-muted" aria-hidden="true" />}
            title="Scan this project first"
            description="The tour is built from static scan results. Please scan this project to generate the tour."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/app/projects')}
                className="gap-1.5"
              >
                <span>Go to Projects</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            }
          />
        </div>
      );
    }

    if (error.code === 'PROJECT_FILES_MISSING') {
      return (
        <div className="w-full py-4 space-y-4">
          <div>
            <Link
              to="/app/overview"
              data-testid="tour-back-to-overview-link"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-1 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to overview</span>
            </Link>
          </div>
          <EmptyState
            icon={<AlertCircle className="w-6 h-6 text-theme-text-muted" aria-hidden="true" />}
            title="Project files are missing. Upload the ZIP again."
            description="The stored code files for this project cannot be found on disk."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/app/projects')}
                className="gap-1.5"
              >
                <span>Go to Projects</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            }
          />
        </div>
      );
    }

    if (error.code === '404') {
      return (
        <div className="w-full py-4 space-y-4">
          <div>
            <Link
              to="/app/overview"
              data-testid="tour-back-to-overview-link"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-1 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to overview</span>
            </Link>
          </div>
          <EmptyState
            icon={<AlertCircle className="w-6 h-6 text-theme-text-muted" aria-hidden="true" />}
            title="Project not found"
            description="The selected project could not be found or has been deleted."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/app/projects')}
              >
                Go to Projects
              </Button>
            }
          />
        </div>
      );
    }

    // Generic Error with Retry
    return (
      <div className="w-full py-4 space-y-4">
        <div>
          <Link
            to="/app/overview"
            data-testid="tour-back-to-overview-link"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-1 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to overview</span>
          </Link>
        </div>
        <EmptyState
          icon={<AlertCircle className="w-6 h-6 text-theme-text-muted" aria-hidden="true" />}
          title="Something went wrong"
          description={error.message}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => selectedProjectId && fetchTour(selectedProjectId)}
              className="gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          }
        />
      </div>
    );
  }

  if (!tour) return null;

  const formattedDate = new Date(tour.generatedAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const groupedFindings = (() => {
    if (!tour.topFindings || tour.topFindings.length === 0) return [];
    const map = new Map<string, { finding: (typeof tour.topFindings)[0]; count: number }>();
    for (const f of tour.topFindings) {
      const key = `${f.title}:::${f.path}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { finding: f, count: 1 });
      }
    }
    return Array.from(map.values()).slice(0, 6);
  })();

  return (
    <div className="w-full min-w-0 overflow-x-clip space-y-6">
      {/* Back to overview navigation link */}
      <div>
        <Link
          to="/app/overview"
          data-testid="tour-back-to-overview-link"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-theme-text-muted hover:text-theme-text focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded-md px-1.5 py-1 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to overview</span>
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl border border-theme-border bg-theme-surface">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Compass className="w-6 h-6 text-theme-text" aria-hidden="true" />
            <h1 className="font-heading font-bold text-xl sm:text-2xl text-theme-text">
              Project Tour
            </h1>
          </div>
          <p className="text-xs text-theme-text-muted flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Generated: {formattedDate}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {tour.findingsSummary && (
            <div className="text-xs text-theme-text-muted flex items-center gap-1 font-mono tabular-nums">
              <span className="font-medium text-theme-text">
                {tour.findingsSummary.bySeverity.high} high,{' '}
                {tour.findingsSummary.bySeverity.medium} medium,{' '}
                {tour.findingsSummary.bySeverity.low} low
              </span>
            </div>
          )}
          {/* Read, not run Badge */}
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border border-theme-border bg-theme-surface-active text-theme-text shadow-sm">
            Read, not run
          </span>

          {/* Download tour Markdown button */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleDownloadMarkdown}
            data-testid="download-tour-markdown-btn"
            className="gap-1.5"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download tour (Markdown)</span>
          </Button>
        </div>
      </div>

      {/* Sticky "On this page" section index on wide screens (xl+, hidden below xl) */}
      <nav
        aria-label="Tour sections"
        className="hidden xl:flex items-center gap-2 px-3 py-2 rounded-lg border border-theme-border bg-theme-surface sticky top-16 z-20 text-xs text-theme-text-muted shadow-xs"
      >
        <span className="font-semibold text-theme-text px-1 uppercase tracking-wider text-xs app-micro-label">
          On this page:
        </span>
        {groupedFindings.length > 0 && (
          <a
            href="#tour-findings"
            className="px-2 py-1 rounded hover:bg-theme-surface-active hover:text-theme-text transition-colors"
          >
            Findings
          </a>
        )}
        <a
          href="#tour-section-made-of"
          className="px-2 py-1 rounded hover:bg-theme-surface-active hover:text-theme-text transition-colors"
        >
          Made of
        </a>
        <a
          href="#tour-section-connect"
          className="px-2 py-1 rounded hover:bg-theme-surface-active hover:text-theme-text transition-colors"
        >
          How parts connect
        </a>
        <a
          href="#tour-section-request-travels"
          className="px-2 py-1 rounded hover:bg-theme-surface-active hover:text-theme-text transition-colors"
        >
          Routes & requests
        </a>
        <a
          href="#tour-section-patterns"
          className="px-2 py-1 rounded hover:bg-theme-surface-active hover:text-theme-text transition-colors"
        >
          Patterns
        </a>
        <a
          href="#tour-section-walkthrough"
          className="px-2 py-1 rounded hover:bg-theme-surface-active hover:text-theme-text transition-colors"
        >
          Walkthrough
        </a>
      </nav>

      {/* Findings Strip (topFindings grouped) */}
      {groupedFindings.length > 0 && (
        <div
          id="tour-findings"
          data-testid="tour-findings-strip"
          className="p-4 rounded-xl border border-theme-border bg-theme-surface space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-theme-text-muted" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-theme-text">Findings needing attention</h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/investigations')}
              className="text-xs text-theme-text-muted hover:text-theme-text flex items-center gap-1 transition-colors"
            >
              <span>View all investigations</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {groupedFindings.map(({ finding, count }, idx) => (
              <div
                key={`${finding.path}-${finding.title}-${idx}`}
                className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-theme-border bg-theme-surface-active text-xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <SeverityBadge severity={finding.severity as any} size="sm" />
                    <span className="font-medium text-theme-text truncate" title={finding.title}>
                      {finding.title}
                    </span>
                    {count > 1 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-theme-surface text-xs font-semibold text-theme-text border border-theme-border tabular-nums">
                        (x{count})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-theme-text-muted font-mono truncate" title={finding.path}>
                    {finding.path}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/app/investigations?path=${encodeURIComponent(finding.path)}`)}
                  aria-label={`Investigate ${finding.title}`}
                  className="p-1 rounded hover:bg-theme-surface text-theme-text-muted hover:text-theme-text shrink-0"
                >
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two-column layout with independent stacks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column Stack: Made of + Request travels */}
        <div className="space-y-6 min-w-0">
          <div id="tour-section-made-of">
            <SectionMadeOf
              inventory={tour.inventory}
              envVariables={tour.envVariables}
              routesAnalysed={tour.architecture?.style?.name === 'Python project (imports and web routes analysed)'}
            />
          </div>
          <div id="tour-section-request-travels">
            <SectionRequestTravels
              journeys={tour.requestJourneys}
              brokenCalls={tour.brokenCalls}
              skippedRoutes={tour.skippedRoutes}
            />
          </div>
        </div>

        {/* Right Column Stack: Connect + Patterns (sticky on lg+) */}
        <div className="space-y-6 min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto slim-scrollbar self-start">
          <div id="tour-section-connect">
            <SectionConnect architecture={tour.architecture} />
          </div>
          <div id="tour-section-patterns">
            <SectionPatterns patterns={tour.patterns} />
          </div>
        </div>
      </div>

      {/* Section E (Walkthrough) & F (Not Checked) */}
      <div id="tour-section-walkthrough">
        <SectionWalkthrough
          projectId={tour.projectId}
          initialWalkthrough={tour.walkthrough}
          onNarrativeChange={setActiveNarrative}
        />
      </div>
    </div>
  );
};

export default TourPage;
