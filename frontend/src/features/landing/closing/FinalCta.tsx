import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';

export const FinalCta: React.FC = () => {
  return (
    <section
      id="final-cta"
      data-testid="final-cta-section"
      className="relative py-28 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-[color-mix(in_srgb,var(--theme-border)_40%,transparent)] text-center scroll-mt-20"
      aria-labelledby="final-cta-heading"
    >
      <div className="max-w-3xl mx-auto flex flex-col items-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[color-mix(in_srgb,var(--theme-surface-active)_60%,transparent)] border border-theme-border text-xs font-mono text-theme-text-muted mb-6">
          <Sparkles className="w-3.5 h-3.5 text-forest dark:text-lime" aria-hidden="true" />
          <span>Local, deterministic code intelligence</span>
        </div>

        <h2
          id="final-cta-heading"
          className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-theme-text leading-tight sm:leading-none mb-6"
        >
          Read your project, not guess it.
        </h2>

        <p className="text-base sm:text-lg text-theme-text-muted max-w-xl mb-10 leading-relaxed">
          Inspect dependencies, verify imports, audit undeclared configuration, and trace impact before changes merge.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-4">
          <Link
            to="/app/projects"
            data-testid="final-start-analysis-btn"
            className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl font-semibold text-base text-forest bg-lime hover:bg-[color-mix(in_srgb,var(--color-lime)_90%,white)] transition-all shadow-md focus:outline-none focus:ring-2 focus:ring-lime focus:ring-offset-2 focus:ring-offset-theme-bg"
          >
            <span>Start analysis</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
};
