import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  TourWalkthrough,
  TourNarrativeResponse,
  TourNarrativeLang,
} from '../../../../shared/types.js';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card.js';
import { Button } from '../../components/ui/Button.js';
import { TourMarkdown } from './TourMarkdown.js';
import { requestTourNarrative } from './tourApi.js';
import {
  BookOpen,
  Sparkles,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';

export interface SectionWalkthroughProps {
  projectId: string;
  initialWalkthrough: TourWalkthrough;
  onNarrativeChange?: (narrative: {
    narrativeMarkdown: string;
    provider?: string | null;
    isAiGenerated: boolean;
  } | null) => void;
}

export function getTourFallbackMessage(reason?: string): string {
  switch (reason) {
    case 'VALIDATION_FAILED':
      return 'The AI answer did not pass our checks, so the offline summary is shown';
    case 'AI_NOT_CONFIGURED':
      return 'AI is not configured, so the offline summary is shown';
    case 'AI_DISABLED':
      return 'AI is disabled in settings, so the offline summary is shown';
    case 'AI_RATE_LIMITED':
      return 'AI is rate limited, so the offline summary is shown';
    case 'AI_QUOTA_EXHAUSTED':
      return 'AI quota is exhausted, so the offline summary is shown';
    case 'AI_UNAVAILABLE':
      return 'AI service is unavailable, so the offline summary is shown';
    case 'AI_TIMEOUT':
      return 'AI request timed out, so the offline summary is shown';
    default:
      return 'The AI answer did not pass our checks, so the offline summary is shown';
  }
}

export const SectionWalkthrough: React.FC<SectionWalkthroughProps> = ({
  projectId,
  initialWalkthrough,
  onNarrativeChange,
}) => {
  const [lang, setLang] = useState<TourNarrativeLang>('en');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [narrativeResult, setNarrativeResult] = useState<TourNarrativeResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleExplainWithAi = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await requestTourNarrative(projectId, lang);
      setNarrativeResult(res);
      onNarrativeChange?.(res);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to request AI walkthrough'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const currentMarkdown =
    narrativeResult?.narrativeMarkdown || initialWalkthrough.narrativeMarkdown;
  const isAiGenerated = narrativeResult
    ? narrativeResult.isAiGenerated
    : initialWalkthrough.isAiGenerated;
  const provider = narrativeResult?.provider;
  const fallbackReason = narrativeResult?.fallbackReason;
  const isCached = narrativeResult?.cached;
  const notCheckedList =
    narrativeResult?.whatWasNotChecked || initialWalkthrough.whatWasNotChecked || [];

  return (
    <div className="space-y-6">
      {/* Section E: Plain-language walkthrough */}
      <Card className="flex flex-col">
        <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-theme-text-muted" aria-hidden="true" />
            <CardTitle>Plain-language walkthrough</CardTitle>
          </div>

          {/* Controls: Language toggle and AI Button */}
          <div className="flex items-center flex-wrap gap-2">
            {/* Language Toggle */}
            <div
              role="group"
              aria-label="Narrative language"
              className="inline-flex rounded-lg border border-theme-border p-0.5 bg-theme-surface-active"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`min-h-[40px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors duration-150 motion-reduce:transition-none ${
                  lang === 'en'
                    ? 'bg-forest text-cream dark:bg-lime dark:text-forest shadow-xs'
                    : 'text-theme-text-muted hover:text-theme-text'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                aria-pressed={lang === 'hi'}
                className={`min-h-[40px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors duration-150 motion-reduce:transition-none ${
                  lang === 'hi'
                    ? 'bg-forest text-cream dark:bg-lime dark:text-forest shadow-xs'
                    : 'text-theme-text-muted hover:text-theme-text'
                }`}
              >
                Hinglish
              </button>
            </div>

            {/* Explain with AI Button */}
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isLoading}
              onClick={handleExplainWithAi}
              className="gap-1.5"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Explain with AI</span>
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        {/* Narrative metadata badges */}
        <div className="flex flex-wrap items-center gap-2 pb-3 mb-4 border-b border-theme-border text-xs">
          {isAiGenerated ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border border-theme-border bg-theme-surface-active text-theme-text">
              <CheckCircle2 className="w-3.5 h-3.5 text-theme-text" aria-hidden="true" />
              <span>AI-written, checked against the scan</span>
              {provider && (
                <span className="text-theme-text-muted font-mono">({provider})</span>
              )}
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border border-theme-border bg-theme-surface-active text-theme-text">
                <BookOpen className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
                <span>Offline summary</span>
              </span>
              {fallbackReason && (
                <span className="inline-flex items-center gap-1 text-theme-text-muted">
                  <AlertCircle className="w-3.5 h-3.5 text-theme-text-muted" aria-hidden="true" />
                  <span>{getTourFallbackMessage(fallbackReason)}</span>
                </span>
              )}
            </div>
          )}

          {isCached && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-theme-border text-theme-text-muted font-mono text-xs bg-theme-surface">
              <Clock className="w-3 h-3" aria-hidden="true" />
              <span>saved result</span>
            </span>
          )}
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 rounded-lg border border-theme-border bg-theme-surface-active text-xs text-theme-text flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-theme-text-muted" aria-hidden="true" />
            <span>
              {errorMessage.includes('EMAIL_NOT_VERIFIED') || errorMessage.toLowerCase().includes('verify your email') ? (
                <>
                  Please verify your email address to use AI features.{' '}
                  <Link
                    to="/app/account"
                    data-testid="tour-verify-email-link"
                    className="font-semibold underline hover:opacity-80 text-forest dark:text-lime"
                  >
                    Go to Account
                  </Link>
                </>
              ) : (
                errorMessage
              )}
            </span>
          </div>
        )}

        {/* Safe Markdown Renderer */}
        <div className="p-4 rounded-xl border border-theme-border bg-theme-surface max-w-[72ch] leading-[1.65]">
          <TourMarkdown content={currentMarkdown} />
        </div>
      </Card>

      {/* Section F: What was not checked */}
      <Card className="flex flex-col">
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-theme-text-muted" aria-hidden="true" />
            <CardTitle>What was not checked</CardTitle>
          </div>
        </CardHeader>
        <div className="text-xs text-theme-text-muted space-y-2">
          <ul data-testid="what-was-not-checked-list" className="list-disc pl-5 space-y-1.5">
            {notCheckedList.map((item, idx) => (
              <li key={idx} className="leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
};
