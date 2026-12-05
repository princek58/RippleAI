import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ProjectDocsCard } from '../features/reports/ProjectDocsCard.js';
import { api, ApiClientError } from '../lib/api.js';

describe('ProjectDocsCard Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders empty state when no projectId is provided', () => {
    render(<ProjectDocsCard projectId={null} />);
    expect(screen.getByTestId('docs-empty')).toBeInTheDocument();
    expect(screen.getByText(/Select a project to preview project documentation/i)).toBeInTheDocument();
  });

  it('renders scan required error state when isNeverScanned is true', async () => {
    render(<ProjectDocsCard projectId="p-new" isNeverScanned={true} />);
    await waitFor(() => {
      expect(screen.getByTestId('docs-error')).toBeInTheDocument();
      expect(screen.getByText(/Project requires a completed scan to generate documentation/i)).toBeInTheDocument();
    });
  });

  it('renders loading state then loaded content with tabs and privacy note', async () => {
    const mockDocResponse = {
      kind: 'readme',
      lang: 'en',
      markdown: '# Test App\n\n## Overview\nThis project has 10 files in 2 areas.\n\n---\nBased on a static scan; nothing was run.',
      sections: [{ id: 'overview', title: 'Overview', content: 'This project has 10 files in 2 areas.' }],
      stats: { fileCount: 10, routeCount: 2, envVarCount: 1, findingCount: 3 },
    };

    const spy = vi.spyOn(api, 'getProjectDocs').mockResolvedValue(mockDocResponse);

    render(<ProjectDocsCard projectId="p-123" projectName="Test App" />);

    // Privacy note is always visible
    expect(screen.getByTestId('docs-privacy-note')).toHaveTextContent('Based on a static scan; nothing was run. Secret values are never shown.');

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toBeInTheDocument();
    });

    const preview = screen.getByTestId('doc-preview');
    expect(preview.querySelector('h1')).toBeNull();
    expect(preview.querySelector('h2')).toHaveTextContent('Test App');
    expect(preview.textContent).not.toContain('# Test App');
    expect(preview).toHaveTextContent('This project has 10 files in 2 areas.');
    expect(preview).toHaveTextContent('Based on a static scan; nothing was run.');
    expect(spy).toHaveBeenCalledWith('p-123', 'readme', 'en', expect.any(AbortSignal));

    // Switch to API Reference tab
    spy.mockResolvedValueOnce({
      ...mockDocResponse,
      kind: 'api',
      markdown: '# API Reference\n\n## Endpoints Summary\n- `GET /api/items`',
    });

    fireEvent.click(screen.getByTestId('doc-tab-api'));

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toHaveTextContent('API Reference');
    });
    expect(spy).toHaveBeenCalledWith('p-123', 'api', 'en', expect.any(AbortSignal));

    // Switch to ENV Reference tab
    spy.mockResolvedValueOnce({
      ...mockDocResponse,
      kind: 'env',
      markdown: '# Environment Configuration\n\n```env\nPORT=\n```',
    });

    fireEvent.click(screen.getByTestId('doc-tab-env'));

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toHaveTextContent('PORT=');
    });
    expect(spy).toHaveBeenCalledWith('p-123', 'env', 'en', expect.any(AbortSignal));

    // Switch language to Hinglish
    spy.mockResolvedValueOnce({
      ...mockDocResponse,
      kind: 'env',
      lang: 'hi',
      markdown: '# Environment Configuration: demo\n\n## Mile Hue Variables',
    });

    fireEvent.click(screen.getByTestId('doc-lang-hi'));

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toHaveTextContent('Mile Hue Variables');
    });
    expect(spy).toHaveBeenCalledWith('p-123', 'env', 'hi', expect.any(AbortSignal));
  });

  it('supports copy to clipboard and download .md triggers', async () => {
    const mockDocResponse = {
      kind: 'readme',
      lang: 'en',
      markdown: '# Test App\n\nContent for copy/download',
      sections: [],
      stats: { fileCount: 5, routeCount: 1, envVarCount: 0, findingCount: 0 },
    };

    vi.spyOn(api, 'getProjectDocs').mockResolvedValue(mockDocResponse);

    // Mock clipboard
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });

    // Mock URL object methods
    const createObjectURL = vi.fn().mockReturnValue('blob:test');
    const revokeObjectURL = vi.fn();
    globalThis.URL.createObjectURL = createObjectURL;
    globalThis.URL.revokeObjectURL = revokeObjectURL;

    render(<ProjectDocsCard projectId="p-123" projectName="Test App" />);

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toBeInTheDocument();
    });

    // Test Copy
    fireEvent.click(screen.getByTestId('copy-doc-button'));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(mockDocResponse.markdown);
      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });

    // Test Download
    fireEvent.click(screen.getByTestId('download-doc-button'));
    expect(createObjectURL).toHaveBeenCalled();
  });

  it('scans generated output and verifies complete absence of forbidden certainty words', async () => {
    const sampleMarkdown =
      '# Sample Docs\n\n' +
      '## Overview\n' +
      'This project has 10 files in 2 areas.\n\n' +
      '## Areas to Review\n' +
      '- `dep_unused`: 2 items may need a look.\n\n' +
      '---\nBased on a static scan; nothing was run.';

    vi.spyOn(api, 'getProjectDocs').mockResolvedValue({
      kind: 'readme',
      lang: 'en',
      markdown: sampleMarkdown,
      sections: [],
      stats: { fileCount: 10, routeCount: 1, envVarCount: 1, findingCount: 2 },
    });

    render(<ProjectDocsCard projectId="p-audit" projectName="Audit Project" />);

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toBeInTheDocument();
    });

    const renderedText = screen.getByTestId('doc-preview').textContent || '';
    const forbiddenWords = ['verified', 'guarantee', 'guaranteed', '100%', 'certain', 'certify'];
    for (const word of forbiddenWords) {
      expect(new RegExp(`\\b${word}\\b`, 'i').test(renderedText)).toBe(false);
    }
  });

  it('renders error state and retries on failure', async () => {
    const spy = vi.spyOn(api, 'getProjectDocs').mockRejectedValueOnce(new Error('Network error'));

    render(<ProjectDocsCard projectId="p-err" projectName="Error App" />);

    await waitFor(() => {
      expect(screen.getByTestId('docs-error')).toBeInTheDocument();
    });
    expect(screen.getByText(/Backend is not reachable/i)).toBeInTheDocument();

    // Now mock success for retry
    spy.mockResolvedValueOnce({
      kind: 'readme',
      lang: 'en',
      markdown: '# Recovered App',
      sections: [],
      stats: { fileCount: 1, routeCount: 0, envVarCount: 0, findingCount: 0 },
    });

    fireEvent.click(screen.getByTestId('docs-retry-button'));

    await waitFor(() => {
      expect(screen.getByTestId('doc-preview')).toBeInTheDocument();
      expect(screen.getByTestId('doc-preview').querySelector('h1')).toBeNull();
      expect(screen.getByTestId('doc-preview').querySelector('h2')).toHaveTextContent('Recovered App');
    });
  });

  it('hides ProjectDocsCard cleanly when backend returns DOCS_GEN_DISABLED', async () => {
    vi.spyOn(api, 'getProjectDocs').mockRejectedValueOnce(
      new ApiClientError('Documentation generation is disabled [DOCS_GEN_DISABLED]', 404, 'DOCS_GEN_DISABLED')
    );

    render(<ProjectDocsCard projectId="p-disabled" projectName="Disabled App" />);

    await waitFor(() => {
      expect(screen.queryByTestId('project-docs-card')).not.toBeInTheDocument();
    });
    expect(screen.queryByTestId('docs-error')).not.toBeInTheDocument();
  });
});
