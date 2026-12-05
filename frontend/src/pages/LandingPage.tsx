import React from 'react';
import {
  Navbar,
  Hero,
  Footer,
  WhoItIsFor,
  RealProjectDemo,
  NumbersAndRoadmap,
  FinalCta,
} from '../features/landing/index.js';
import { SmoothScrollProvider, StoryScroller } from '../features/landing/story/index.js';
import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion.js';
import { ChatCircle, ChatPanel } from '../features/chat/index.js';

export const LandingPage: React.FC = () => {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <SmoothScrollProvider>
      <div className="min-h-screen bg-theme-bg text-theme-text font-body transition-colors duration-150 motion-reduce:transition-none selection:bg-lime selection:text-forest overflow-x-clip">
        {/* 1. Navbar */}
        <Navbar />

        <main id="main-content" className="relative">
          {/* 2. Hero */}
          <Hero forceReducedMotion={reducedMotion} />

          {/* 3. The Scroll Story Skeleton (8 Chapters) */}
          <StoryScroller />

          {/* 4. Closing Sections */}
          <WhoItIsFor />
          <RealProjectDemo />
          <NumbersAndRoadmap />
          <FinalCta />
        </main>

        {/* 4. Footer */}
        <Footer />

        {/* Ripple AI Chat */}
        <ChatCircle />
        <ChatPanel />
      </div>
    </SmoothScrollProvider>
  );
};
