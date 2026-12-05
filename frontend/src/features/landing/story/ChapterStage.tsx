import React from 'react';
import {
  ProblemVisual,
  UploadVisual,
  GraphVisual,
  RippleVisual,
  ChecksVisual,
  FixesVisual,
  ChatVisual,
  SafetyVisual,
} from './visuals/index.js';

export interface ChapterStageProps {
  chapterId: string;
  className?: string;
  progress?: number;
  isReducedMotion?: boolean;
}

export const ChapterStage: React.FC<ChapterStageProps> = ({
  chapterId,
  className = '',
  progress = 1,
  isReducedMotion = false,
}) => {
  const renderVisual = () => {
    switch (chapterId) {
      case 'ch-problem':
        return <ProblemVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-upload':
        return <UploadVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-graph':
        return <GraphVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-ripple':
        return <RippleVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-checks':
        return <ChecksVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-fixes':
        return <FixesVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-chat':
        return <ChatVisual progress={progress} isReducedMotion={isReducedMotion} />;
      case 'ch-safety':
        return <SafetyVisual progress={progress} isReducedMotion={isReducedMotion} />;
      default:
        return null;
    }
  };

  return (
    <div
      data-testid={`story-stage-${chapterId}`}
      className={`w-full h-full aspect-[4/3] sm:aspect-auto rounded-2xl border border-[color-mix(in_srgb,var(--theme-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--theme-surface)_50%,transparent)] backdrop-blur-sm shadow-xl relative overflow-hidden flex items-center justify-center ${className}`}
    >
      {renderVisual()}
    </div>
  );
};
