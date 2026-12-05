import React from 'react';
import { Link } from 'react-router-dom';
import { Compass, ArrowRight, Layers, ArrowUpRight, ShieldAlert } from 'lucide-react';
import { Card } from '../../components/ui/Card.js';
import { useProjectsOptional } from '../../lib/projectContext.js';
import type { ProjectSummary } from '../../../../shared/types.js';

export interface ProjectTourCardProps {
  summary?: ProjectSummary | null;
  className?: string;
}

export const ProjectTourCard: React.FC<ProjectTourCardProps> = ({ summary, className = '' }) => {
  const context = useProjectsOptional();
  const selectedProjectId = context?.selectedProjectId;
  const tourUrl = selectedProjectId
    ? `/app/tour?projectId=${encodeURIComponent(selectedProjectId)}`
    : '/app/tour';

  const filesCount = summary?.counts?.files ?? 0;
  const modulesCount = summary?.affectedModules?.length ?? 0;
  const findingsCount = summary?.kpi?.openFindings ?? 0;

  const statsText = summary
    ? `${filesCount} files · ${modulesCount} modules · ${findingsCount} findings needing attention`
    : 'Guided architecture breakdown · components · findings';

  return (
    <Card
      className={`p-5 space-y-4 h-full flex flex-col justify-start border-forest/20 dark:border-lime/20 shadow-xs hover:border-forest/40 dark:hover:border-lime/40 transition-colors ${className}`}
      data-testid="project-tour-card"
    >
      <div className="flex items-center justify-between border-b border-theme-border pb-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-forest/10 dark:bg-lime/10 text-forest dark:text-lime flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4" aria-hidden="true" />
          </div>
          <h3 className="font-heading font-semibold text-sm text-theme-text uppercase tracking-wider">
            Project Tour
          </h3>
        </div>
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-theme-surface-active text-theme-text-muted border border-theme-border">
          Read, not run
        </span>
      </div>

      <div className="space-y-3">
        <p className="text-xs text-theme-text-muted leading-relaxed">
          A guided, read-only tour of this project: what it is made of, how a request travels, and what needs attention.
        </p>

        {summary && (
          <p className="text-xs font-medium text-forest dark:text-lime tabular-nums bg-forest/5 dark:bg-lime/5 px-2.5 py-1.5 rounded-lg border border-forest/15 dark:border-lime/15">
            {statsText}
          </p>
        )}

        <ul className="space-y-1.5 text-xs text-theme-text-muted">
          <li className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
            <span>Architecture breakdown & components</span>
          </li>
          <li className="flex items-center gap-2">
            <ArrowUpRight className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
            <span>Environment variables & request journeys</span>
          </li>
          <li className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-forest dark:text-lime shrink-0" aria-hidden="true" />
            <span>Prioritized findings with evidence</span>
          </li>
        </ul>
      </div>

      <div className="pt-1">
        <Link
          to={tourUrl}
          data-testid="open-tour-button"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-forest text-cream dark:bg-lime dark:text-forest hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-all duration-150 shadow-xs"
        >
          <span>Open the tour</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
};
