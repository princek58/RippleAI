import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { VerificationCoverage, getSegmentDisplayText } from '../features/overview/VerificationCoverage.js';
import { FindingsBySeverityBar } from '../features/overview/FindingsBySeverityBar.js';
import { ProjectSwitcher } from '../components/layout/ProjectSwitcher.js';
import { ScanHistoryStrip } from '../features/investigations/ScanHistoryStrip.js';
import { ExplanationCard } from '../features/overview/ExplanationCard.js';
import { AuthProvider } from '../features/auth/AuthContext.js';
import * as authApi from '../features/auth/authApi.js';
import { ProjectProvider } from '../lib/projectContext.js';
import { api } from '../lib/api.js';
import type { ProjectSummary, Scan } from '../../../shared/types.js';

describe('UI Polish & Anti-Truncation Regressions', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows count only when segment is too narrow and renders full label + legend when wide', () => {
    expect(getSegmentDisplayText(2, 9, 'Confirmed', 220)).toBe('2');
    expect(getSegmentDisplayText(2, 9, 'Likely', 220)).toBe('2');
    expect(getSegmentDisplayText(5, 9, 'Hypothesis', 220)).toBe('5 Hypothesis');
    expect(getSegmentDisplayText(1, 100, 'Confirmed', 220)).toBe('');
    expect(getSegmentDisplayText(2, 9, 'Confirmed', 460)).toBe('2 Confirmed');
  });

  it('VerificationCoverage never renders CSS truncate class or partial label text in narrow segments while preserving legend below', () => {
    render(
      <VerificationCoverage
        byVerification={{ fix_verified: 1, fix_proposed: 1, reproduced: 2, not_tested: 5 }}
        byConfidence={{ confirmed: 2, likely: 2, hypothesis: 5 }}
      />
    );

    const confirmedSeg = screen.getByTestId('c-segment-confirmed');
    expect(confirmedSeg.textContent).toBe('2');
    expect(confirmedSeg.className).not.toContain('truncate');
    expect(confirmedSeg.querySelector('.truncate')).toBeNull();

    const proposedSeg = screen.getByTestId('v-segment-fix_proposed');
    expect(proposedSeg.textContent).toBe('1');
    expect(proposedSeg.className).not.toContain('truncate');

    expect(screen.getByText('Confirmed (2)')).toBeInTheDocument();
    expect(screen.getByText('Likely (2)')).toBeInTheDocument();
    expect(screen.getByText('Hypothesis (5)')).toBeInTheDocument();
    expect(screen.getByText('Fix verified (1)')).toBeInTheDocument();
    expect(screen.getByText('Fix proposed (1)')).toBeInTheDocument();
  });

  it('FindingsBySeverityBar displays full label and count cleanly without cramped inner bar text', () => {
    render(
      <FindingsBySeverityBar
        bySeverity={{ critical: 1, high: 2, medium: 3, low: 40, unknown: 0 }}
      />
    );

    expect(screen.getByTestId('severity-count-critical')).toHaveTextContent('1');
    expect(screen.getByTestId('severity-count-high')).toHaveTextContent('2');
    const chart = screen.getByTestId('findings-by-severity-chart');
    const bars = chart.querySelectorAll('.h-3\\.5 > div');
    expect(bars.length).toBe(5);
    bars.forEach((bar) => {
      expect(bar.textContent?.trim()).toBe('');
    });
  });

  it('ProjectSwitcher empty state prevents mobile header overlap with responsive max-width and min-w-0', async () => {
    vi.spyOn(api, 'getProjects').mockResolvedValue([]);
    render(
      <MemoryRouter>
        <ProjectSwitcher />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('project-switcher-empty')).toBeInTheDocument();
    });

    const emptyBox = screen.getByTestId('project-switcher-empty');
    expect(emptyBox.className).toContain('min-w-0');
    expect(emptyBox.className).toContain('max-w-full');
    const label = emptyBox.querySelector('span');
    expect(label?.className).toContain('max-w-[90px]');
    expect(label?.getAttribute('title')).toBe('Upload your first project');
  });

  it('ScanHistoryStrip provides title tooltips on truncated notes, wraps cleanly on 390px, and ExplanationCard keeps 40px mobile toggle buttons', () => {
    const scans: Scan[] = [
      {
        id: 'scan-1',
        project_id: 'p-1',
        status: 'completed',
        started_at: '2026-12-01T10:00:00Z',
        finished_at: '2026-12-01T10:00:05Z',
        files_total: 10,
        files_skipped: 0,
        notes: 'Initial repository scan completed cleanly with long summary description',
      },
    ];

    render(<ScanHistoryStrip projectId="p-1" initialScans={scans} />);
    const noteEl = screen.getByText('Initial repository scan completed cleanly with long summary description');
    expect(noteEl.getAttribute('title')).toBe('Initial repository scan completed cleanly with long summary description');
    const toggleBtn = screen.getByTestId('scan-history-mobile-toggle');
    expect(toggleBtn.parentElement?.className).toContain('flex-wrap');

    cleanup();
    const summary: ProjectSummary = {
      lastScan: { finished_at: '2026-12-01T10:00:05Z', status: 'completed' },
      counts: { nodes: 12, edges: 5, unresolvedEdges: 0, files: 10 },
      kpi: { openFindings: 2, criticalPlusHigh: 0, fixesPendingApproval: 0, verifiedFixes: 0 },
      bySeverity: { critical: 0, high: 0, medium: 1, low: 1, unknown: 0 },
      byConfidence: { confirmed: 1, likely: 1, hypothesis: 0 },
      byVerification: { fix_verified: 0, fix_proposed: 0, reproduced: 0, not_tested: 2 },
      affectedModules: [],
    };

    render(<ExplanationCard summary={summary} />);
    expect(screen.getByTestId('lang-toggle-en').className).toContain('min-h-[40px]');
    expect(screen.getByTestId('lang-toggle-hinglish').className).toContain('min-h-[40px]');
  });

  it('ProjectProvider does not call api.getProjects() before auth session check finishes when accounts are enforced', async () => {
    const getProjectsSpy = vi.spyOn(api, 'getProjects').mockResolvedValue([]);
    vi.spyOn(authApi, 'fetchAuthConfig').mockResolvedValue({
      enforced: true,
      signupEnabled: true,
      emailRequired: false,
      quotaEnabled: false,
    } as any);
    vi.spyOn(authApi, 'fetchAuthMe').mockRejectedValue(new Error('401 Unauthorized'));

    render(
      <AuthProvider>
        <ProjectProvider>
          <div>child</div>
        </ProjectProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(authApi.fetchAuthConfig).toHaveBeenCalledTimes(1);
    });
    expect(getProjectsSpy).not.toHaveBeenCalled();
  });
});
