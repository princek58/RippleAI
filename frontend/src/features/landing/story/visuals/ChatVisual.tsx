import React from 'react';
import { MessageSquare, ArrowRight, CornerDownRight, User, Bot } from 'lucide-react';
import { SAMPLE_SCAN } from '../sampleScan.js';
import { SampleDataTag } from '../../../../components/ui/SampleDataTag.js';
import { mapProgress } from '../storyMath.js';

export interface VisualProps {
  progress?: number;
  isReducedMotion?: boolean;
}

export const ChatVisual: React.FC<VisualProps> = ({
  progress = 1,
  isReducedMotion = false,
}) => {
  const chatData = SAMPLE_SCAN.chat;

  // Scrubbed effect progress mapped from q in [0.2, 0.9]
  const q = isReducedMotion ? 1 : progress;
  const effectProgress = mapProgress(q, 0.2, 0.9);

  // Typewriter effect for assistant response
  const fullAnswerText = `${chatData.totalAffected} files affected across ${chatData.roundsCount} rounds in the dependency graph.`;
  const typewriterProgress = mapProgress(effectProgress, 0.2, 0.75);
  const visibleChars = isReducedMotion
    ? fullAnswerText.length
    : Math.floor(typewriterProgress * fullAnswerText.length);
  const displayedText = fullAnswerText.slice(0, visibleChars);

  // Evidence chain drawing progress
  const chainProgress = mapProgress(effectProgress, 0.55, 0.95);
  const visibleChainSteps = isReducedMotion
    ? chatData.chain.length
    : Math.floor(chainProgress * chatData.chain.length) + 1;

  return (
    <div
      data-testid="visual-chat"
      data-progress={progress.toFixed(2)}
      className="w-full h-full flex flex-col justify-between p-2 sm:p-4 bg-transparent border-0 relative overflow-visible select-none pointer-events-none"
      style={{ minHeight: '380px' }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between pb-3 border-b border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-forest dark:text-lime" aria-hidden="true" />
          <span className="font-mono text-[13px] sm:text-[14px] font-semibold text-theme-text tracking-wide">
            demo-erp-sample / architecture-chat
          </span>
        </div>
        <SampleDataTag size="sm" className="sm:text-[13px]" />
      </div>

      {/* Chat Conversation */}
      <div className="flex flex-col gap-3 my-3 min-h-0 justify-center z-10">
        {/* User Question Bubble */}
        <div className="flex items-start gap-2.5 max-w-[85%] self-end">
          <div
            data-testid="chat-user-bubble"
            className="vis-chat-user bg-[color-mix(in_srgb,var(--theme-accent)_12%,transparent)] border border-[color-mix(in_srgb,var(--theme-accent)_35%,transparent)] rounded-2xl rounded-tr-sm p-3.5 shadow-sm text-theme-text font-medium text-[13px] sm:text-[14px]"
          >
            {chatData.question}
          </div>
          <div className="w-8 h-8 rounded-full bg-[color-mix(in_srgb,var(--theme-accent)_20%,transparent)] border border-[color-mix(in_srgb,var(--theme-accent)_40%,transparent)] flex items-center justify-center flex-shrink-0 text-forest dark:text-lime">
            <User className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>

        {/* Assistant Answer Bubble */}
        <div className="flex items-start gap-2.5 max-w-[95%] self-start">
          <div className="w-8 h-8 rounded-full bg-theme-surface border border-theme-border flex items-center justify-center flex-shrink-0 text-forest dark:text-lime shadow-sm">
            <Bot className="w-4 h-4" aria-hidden="true" />
          </div>

          <div
            data-testid="chat-assistant-bubble"
            className="vis-chat-assistant bg-theme-surface border border-theme-border rounded-2xl rounded-tl-sm p-4 shadow-md flex flex-col gap-3 text-[13px] sm:text-[14px]"
          >
            <div className="font-medium text-theme-text min-h-[24px]">
              <span className="font-mono">{displayedText}</span>
              {!isReducedMotion && typewriterProgress > 0 && typewriterProgress < 1 && (
                <span className="inline-block w-2 h-4 ml-1 bg-theme-primary animate-pulse align-middle" />
              )}
            </div>

            {/* Dependency Chain Path */}
            <div
              data-testid="chat-chain-path"
              className="flex flex-col gap-2 p-3 rounded-lg bg-theme-bg border border-theme-border font-mono text-[13px] sm:text-[14px]"
            >
              <div className="flex items-center gap-1.5 text-theme-text-muted font-semibold">
                <CornerDownRight className="w-3.5 h-3.5 text-forest dark:text-lime" aria-hidden="true" />
                <span>Impact propagation chain:</span>
              </div>

              <div className="flex items-center flex-wrap gap-2 pt-1">
                {chatData.chain.map((step, idx) => {
                  const isVisible = isReducedMotion || idx < visibleChainSteps;
                  return (
                    <React.Fragment key={step}>
                      <span
                        className={`px-2.5 py-1 rounded border transition-opacity duration-200 ${
                          isVisible ? 'opacity-100' : 'opacity-20'
                        } ${
                          idx === chatData.chain.length - 1
                            ? 'border-[var(--severity-high)] bg-[color-mix(in_srgb,var(--severity-high)_15%,transparent)] text-[var(--severity-high)] font-bold'
                            : 'border-theme-border bg-theme-surface text-theme-text font-medium'
                        }`}
                      >
                        {step.split('/').pop()}
                      </span>
                      {idx < chatData.chain.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-theme-text-muted flex-shrink-0" aria-hidden="true" />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Footnote / Chip */}
      <div className="flex items-center justify-between pt-3 border-t border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] z-10">
        <span
          data-testid="chat-example-chip"
          className="font-mono text-[13px] sm:text-[14px] px-3 py-1 rounded-full border border-theme-border bg-theme-surface text-theme-text-muted font-medium"
        >
          Example built from the sample scan
        </span>
        <span className="font-mono text-[13px] sm:text-[14px] text-theme-text-muted">
          Offline fallback query
        </span>
      </div>
    </div>
  );
};
