import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProjectCard } from '../features/projects/ProjectCard.js';
import { JourneyStepper } from '../features/tour/JourneyStepper.js';
import type { RequestJourney } from '../../../shared/types.js';

describe('Mobile Tap Targets & UI Polish', () => {
  it('ProjectCard options trigger meets >= 40px mobile tap target class requirements', () => {
    render(
      <MemoryRouter>
        <ProjectCard
          project={{
            id: '11111111-1111-4111-8111-111111111111',
            name: 'demo-app',
            created_at: '2026-12-01T00:00:00Z',
            size_bytes: 1024,
            file_count: 5,
            languages: ['TypeScript'],
            last_scan_at: '2026-12-01T00:00:00Z',
          }}
          onOpen={() => {}}
          onRescan={async () => {}}
          onDelete={async () => {}}
        />
      </MemoryRouter>
    );

    const menuBtn = screen.getByTestId('project-menu-button-11111111-1111-4111-8111-111111111111');
    expect(menuBtn.className).toContain('min-h-[40px]');
    expect(menuBtn.className).toContain('min-w-[40px]');
  });

  it('JourneyStepper Play and Reset buttons preserve mobile >= 40px tap targets', () => {
    const sampleJourney: RequestJourney = {
      id: 'j-1',
      title: 'GET /api/demo',
      method: 'GET',
      endpoint: '/api/demo',
      steps: [
        {
          stepIndex: 1,
          type: 'client_component',
          label: 'Client submits request',
          path: 'src/form.tsx',
          line: 10,
          confidence: 'Detected',
        },
        {
          stepIndex: 2,
          type: 'route_handler',
          label: 'Router handles GET',
          path: 'src/routes.ts',
          line: 25,
          confidence: 'Detected',
        },
      ],
      databaseAccess: {
        detected: false,
        confidence: 'Unknown',
        note: 'None detected',
      },
      unresolvedNotes: [],
    };

    render(
      <MemoryRouter>
        <JourneyStepper journeys={[sampleJourney]} />
      </MemoryRouter>
    );

    const playBtn = screen.getByLabelText(/Play through request steps|Pause play through/i);
    const resetBtn = screen.getByLabelText(/Reset to step 1/i);
    expect(playBtn.className).toContain('min-h-[40px]');
    expect(resetBtn.className).toContain('min-h-[40px]');
  });
});
