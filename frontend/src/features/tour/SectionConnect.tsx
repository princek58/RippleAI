import React from 'react';
import type { TourArchitecture } from '../../../../shared/types.js';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge.js';
import { Network } from 'lucide-react';
import { ModuleMap } from './ModuleMap.js';

export interface SectionConnectProps {
  architecture: TourArchitecture;
}

export const SectionConnect: React.FC<SectionConnectProps> = ({ architecture }) => {
  return (
    <Card className="flex flex-col h-full min-w-0 max-w-full overflow-hidden" data-testid="section-connect">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Network className="w-5 h-5 text-theme-text-muted" aria-hidden="true" />
          <CardTitle>How the parts connect</CardTitle>
        </div>
        {architecture.style?.name && (
          <div className="flex items-center gap-1.5 text-xs text-theme-text-muted">
            <span className="font-medium text-theme-text">{architecture.style.name}</span>
            {architecture.style.confidence && (
              <ConfidenceBadge confidence={architecture.style.confidence} />
            )}
          </div>
        )}
      </CardHeader>

      <div className="space-y-4 text-sm min-w-0">
        {/* Module Map Component */}
        <ModuleMap architecture={architecture} />
      </div>
    </Card>
  );
};
