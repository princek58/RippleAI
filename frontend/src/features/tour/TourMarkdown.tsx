import React, { useMemo } from 'react';

export interface TourMarkdownProps {
  content: string;
  className?: string;
}

type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'code'; value: string };

function parseInlines(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  // Match **bold** or `code`
  const regex = /(\*\*([^*]+)\*\*|`([^`]+)`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      tokens.push({ type: 'bold', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'code', value: match[3] });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

function renderInlines(tokens: InlineToken[]) {
  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-theme-text">
            {token.value}
          </strong>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 rounded font-mono text-xs bg-theme-surface-active text-theme-text"
          >
            {token.value}
          </code>
        );
      case 'text':
      default:
        return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
  });
}

type Block =
  | { type: 'h1'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'ol'; items: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'p'; text: string };

function parseMarkdown(md: string): Block[] {
  if (!md) return [];
  const lines = md.split(/\r?\n/);
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      i++;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', text: trimmed.slice(2).trim() });
      i++;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', text: trimmed.slice(3).trim() });
      i++;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', text: trimmed.slice(4).trim() });
      i++;
      continue;
    }

    // Ordered list: "1. item"
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Unordered list: "- item" or "* item"
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Regular paragraph (accumulate non-empty non-special lines)
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'p', text: pLines.join(' ') });
  }

  return blocks;
}

export const TourMarkdown: React.FC<TourMarkdownProps> = ({ content, className = '' }) => {
  const blocks = useMemo(() => parseMarkdown(content), [content]);

  return (
    <div className={`space-y-3 text-sm text-theme-text ${className}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'h1':
            return (
              <h1
                key={idx}
                className="font-heading font-bold text-xl sm:text-2xl text-theme-text pt-2 pb-1"
              >
                {renderInlines(parseInlines(block.text))}
              </h1>
            );
          case 'h2':
            return (
              <h2
                key={idx}
                className="font-heading font-semibold text-lg sm:text-xl text-theme-text pt-3 pb-1 border-b border-theme-border"
              >
                {renderInlines(parseInlines(block.text))}
              </h2>
            );
          case 'h3':
            return (
              <h3
                key={idx}
                className="font-heading font-medium text-base text-theme-text pt-2 pb-0.5"
              >
                {renderInlines(parseInlines(block.text))}
              </h3>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal pl-5 space-y-1.5">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="leading-relaxed">
                    {renderInlines(parseInlines(item))}
                  </li>
                ))}
              </ol>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc pl-5 space-y-1.5">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="leading-relaxed">
                    {renderInlines(parseInlines(item))}
                  </li>
                ))}
              </ul>
            );
          case 'p':
          default:
            return (
              <p key={idx} className="leading-relaxed">
                {renderInlines(parseInlines(block.text))}
              </p>
            );
        }
      })}
    </div>
  );
};
