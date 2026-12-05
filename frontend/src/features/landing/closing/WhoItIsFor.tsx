import React from 'react';
import { GraduationCap, School, Building2 } from 'lucide-react';

interface AudienceCard {
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}

const AUDIENCES: AudienceCard[] = [
  {
    title: 'Students',
    description: 'Understand inherited projects, trace dependencies, and spot broken paths before submitting code.',
    icon: GraduationCap,
  },
  {
    title: 'College IT teams',
    description: 'Audit campus portals and project submissions without executing untrusted scripts on local machines.',
    icon: School,
  },
  {
    title: 'Small companies',
    description: 'Review pull requests, map blast radius across services, and keep undeclared environment variables out of production.',
    icon: Building2,
  },
];

export const WhoItIsFor: React.FC = () => {
  return (
    <section
      id="who-it-is-for"
      data-testid="who-it-is-for-section"
      className="relative py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20"
      aria-labelledby="who-it-is-for-heading"
    >
      <div className="max-w-2xl mb-12">
        <p className="text-xs font-mono tracking-wider uppercase text-theme-text-muted mb-2">
          Audience
        </p>
        <h2
          id="who-it-is-for-heading"
          className="text-3xl sm:text-4xl font-semibold tracking-tight text-theme-text"
        >
          Built for teams navigating unfamiliar code.
        </h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
        {AUDIENCES.map((item) => {
          const Icon = item.icon;
          return (
            <article
              key={item.title}
              data-testid={`audience-card-${item.title.toLowerCase().replace(/\s+/g, '-')}`}
              className="flex flex-col p-6 rounded-2xl bg-[color-mix(in_srgb,var(--theme-surface)_80%,transparent)] border border-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-[color-mix(in_srgb,var(--theme-surface-active)_70%,transparent)] border border-theme-border flex items-center justify-center text-forest dark:text-lime mb-5">
                <Icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-semibold text-theme-text mb-2 tracking-tight">
                {item.title}
              </h3>
              <p className="text-sm leading-relaxed text-theme-text-muted">
                {item.description}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
};
