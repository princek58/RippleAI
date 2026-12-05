import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { usePrefersReducedMotion } from '../../../lib/usePrefersReducedMotion.js';
import { CHAPTERS } from './chapters.js';
import {
  CHAPTERS_COUNT,
  CHAPTER_SCROLL,
  nodeYs,
  litCount,
  activeChapter,
} from './storyMath.js';
import { CentreLine } from './CentreLine.js';
import { ChapterSection } from './ChapterSection.js';
import { StoryCaptionBar } from './StoryCaptionBar.js';

if (typeof window !== 'undefined') {
  try {
    gsap.registerPlugin(ScrollTrigger);
  } catch {
    // ignore in environments without full media query matching
  }
}

export const StoryScroller: React.FC = () => {
  const isReducedMotion = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);

  const [dimensions, setDimensions] = useState(() => {
    if (typeof window !== 'undefined') {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const totalH = CHAPTERS_COUNT * CHAPTER_SCROLL * vh;
      return { vw, vh, totalH, chH: totalH / CHAPTERS_COUNT };
    }
    return { vw: 1440, vh: 900, totalH: 12960, chH: 1620 };
  });

  const [circleY, setCircleY] = useState(0);
  const [isStoryVisible, setIsStoryVisible] = useState(false);

  // Resize listener
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateDimensions = () => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const totalH = CHAPTERS_COUNT * CHAPTER_SCROLL * vh;
      setDimensions({
        vw,
        vh,
        totalH,
        chH: totalH / CHAPTERS_COUNT,
      });
    };

    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, []);

  const { vw, vh, totalH, chH } = dimensions;

  // Node Y coordinates for all 8 chapters
  const nodeYList = useMemo(() => {
    const sectionTops = Array.from({ length: CHAPTERS_COUNT }, (_, i) => i * chH);
    return nodeYs(sectionTops, chH);
  }, [chH]);

  // Master ScrollTrigger on the full story container
  useEffect(() => {
    if (isReducedMotion) {
      setCircleY(totalH);
      const containerEl = containerRef.current;
      if (!containerEl) return;
      if (typeof IntersectionObserver !== 'undefined') {
        const observer = new IntersectionObserver(
          ([entry]) => {
            setIsStoryVisible(entry.isIntersecting);
          },
          { threshold: 0.02 }
        );
        observer.observe(containerEl);
        return () => observer.disconnect();
      }
      setIsStoryVisible(true);
      return;
    }

    const containerEl = containerRef.current;
    if (!containerEl) return;

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: containerEl,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.1,
        onUpdate: (self) => {
          const y = self.progress * totalH;
          setCircleY(y);
          setIsStoryVisible(self.progress > 0 && self.progress < 1);
        },
      });
    }, containerEl);

    return () => ctx.revert();
  }, [isReducedMotion, totalH]);

  const currentLitCount = isReducedMotion ? CHAPTERS_COUNT : litCount(circleY, nodeYList);
  const currentActiveChapter = isReducedMotion
    ? CHAPTERS[0].id
    : activeChapter(circleY, nodeYList, CHAPTERS);

  return (
    <section
      id="story-scroller"
      data-testid="story-scroller"
      ref={containerRef}
      className="relative w-full"
      style={{ height: `${totalH}px` }}
    >
      {/* Central continuous dashed line with nodes and travelling circle */}
      <CentreLine
        totalHeight={totalH}
        viewportWidth={vw}
        viewportHeight={vh}
        chapterHeight={chH}
        circleY={circleY}
        litNodeCount={currentLitCount}
        isReducedMotion={isReducedMotion}
      />

      {/* 8 Chapters in Vertical Zigzag */}
      <div data-testid="story-chapters-container" className="relative z-10 w-full">
        {CHAPTERS.map((chapter, index) => (
          <ChapterSection
            key={chapter.id}
            chapter={chapter}
            index={index}
            isReducedMotion={isReducedMotion}
          />
        ))}
      </div>

      {/* Floating Story Caption Bar showing active chapter */}
      <StoryCaptionBar
        activeChapterId={currentActiveChapter}
        isVisible={isStoryVisible}
      />
    </section>
  );
};
