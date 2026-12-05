import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  RequestJourney,
  TourSkippedRoute,
} from '../../../../shared/types.js';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Route, AlertTriangle, ExternalLink } from 'lucide-react';
import { JourneyStepper } from './JourneyStepper.js';

export interface SectionRequestTravelsProps {
  journeys: RequestJourney[];
  brokenCalls: RequestJourney[];
  skippedRoutes: TourSkippedRoute[];
}

const CollapsibleList: React.FC<{
  children: React.ReactNode;
  count: number;
  limit?: number;
}> = ({ children, count, limit = 8 }) => {
  const [expanded, setExpanded] = useState(false);
  const isOverflowing = count > limit;

  return (
    <div>
      <div
        className={`transition-all duration-200 ${
          isOverflowing && !expanded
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

export const SectionRequestTravels: React.FC<SectionRequestTravelsProps> = ({
  journeys,
  brokenCalls,
  skippedRoutes,
}) => {
  return (
    <Card className="flex flex-col h-full" data-testid="section-request-travels">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Route className="w-5 h-5 text-theme-text-muted" aria-hidden="true" />
          <CardTitle>How a request travels</CardTitle>
        </div>
      </CardHeader>

      <div className="space-y-6 text-sm">
        {/* Journey Stepper Component */}
        <JourneyStepper
          journeys={journeys}
          brokenCalls={brokenCalls}
        />

        {/* Calls that did not match (broken / unresolved) */}
        {brokenCalls && brokenCalls.length > 0 && (
          <div className="pt-2 border-t border-theme-border space-y-2">
            <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted">
              Calls that did not match ({brokenCalls.length})
            </h4>
            <CollapsibleList count={brokenCalls.length} limit={6}>
              <ul className="space-y-2">
                {brokenCalls.map((broken) => {
                  const step1 = broken.steps[0];
                  return (
                    <li
                      key={broken.id}
                      className="p-3 rounded-lg border border-theme-border bg-theme-surface space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AlertTriangle
                            className="w-4 h-4 text-theme-text-muted shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-mono font-medium text-theme-text">
                            {broken.title}
                          </span>
                        </div>
                        {broken.findingId && (
                          <Link
                            to={`/app/investigations?finding=${encodeURIComponent(broken.findingId)}`}
                            className="text-xs font-medium text-theme-primary hover:underline inline-flex items-center gap-1 min-h-[40px] sm:min-h-0"
                          >
                            View in Investigations
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                      {step1 && (
                        <p className="font-mono text-xs text-theme-text-muted">
                          called from {step1.path}
                          {step1.line ? ` (line ${step1.line})` : ''}
                        </p>
                      )}
                      {broken.unresolvedNotes && broken.unresolvedNotes.length > 0 && (
                        <p className="text-xs text-theme-text-muted">
                          {broken.unresolvedNotes[0]}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CollapsibleList>
          </div>
        )}

        {/* Routes not shown */}
        {skippedRoutes && skippedRoutes.length > 0 && (
          <div className="pt-2 border-t border-theme-border space-y-2">
            <h4 className="font-semibold text-xs uppercase tracking-wider text-theme-text-muted">
              Routes not shown ({skippedRoutes.length})
            </h4>
            <CollapsibleList count={skippedRoutes.length} limit={6}>
              <ul className="space-y-2">
                {skippedRoutes.map((skipped, idx) => (
                  <li
                    key={`${skipped.method}-${skipped.path}-${idx}`}
                    className="p-2.5 rounded-lg border border-theme-border bg-theme-surface-active space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-theme-text">
                        {skipped.method} {skipped.path}
                      </span>
                      <span className="font-mono text-xs text-theme-text-muted">
                        {skipped.handlerFile}
                      </span>
                    </div>
                    <p className="text-xs text-theme-text-muted">{skipped.reason}</p>
                  </li>
                ))}
              </ul>
            </CollapsibleList>
          </div>
        )}
      </div>
    </Card>
  );
};
