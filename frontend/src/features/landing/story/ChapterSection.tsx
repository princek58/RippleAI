import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Chapter } from './chapters.js';
import { CHAPTER_SCROLL, mapProgress } from './storyMath.js';
import { ChapterNumeral } from './ChapterNumeral.js';
import { AnimatedHeading } from './AnimatedHeading.js';
import { ProblemVisual } from './visuals/ProblemVisual.js';
import { UploadVisual } from './visuals/UploadVisual.js';
import { GraphVisual } from './visuals/GraphVisual.js';
import { RippleVisual } from './visuals/RippleVisual.js';
import { ChecksVisual } from './visuals/ChecksVisual.js';
import { FixesVisual } from './visuals/FixesVisual.js';
import { ChatVisual } from './visuals/ChatVisual.js';
import { SafetyVisual } from './visuals/SafetyVisual.js';

if (typeof window !== 'undefined') {
  try {
    gsap.registerPlugin(ScrollTrigger);
  } catch {
    // ignore in environments without full media query matching
  }
}

export interface ChapterSectionProps {
  chapter: Chapter;
  index: number;
  isReducedMotion?: boolean;
}

export const ChapterSection: React.FC<ChapterSectionProps> = ({
  chapter,
  index,
  isReducedMotion = false,
}) => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const textContainerRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(isReducedMotion ? 1 : 0);

  // 1-indexed: 1, 3, 5, 7 are odd; 2, 4, 6, 8 are even
  const isOdd = (index + 1) % 2 === 1;

  useEffect(() => {
    if (isReducedMotion) {
      setQ(1);
      return;
    }

    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const ctx = gsap.context(() => {
      // 1. Scrubbed progress for this chapter section
      ScrollTrigger.create({
        trigger: sectionEl,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 0.5,
        onUpdate: (self) => {
          setQ(self.progress);
        },
      });

      // 2. Text entrance animation on scroll enter
      if (textContainerRef.current) {
        const words = textContainerRef.current.querySelectorAll('.story-word');
        if (words.length > 0) {
          gsap.fromTo(
            words,
            { y: 24, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.6,
              stagger: 0.03,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: textContainerRef.current,
                start: 'top 75%',
                toggleActions: 'play none none reverse',
              },
            }
          );
        }
      }
    }, sectionEl);

    return () => ctx.revert();
  }, [isReducedMotion]);

  // Visual entrance over q in [0, 0.2]
  const visualEntranceProg = isReducedMotion ? 1 : mapProgress(q, 0, 0.2);
  const visualOpacity = isReducedMotion ? 1 : visualEntranceProg;
  const visualTranslateY = isReducedMotion ? 0 : (1 - visualEntranceProg) * 20;

  // Render the appropriate frameless visual based on chapter index
  const renderVisual = () => {
    const props = { progress: q, isReducedMotion };
    switch (index) {
      case 0:
        return <ProblemVisual {...props} />;
      case 1:
        return <UploadVisual {...props} />;
      case 2:
        return <GraphVisual {...props} />;
      case 3:
        return <RippleVisual {...props} />;
      case 4:
        return <ChecksVisual {...props} />;
      case 5:
        return <FixesVisual {...props} />;
      case 6:
        return <ChatVisual {...props} />;
      case 7:
        return <SafetyVisual {...props} />;
      default:
        return null;
    }
  };

  // Text Content Block
  const textContent = (
    <div
      ref={textContainerRef}
      data-testid="chapter-text-container"
      className="relative z-10 w-full max-w-[500px] xl:max-w-[540px] flex flex-col justify-center gap-4 select-none"
    >
      {/* Chapter Eyebrow */}
      <div className="flex items-center gap-2">
        <span className="font-mono text-[13px] sm:text-[14px] font-bold text-forest dark:text-lime tracking-wider uppercase">
          {chapter.num} · {chapter.name}
        </span>
      </div>

      {/* Chapter Animated Heading */}
      <AnimatedHeading
        id={`heading-${chapter.id}`}
        bigLine={chapter.bigLine}
        accent={chapter.accent}
        className="text-[26px] sm:text-[32px] lg:text-[38px] xl:text-[42px] font-bold text-theme-text"
      />

      {/* Chapter Body */}
      <p className="text-[14px] sm:text-[15px] lg:text-[16px] text-theme-text-muted leading-relaxed font-normal">
        {chapter.smallLine}
      </p>
    </div>
  );

  // Frameless Visual Block
  const visualContent = (
    <div
      data-testid="chapter-visual-wrapper"
      className="relative z-10 w-full max-w-[680px] xl:max-w-[880px] h-[55dvh] sm:h-[65dvh] lg:h-[70dvh] max-h-[720px] min-h-[260px] sm:min-h-[320px] lg:min-h-[380px] flex items-center justify-center bg-transparent border-0 overflow-visible transition-transform duration-100"
      style={{
        opacity: visualOpacity.toFixed(2),
        transform: `translate3d(0, ${visualTranslateY.toFixed(1)}px, 0)`,
      }}
    >
      {renderVisual()}
    </div>
  );

  return (
    <section
      id={chapter.id}
      ref={sectionRef}
      data-testid={`chapter-section-${chapter.num}`}
      data-chapter-id={chapter.id}
      className="relative w-full"
      style={{ height: `${CHAPTER_SCROLL * 100}dvh` }}
    >
      {/* Navbar anchor target */}
      {chapter.navAlias && (
        <div
          id={chapter.navAlias}
          className="absolute -top-24 left-0 pointer-events-none opacity-0"
          aria-hidden="true"
        />
      )}
      {/* Sticky Scene pinned inside this chapter section */}
      <div
        data-testid={`story-chapter-${chapter.id}`}
        className="sticky top-0 h-[100dvh] w-full flex items-center justify-center overflow-hidden py-4 sm:py-8 lg:py-16"
      >
        {/* Big Stroke Numeral behind text side */}
        <ChapterNumeral
          numeral={chapter.num}
          side={isOdd ? 'text-left' : 'text-right'}
          progress={q}
          isReducedMotion={isReducedMotion}
        />

        {/* Responsive Zigzag Layout */}
        <div className="w-full h-full max-w-[1880px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-6 pl-14 sm:pl-16 lg:pl-8 flex flex-col lg:flex-row items-center justify-center lg:justify-between gap-4 lg:gap-0 overflow-y-auto lg:overflow-visible">
          {isOdd ? (
            <>
              {/* Odd: Text Left on desktop, Top on mobile */}
              <div className="w-full lg:w-1/2 flex items-center justify-center lg:justify-end lg:pr-8 xl:pr-8">
                {textContent}
              </div>
              {/* Odd: Visual Right on desktop, Bottom on mobile */}
              <div className="w-full lg:w-1/2 flex items-center justify-center lg:justify-start lg:pl-8 xl:pl-8">
                {visualContent}
              </div>
            </>
          ) : (
            <>
              {/* Even: Visual Left on desktop, Bottom on mobile */}
              <div className="w-full lg:w-1/2 flex items-center justify-center lg:justify-end lg:pr-8 xl:pr-8 order-2 lg:order-1">
                {visualContent}
              </div>
              {/* Even: Text Right on desktop, Top on mobile */}
              <div className="w-full lg:w-1/2 flex items-center justify-center lg:justify-start lg:pl-8 xl:pl-8 order-1 lg:order-2">
                {textContent}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
