import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { SafeMarkdown } from '../lib/markdownRenderer.js';

describe('SafeMarkdown Renderer', () => {
  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
  });

  it('renders headings, paragraphs, nested bullet lists, tables, code blocks, inline code, bold, and hr cleanly', () => {
    const md = [
      '# Main Title',
      '',
      '## Overview',
      'This project has **17 files** with inline `config.ts`.',
      '',
      '### Project Areas',
      '- **backend** (`src/index.ts`): server code',
      '  - nested detail line',
      '',
      '| Variable | File | Status |',
      '| :--- | :--- | :--- |',
      '| `DB_URL` | `db.ts:1` | Yes |',
      '',
      '```env',
      '# comment',
      'DB_URL=',
      '```',
      '',
      '---',
      'Based on a static scan; nothing was run.',
    ].join('\n');

    const { container } = render(<SafeMarkdown content={md} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Main Title');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Overview');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Project Areas');

    expect(container.textContent).not.toContain('# Main Title');
    expect(container.textContent).not.toContain('## Overview');
    expect(container.textContent).not.toContain('| :--- |');

    expect(container.querySelector('strong')).toHaveTextContent('17 files');
    expect(container.querySelectorAll('code').length).toBeGreaterThanOrEqual(4);

    const table = container.querySelector('table');
    expect(table).not.toBeNull();
    expect(table?.parentElement?.className).toContain('overflow-x-auto');
    expect(table?.querySelectorAll('th').length).toBe(3);
    expect(table?.querySelectorAll('tbody td')[0]).toHaveTextContent('DB_URL');

    expect(container.querySelectorAll('ul').length).toBe(2);
    expect(screen.getByTestId('doc-code-block')).toHaveTextContent('DB_URL=');
    expect(container.querySelector('hr')).not.toBeNull();
    expect(container.textContent).toContain('Based on a static scan; nothing was run.');
  });

  it('renders markdown links strictly as disabled plain text and blocks HTML/XSS injection across all elements', () => {
    const hostileMd = [
      '# <script>window.__xss=1</script> Title',
      '',
      'Click [bad link](javascript:alert(1)) or [ext](https://evil.example).',
      '',
      '- Item with <img src=x onerror="alert(1)"> payload',
      '',
      '| Col A | Col B |',
      '| :--- | :--- |',
      '| <a href="https://evil.example">injected</a> | <svg onload="alert(2)">cell</svg> |',
    ].join('\n');

    const { container } = render(<SafeMarkdown content={hostileMd} />);

    // Zero clickable links anywhere in rendered output
    expect(container.querySelectorAll('a').length).toBe(0);
    expect(container.querySelectorAll('script').length).toBe(0);
    expect(container.querySelectorAll('img').length).toBe(0);
    expect(container.querySelectorAll('svg').length).toBe(0);

    // Link label remains visible as non-clickable text
    expect(container.textContent).toContain('bad link');
    expect(container.textContent).not.toContain('javascript:alert(1)');

    // Escaped table text contains the literal characters rather than injected DOM elements
    const td = container.querySelector('tbody td');
    expect(td?.textContent).toContain('<a href="https://evil.example">injected</a>');
    expect(td?.querySelector('a')).toBeNull();
  });

  it('supports both light and dark themes and keeps table wrappers overflow-safe at 390px', () => {
    const md = '| VeryLongVariableHeaderName | VeryLongPathInTable | Notes |\n| :--- | :--- | :--- |\n| `SUPER_LONG_VARIABLE` | `backend/src/deep/path/file.ts:12` | No |';

    for (const theme of ['light', 'dark'] as const) {
      document.documentElement.setAttribute('data-theme', theme);
      if (theme === 'dark') document.documentElement.classList.add('dark');
      else document.documentElement.classList.remove('dark');

      const { container, unmount } = render(
        <div style={{ width: '350px' }}>
          <SafeMarkdown content={md} />
        </div>
      );

      const rootDiv = container.firstElementChild?.firstElementChild;
      expect(rootDiv?.className).toContain('max-w-full');
      const tableWrapper = container.querySelector('table')?.parentElement;
      expect(tableWrapper?.className).toContain('overflow-x-auto');
      expect(tableWrapper?.className).toContain('max-w-full');
      unmount();
    }
  });
});
