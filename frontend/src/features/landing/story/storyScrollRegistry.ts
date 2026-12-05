/**
 * storyScrollRegistry.ts
 *
 * Landing-only registry for horizontal story chapter scroll positions.
 * Populated during horizontal ScrollTrigger setup and cleared on teardown.
 */

type ChapterScrollLookup = (chapterId: string) => number | null;

let currentLookup: ChapterScrollLookup | null = null;

export function registerChapterScrollLookup(lookup: ChapterScrollLookup | null): void {
  currentLookup = lookup;
}

export function getRegisteredChapterScrollTop(chapterId: string): number | null {
  if (!currentLookup) return null;
  return currentLookup(chapterId);
}

