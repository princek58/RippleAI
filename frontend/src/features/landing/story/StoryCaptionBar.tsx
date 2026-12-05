import React from 'react';
import { CHAPTERS } from './chapters.js';

export interface StoryCaptionBarProps {
  activeChapterId: string | null;
  isVisible: boolean;
}

export const StoryCaptionBar: React.FC<StoryCaptionBarProps> = ({ activeChapterId, isVisible }) => {
  const activeChapter = CHAPTERS.find((c) => c.id === activeChapterId) || CHAPTERS[0];

  return (
    <aside
      data-testid="story-caption"
      data-active={activeChapter.id}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 pointer-events-none transition-all duration-300 ease-out ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
      }`}
    >
      <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[color-mix(in_srgb,var(--theme-surface)_90%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_80%,transparent)] backdrop-blur-md shadow-lg max-w-[210px] sm:max-w-xs text-xs font-mono text-theme-text select-none">
        <span className="w-1.5 h-1.5 rounded-full bg-forest dark:bg-lime animate-pulse motion-reduce:animate-none" aria-hidden="true" />
        <span className="font-semibold text-theme-text tracking-wide truncate">
          {activeChapter.num} {activeChapter.name}
        </span>
        <span className="text-theme-text-muted text-xs ml-auto tabular-nums">
          {activeChapter.num}/08
        </span>
      </div>
    </aside>
  );
};

