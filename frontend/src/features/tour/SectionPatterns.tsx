import React, { useState } from 'react';
import type { TourPattern } from '../../../../shared/types.js';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { ConfidenceBadge } from '../../components/ui/ConfidenceBadge.js';
import { Sparkles, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';

export interface SectionPatternsProps {
  patterns: TourPattern[];
}

interface EvidenceRendererProps {
  evidenceItem: string;
}

const EvidenceItemView: React.FC<EvidenceRendererProps> = ({ evidenceItem }) => {
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const handleCopy = (token: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(token);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 1500);
    }
  };

  // If evidence is an API call or chain, render as plain readable sentence
  if (
    evidenceItem.startsWith('API call:') ||
    evidenceItem.includes(' -> ') ||
    evidenceItem.includes(' calls ') ||
    evidenceItem.includes(' serves ') ||
    evidenceItem.includes(' tests ') ||
    evidenceItem.includes(' mounts ')
  ) {
    return (
      <li className="text-xs text-theme-text leading-relaxed">
        {evidenceItem}
      </li>
    );
  }

  // Check if item has format "Prefix: file1, file2"
  const colonIdx = evidenceItem.indexOf(':');
  if (colonIdx > 0 && colonIdx < 30) {
    const prefix = evidenceItem.slice(0, colonIdx).trim();
    const rest = evidenceItem.slice(colonIdx + 1).trim();

    // Split rest by commas
    const tokens = rest.split(',').map((t) => t.trim()).filter(Boolean);
    const areFileTokens = tokens.every((t) => t.includes('/') || /\.(js|ts|tsx|jsx|json)$/i.test(t));

    if (areFileTokens && tokens.length > 0) {
      return (
        <li className="text-xs text-theme-text-muted flex flex-wrap items-center gap-1.5 leading-relaxed">
          <span className="font-medium text-theme-text">{prefix}:</span>
          <div className="flex flex-wrap gap-1">
            {tokens.map((token) => {
              const isCopied = copiedToken === token;
              return (
                <button
                  key={token}
                  type="button"
                  onClick={() => handleCopy(token)}
                  aria-label={`Copy ${token}`}
                  title="Click to copy path"
                  className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 px-2.5 sm:px-1.5 py-1.5 sm:py-0.5 rounded border border-theme-border bg-theme-surface font-mono text-xs text-theme-text hover:bg-theme-surface-active focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime transition-colors"
                >
                  <span className="truncate max-w-[200px]">{token}</span>
                  {isCopied ? (
                    <Check className="w-3 h-3 text-theme-accent shrink-0" aria-hidden="true" />
                  ) : (
                    <Copy className="w-2.5 h-2.5 text-theme-text-muted shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </li>
      );
    }
  }

  // Fallback single line or plain sentence
  return (
    <li className="font-mono text-xs text-theme-text-muted break-all">
      {evidenceItem}
    </li>
  );
};

export const SectionPatterns: React.FC<SectionPatternsProps> = ({ patterns }) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const detected = patterns.filter((p) => p.confidence === 'Detected');
  const likely = patterns.filter((p) => p.confidence === 'Likely');
  const unknown = patterns.filter((p) => p.confidence === 'Unknown');

  const groups = [
    { label: 'Confirmed Patterns (Detected)', items: detected, count: detected.length },
    { label: 'Probable Patterns (Likely)', items: likely, count: likely.length },
    { label: 'Inconclusive Signals (Unknown)', items: unknown, count: unknown.length },
  ];

  return (
    <Card className="flex flex-col h-full" data-testid="section-patterns">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-theme-text-muted" aria-hidden="true" />
          <CardTitle>Patterns ({patterns.length})</CardTitle>
        </div>
      </CardHeader>

      <div className="space-y-6 text-sm">
        {patterns.length === 0 ? (
          <p className="text-xs text-theme-text-muted italic">No patterns detected.</p>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="space-y-2">
              <div className="flex items-center justify-between pb-1 border-b border-theme-border">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-theme-text-muted">
                  {group.label} ({group.count})
                </h4>
              </div>

              {group.items.length === 0 ? (
                <p className="text-xs text-theme-text-muted italic py-1 pl-1">
                  None in this scan
                </p>
              ) : (
                <div className="space-y-2">
                  {group.items.map((pattern) => {
                    const isExpanded = !!expandedIds[pattern.id];
                    const evidenceList = pattern.evidence || [];
                    const hasEvidence = evidenceList.length > 0;

                    return (
                      <div
                        key={pattern.id}
                        className="p-3 rounded-lg border border-theme-border bg-theme-surface-active space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs text-theme-text">
                            {pattern.name}
                          </span>
                          {pattern.confidence && (
                            <ConfidenceBadge confidence={pattern.confidence} />
                          )}
                        </div>

                        <p className="text-xs text-theme-text-muted leading-relaxed">
                          {pattern.description}
                        </p>

                        {hasEvidence && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => toggleExpand(pattern.id)}
                              className="inline-flex items-center gap-1 min-h-[40px] px-2 py-2 text-xs font-medium text-theme-text hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime rounded"
                              aria-expanded={isExpanded}
                            >
                              <span>
                                {isExpanded
                                  ? 'Hide evidence'
                                  : `Show evidence (${evidenceList.length})`}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
                              )}
                            </button>

                            {isExpanded && (
                              <ul className="mt-2 space-y-1.5 pl-2 border-l-2 border-theme-border">
                                {evidenceList.map((ev, idx) => (
                                  <EvidenceItemView key={idx} evidenceItem={ev} />
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </Card>
  );
};
