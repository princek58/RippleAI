import type {
  ProjectTourResponse,
  TourNarrativeResponse,
} from '../../../../shared/types.js';
import { apiFetch, ApiClientError } from '../../lib/api.js';

export { ApiClientError };

/**
 * Fetches the static deterministic tour data for a project.
 * GET /api/projects/:id/tour
 */
export async function getProjectTour(
  projectId: string,
  signal?: AbortSignal
): Promise<ProjectTourResponse> {
  return apiFetch<ProjectTourResponse>(`/api/projects/${projectId}/tour`, {
    signal,
  });
}

/**
 * Requests an evidence-grounded AI plain-language walkthrough narrative.
 * POST /api/projects/:id/tour/narrative
 */
export async function requestTourNarrative(
  projectId: string,
  lang: 'en' | 'hi' = 'en',
  signal?: AbortSignal
): Promise<TourNarrativeResponse> {
  return apiFetch<TourNarrativeResponse>(`/api/projects/${projectId}/tour/narrative`, {
    method: 'POST',
    body: JSON.stringify({ lang }),
    signal,
    timeoutMs: 45000,
  });
}
