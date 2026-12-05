import React from 'react';
import { Sparkles } from 'lucide-react';

export interface IllustrationTagProps extends React.HTMLAttributes<HTMLSpanElement> {
  size?: 'sm' | 'md';
}

export const IllustrationTag: React.FC<IllustrationTagProps> = ({
  size = 'md',
  className = '',
  ...props
}) => {
  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  return (
    <span
      data-testid="illustration-tag"
      className={`inline-flex items-center gap-1.5 font-medium rounded-full bg-[color-mix(in_srgb,var(--theme-border)_60%,transparent)] text-theme-text-muted border border-theme-border select-none ${sizeClasses} ${className}`}
      {...props}
    >
      <Sparkles className={`${iconSize} text-theme-text-muted`} aria-hidden="true" />
      <span>Illustration</span>
    </span>
  );
};

