import React from 'react';

/**
 * Tiny safe Markdown-to-React renderer.
 * Supports headings, paragraphs, nested bullet/ordered lists, horizontal rules,
 * blockquotes, fenced code blocks, GFM tables, inline code, bold, and italic.
 * Links `[text](url)` render strictly as plain non-clickable text.
 * Never uses dangerouslySetInnerHTML or innerHTML; raw HTML strings stay escaped text.
 */

function renderPlainSegments(text: string, keyPrefix: string): React.ReactNode[] {
  // Parse `[label](url)` links as plain non-clickable text and `*italic*` runs.
  const nodes: React.ReactNode[] = [];
  const tokenRe = /\[([^\]]+)\]\(([^)]+)\)|\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[1] !== undefined) {
      // Disabled link: render label as plain text (never <a> or href)
      nodes.push(
        <span key={`${keyPrefix}-lnk-${idx}`} data-md-disabled-link="true">
          {match[1]}
        </span>
      );
    } else if (match[3] !== undefined) {
      nodes.push(
        <em key={`${keyPrefix}-em-${idx}`} className="italic">
          {match[3]}
        </em>
      );
    }
    idx++;
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function renderInline(text: string, keyPrefix = 'inl'): React.ReactNode[] {
  // Handle **inline code bold** like **`GET /`** cleanly as bold containing inline code,
  // and regular `code` spans before bold/italic/links.
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let seq = 0;

  while (i < text.length) {
    if (text.startsWith('**', i)) {
      const endBold = text.indexOf('**', i + 2);
      if (endBold !== -1) {
        const inner = text.slice(i + 2, endBold);
        nodes.push(
          <strong key={`${keyPrefix}-strong-${seq++}`} className="font-semibold text-theme-text">
            {renderInline(inner, `${keyPrefix}-s${seq}`)}
          </strong>
        );
        i = endBold + 2;
        continue;
      }
    }

    const codeStart = text.indexOf('`', i);
    const boldStart = text.indexOf('**', i);
    const nextToken =
      codeStart === -1
        ? boldStart
        : boldStart === -1
        ? codeStart
        : Math.min(codeStart, boldStart);

    if (nextToken === -1) {
      nodes.push(...renderPlainSegments(text.slice(i), `${keyPrefix}-txt-${seq++}`));
      break;
    }

    if (nextToken > i) {
      nodes.push(...renderPlainSegments(text.slice(i, nextToken), `${keyPrefix}-pre-${seq++}`));
      i = nextToken;
      continue;
    }

    if (text[i] === '`') {
      const endCode = text.indexOf('`', i + 1);
      if (endCode !== -1) {
        const codeText = text.slice(i + 1, endCode);
        nodes.push(
          <code
            key={`${keyPrefix}-code-${seq++}`}
            className="px-1.5 py-0.5 rounded bg-theme-surface border border-theme-border font-mono text-[0.85em] text-theme-text"
          >
            {codeText}
          </code>
        );
        i = endCode + 1;
        continue;
      }
    }

    nodes.push(text[i]);
    i += 1;
  }

  return nodes.length > 0 ? nodes : [text];
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

interface ListItemNode {
  indent: number;
  text: string;
  children: ListItemNode[];
}

function renderListItems(items: ListItemNode[], ordered: boolean, keyPrefix: string): React.ReactNode {
  const Tag = ordered ? 'ol' : 'ul';
  const cls = ordered ? 'list-decimal pl-5 space-y-1 my-2 text-sm text-theme-text' : 'list-disc pl-5 space-y-1 my-2 text-sm text-theme-text';
  return (
    <Tag key={keyPrefix} className={cls}>
      {items.map((item, idx) => (
        <li key={`${keyPrefix}-li-${idx}`} className="leading-relaxed">
          <span>{renderInline(item.text, `${keyPrefix}-li-${idx}`)}</span>
          {item.children.length > 0 && renderListItems(item.children, false, `${keyPrefix}-li-${idx}-sub`)}
        </li>
      ))}
    </Tag>
  );
}

export interface SafeMarkdownProps {
  content: string;
  className?: string;
  /** Shifts `#`..`####` heading tags down (e.g. `1` renders `#` as `<h2>`) so embedded cards do not duplicate page `<h1>`. */
  headingOffset?: number;
}

export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({ content, className = '', headingOffset = 0 }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`b-${blockIdx++}`}
          data-testid="doc-code-block"
          data-lang={lang || undefined}
          className="overflow-x-auto max-w-full rounded-lg bg-theme-surface border border-theme-border p-3 font-mono text-xs text-theme-text my-3"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`b-${blockIdx++}`} className="border-theme-border my-4" />);
      i++;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(4, Math.max(1, headingMatch[1].length + headingOffset));
      const text = headingMatch[2].trim();
      const k = `b-${blockIdx++}`;
      const rendered = renderInline(text, k);
      if (level === 1) {
        blocks.push(
          <h1 key={k} className="font-heading font-bold text-lg text-theme-text pb-1.5 border-b border-theme-border mt-1 mb-3">
            {rendered}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2 key={k} className="font-heading font-semibold text-base text-theme-text mt-4 mb-2">
            {rendered}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3 key={k} className="font-heading font-semibold text-sm text-theme-text mt-3 mb-1.5">
            {rendered}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={k} className="font-heading font-medium text-sm text-theme-text mt-2 mb-1">
            {rendered}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const k = `b-${blockIdx++}`;
      blocks.push(
        <blockquote
          key={k}
          className="border-l-2 border-theme-border pl-3 text-sm italic text-theme-text-muted my-2"
        >
          {renderInline(quoteLines.join(' '), k)}
        </blockquote>
      );
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headerCells = splitTableRow(rawLine);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('#')) {
        const rowCells = splitTableRow(lines[i]);
        if (rowCells.length === 0) break;
        bodyRows.push(rowCells);
        i++;
      }
      const k = `b-${blockIdx++}`;
      blocks.push(
        <div key={k} className="overflow-x-auto max-w-full my-3 rounded-lg border border-theme-border">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-theme-surface border-b border-theme-border">
              <tr>
                {headerCells.map((cell, ci) => (
                  <th key={`${k}-h-${ci}`} className="px-3 py-2 font-semibold text-theme-text whitespace-nowrap">
                    {renderInline(cell, `${k}-h-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-border">
              {bodyRows.map((row, ri) => (
                <tr key={`${k}-r-${ri}`} className="bg-theme-bg">
                  {headerCells.map((_, ci) => (
                    <td key={`${k}-r-${ri}-c-${ci}`} className="px-3 py-2 text-theme-text align-top">
                      {renderInline(row[ci] ?? '', `${k}-r-${ri}-c-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Bullet / Ordered list (supports single level nested indented bullet items + embedded code fence lines skipped out)
    const bulletMatch = rawLine.match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      const ordered = /\d+\./.test(bulletMatch[2]);
      const baseIndent = bulletMatch[1].length;
      const topItems: ListItemNode[] = [];

      while (i < lines.length) {
        const cur = lines[i];
        const m = cur.match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
        if (!m) break;
        const indent = m[1].length;
        const text = m[3];
        if (indent > baseIndent && topItems.length > 0) {
          topItems[topItems.length - 1].children.push({ indent, text, children: [] });
        } else {
          topItems.push({ indent, text, children: [] });
        }
        i++;
      }

      blocks.push(renderListItems(topItems, ordered, `b-${blockIdx++}`));
      continue;
    }

    // Paragraph (stop before blank line, heading, fence, hr, list, blockquote, or table)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (!curTrim) break;
      if (
        curTrim.startsWith('```') ||
        /^(#{1,4})\s+/.test(curTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        curTrim.startsWith('>') ||
        /^(\s*)([-*]|\d+\.)\s+/.test(cur) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(curTrim);
      i++;
    }
    const k = `b-${blockIdx++}`;
    blocks.push(
      <p key={k} className="text-sm text-theme-text leading-relaxed my-2">
        {renderInline(paraLines.join(' '), k)}
      </p>
    );
  }

  return <div className={`space-y-1 min-w-0 max-w-full ${className}`}>{blocks}</div>;
};
