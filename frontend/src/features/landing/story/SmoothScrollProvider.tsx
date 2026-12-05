import React, { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { usePrefersReducedMotion } from '../../../lib/usePrefersReducedMotion.js';

function ensureSafeMatchMedia(): void {
  if (typeof window === 'undefined') return;
  try {
    const res = window.matchMedia?.('(hover: none)');
    if (!res || typeof res.matches === 'undefined') {
      window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as any;
    }
  } catch {
    // ignore
  }
}

if (typeof window !== 'undefined') {
  ensureSafeMatchMedia();
  if (typeof window.matchMedia === 'function') {
    try {
      gsap.registerPlugin(ScrollTrigger);
    } catch {
      // ignore in environments without full media query matching
    }
  }
}

let activeLenisInstance: Lenis | null = null;

export const ANCHOR_ALIASES: Record<string, string> = {
  '#features': '#ch-checks',
  '#how-it-works': '#ch-upload',
  '#safety': '#ch-safety',
};

export function getActiveLenis(): Lenis | null {
  return activeLenisInstance;
}

const LENIS_STYLE_ID = 'ripple-lenis-scoped-styles';

const LENIS_CSS = `
html.lenis, html.lenis body {
  height: auto;
}
.lenis.lenis-smooth {
  scroll-behavior: auto !important;
}
.lenis.lenis-smooth [data-lenis-prevent] {
  overscroll-behavior: contain;
}
.lenis.lenis-stopped {
  overflow: hidden;
}
.lenis.lenis-scrolling iframe {
  pointer-events: none;
}
`;

function injectLenisStyles(): () => void {
  if (typeof document === 'undefined') return () => {};
  let styleEl = document.getElementById(LENIS_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = LENIS_STYLE_ID;
    styleEl.textContent = LENIS_CSS;
    document.head.appendChild(styleEl);
  }
  return () => {
    const el = document.getElementById(LENIS_STYLE_ID);
    if (el) el.remove();
  };
}

export interface SmoothScrollProviderProps {
  children: React.ReactNode;
}

export const SmoothScrollProvider: React.FC<SmoothScrollProviderProps> = ({ children }) => {
  const reducedMotion = usePrefersReducedMotion();
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    ensureSafeMatchMedia();

    // Do NOT enable smooth scrolling when prefers-reduced-motion is active
    if (reducedMotion) {
      if (activeLenisInstance) {
        activeLenisInstance.destroy();
        activeLenisInstance = null;
      }
      return;
    }

    // Inject scoped Lenis styles
    const removeStyles = injectLenisStyles();

    // Ensure singleton Lenis instance
    if (activeLenisInstance) {
      activeLenisInstance.destroy();
      activeLenisInstance = null;
    }

    // Ensure ScrollTrigger is registered before creating Lenis
    if (typeof window.matchMedia === 'function') {
      try {
        gsap.registerPlugin(ScrollTrigger);
      } catch {
        // ignore
      }
    }

    const lenis = new Lenis({
      autoRaf: false,
      syncTouch: false,
    });
    lenisRef.current = lenis;
    activeLenisInstance = lenis;

    // Expose safe test handles when running under test / E2E builds
    if (import.meta.env.MODE === 'test' || import.meta.env.VITE_E2E === 'true') {
      (window as any).__lenis = lenis;
      (window as any).__ScrollTrigger = ScrollTrigger;
    }

    try {
      ScrollTrigger.enable();
    } catch {
      // ignore
    }

    // Canonical GSAP ticker + lagSmoothing integration
    const onScroll = () => {
      ScrollTrigger.update();
    };
    lenis.on('scroll', onScroll);

    const tickerCallback = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerCallback);
    gsap.ticker.lagSmoothing(0);

    // Refresh ScrollTrigger once fonts and load events settle
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        ScrollTrigger.refresh();
      }).catch(() => {});
    }

    const handleWindowLoad = () => {
      ScrollTrigger.refresh();
    };
    window.addEventListener('load', handleWindowLoad);

    // Initial refresh
    ScrollTrigger.refresh();

    return () => {
      window.removeEventListener('load', handleWindowLoad);
      gsap.ticker.remove(tickerCallback);
      lenis.off('scroll', onScroll);

      // Kill all ScrollTriggers created by landing code
      ScrollTrigger.getAll().forEach((t) => t.kill());

      // Destroy lenis instance
      lenis.destroy();
      lenisRef.current = null;
      if (activeLenisInstance === lenis) {
        activeLenisInstance = null;
      }

      if (import.meta.env.MODE === 'test' || import.meta.env.VITE_E2E === 'true') {
        (window as any).__lenis = null;
        (window as any).__ScrollTrigger = null;
      }

      // Cleanup classes and scoped styles
      document.documentElement.classList.remove('lenis', 'lenis-smooth', 'lenis-stopped', 'lenis-scrolling');
      removeStyles();
    };
  }, [reducedMotion]);

  // Handle in-page anchor clicks with offset (-96px) via event delegation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    ensureSafeMatchMedia();

    const handleAnchorClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!target) return;

      const href = target.getAttribute('href');
      if (!href || href === '#' || href === '#main-content') return;

      const ANCHOR_ALIASES: Record<string, string> = {
        '#features': '#ch-checks',
        '#how-it-works': '#ch-upload',
        '#safety': '#ch-safety',
      };
      const resolvedSelector = ANCHOR_ALIASES[href] || href;

      // Ensure target is on this page
      let element: HTMLElement | null = null;
      try {
        element = document.querySelector(resolvedSelector) || document.querySelector(href);
      } catch {
        return;
      }

      if (!element) return;

      e.preventDefault();

      const rect = element.getBoundingClientRect();
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      // Normal element-based scrolling with a 65px navbar offset
      const targetY = Math.max(0, rect.top + scrollTop - 65);

      if (lenisRef.current && !reducedMotion) {
        lenisRef.current.scrollTo(targetY, {
          offset: 0,
          duration: 1.2,
        });
      } else {
        window.scrollTo({
          top: targetY,
          behavior: reducedMotion ? 'auto' : 'smooth',
        });
      }
    };

    document.addEventListener('click', handleAnchorClick);
    return () => {
      document.removeEventListener('click', handleAnchorClick);
    };
  }, [reducedMotion]);

  return <>{children}</>;
};
