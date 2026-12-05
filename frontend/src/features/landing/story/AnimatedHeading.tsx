import React, { useMemo } from 'react';

export interface AnimatedHeadingProps {
  bigLine: string;
  accent?: string;
  className?: string;
  id?: string;
  'aria-label'?: string;
}

interface WordToken {
  text: string;
  isAccent: boolean;
}

/**
 * AnimatedHeading:
 * Custom word-splitter at render time (NO SplitText).
 * Guarantees textContent === bigLine byte-for-byte with single spaces.
 * Wraps words into overflow-hidden masks for GSAP rise animation and
 * accent words with a scalable lime underline.
 */
export const AnimatedHeading: React.FC<AnimatedHeadingProps> = ({
  bigLine,
  accent,
  className = '',
  id,
  'aria-label': ariaLabel,
}) => {
  const tokens = useMemo<WordToken[]>(() => {
    const rawWords = bigLine.split(' ');
    if (!accent || !accent.trim()) {
      return rawWords.map((word) => ({ text: word, isAccent: false }));
    }

    const accentStart = bigLine.indexOf(accent);
    if (accentStart === -1) {
      return rawWords.map((word) => ({ text: word, isAccent: false }));
    }
    const accentEnd = accentStart + accent.length;

    let charCursor = 0;
    return rawWords.map((word) => {
      const wordStart = charCursor;
      const wordEnd = charCursor + word.length;
      charCursor = wordEnd + 1; // 1 space

      const overlaps = Math.max(wordStart, accentStart) < Math.min(wordEnd, accentEnd);
      return {
        text: word,
        isAccent: overlaps,
      };
    });
  }, [bigLine, accent]);

  return (
    <h2
      id={id}
      aria-label={ariaLabel}
      className={`font-heading tracking-tight text-balance leading-[1.15] ${className}`}
    >
      {tokens.map((token, i) => {
        return (
          <React.Fragment key={i}>
            <span className="inline-block overflow-hidden align-top py-[0.12em] -my-[0.12em]">
              <span
                className={`story-word inline-block will-change-transform ${
                  token.isAccent ? 'text-theme-primary relative' : ''
                }`}
              >
                {token.text}
                {token.isAccent && (
                  <span
                    aria-hidden="true"
                    className="story-accent-line absolute left-0 -bottom-0.5 w-full h-[2px] bg-theme-primary origin-left scale-x-0 motion-reduce:scale-x-100 will-change-transform"
                  />
                )}
              </span>
            </span>
            {i < tokens.length - 1 ? ' ' : null}
          </React.Fragment>
        );
      })}
    </h2>
  );
};

