import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDatabase } from '../../db/connection.js';
import {
  getAISettings,
  getProjectAISettings,
  getCachedAIResponse,
  setCachedAIResponse,
} from '../../db/aiRepository.js';
import { getAIConfig } from '../ai/aiConfig.js';
import { createAIAdapter } from '../ai/aiService.js';
import { consumeRateLimit } from '../ai/rateLimiter.js';
import { AIServiceError } from '../ai/errors.js';
import type { AIAdapter, AIConfig } from '../ai/types.js';
import type {
  TourNarrativeFallbackReason,
  TourNarrativeLang,
  TourNarrativeResponse,
} from '../../types.js';
import { buildProjectTour } from './tourService.js';
import { buildTourEvidencePacket } from './tourEvidence.js';
import { buildTourSystemPrompt, buildTourUserPrompt } from './tourPrompt.js';
import { validateTourNarrative } from './tourNarrativeValidator.js';

export interface BuildTourNarrativeOptions {
  db?: Database.Database;
  adapter?: AIAdapter;
  config?: AIConfig;
}

const PROMPT_VERSION = 'v1';

/**
 * Computes deterministic SHA-256 cache key for the tour narrative.
 * Key components: sha256(scanId + lang + packetHash + promptVersion + model)
 */
function computeTourCacheKey(
  scanId: string,
  lang: TourNarrativeLang,
  packetJson: string,
  model: string
): string {
  const packetHash = crypto.createHash('sha256').update(packetJson).digest('hex');
  return crypto
    .createHash('sha256')
    .update(`${scanId}:${lang}:${packetHash}:${PROMPT_VERSION}:${model}`)
    .digest('hex');
}

/**
 * Builds the plain-language, evidence-grounded Tour Narrative.
 * - Always prioritizes evidence-grounded AI text when available and valid.
 * - Automatically falls back to deterministic offline walkthrough if AI is unconfigured,
 *   disabled, rate-limited, times out, throws errors, or produces ungrounded text.
 * - Never throws an HTTP error due to an AI service error.
 *
 * NOTE ON SHARE_CODE:
 * In Ripple AI, project_ai_settings.share_code controls whether raw source code lines
 * can be shared with external LLMs. Because the Tour Evidence Packet strictly excludes
 * all source code, AST snippets, and raw file contents (names, paths, and graph edges only),
 * the share_code setting is irrelevant to Tour generation and does not block the tour.
 *
 * NOTE ON OFFLINE HINDI HEADINGS:
 * When falling back to offline walkthrough in 'hi' (Hindi/Hinglish) mode, translating the
 * offline markdown template headings is not required. The offline fallback narrative is returned
 * as-is with isAiGenerated: false and fallbackReason set.
 */
export async function buildTourNarrative(
  projectId: string,
  lang: TourNarrativeLang,
  options?: BuildTourNarrativeOptions
): Promise<TourNarrativeResponse> {
  const db = options?.db || getDatabase();

  // 1. Fetch deterministic tour data (throws 404 PROJECT_NOT_FOUND, 409 SCAN_REQUIRED, 409 PROJECT_FILES_MISSING)
  const tour = buildProjectTour(projectId, { db });

  // 2. Build compact evidence packet and allowedPaths set
  const { packet, allowedPaths, jsonString } = buildTourEvidencePacket(tour);

  // Helper for clean offline fallback responses
  const returnOfflineFallback = (
    reason: TourNarrativeFallbackReason | string
  ): TourNarrativeResponse => ({
    projectId,
    scanId: tour.scanId,
    lang,
    isAiGenerated: false,
    headline: tour.walkthrough.headline,
    narrativeMarkdown: tour.walkthrough.narrativeMarkdown,
    whatWasNotChecked: tour.walkthrough.whatWasNotChecked,
    fallbackReason: reason,
    cached: false,
    generatedAt: new Date().toISOString(),
  });

  // 3. Check Global and Project AI Consent
  const globalSettings = getAISettings();
  const projectSettings = getProjectAISettings(projectId);

  if (!globalSettings.ai_enabled || !projectSettings.ai_enabled) {
    return returnOfflineFallback('AI_DISABLED');
  }

  // 4. Check AI Configuration
  const aiConfig = options?.config || getAIConfig();
  if (!options?.adapter && !aiConfig.configured) {
    return returnOfflineFallback('AI_NOT_CONFIGURED');
  }

  // 5. Check Rate Limit
  const rateLimitResult = consumeRateLimit(aiConfig.ratePerMinute);
  if (!rateLimitResult.allowed) {
    return returnOfflineFallback('AI_RATE_LIMITED');
  }

  // 6. Check SQLite ai_cache table
  const activeModel = aiConfig.model || 'default';
  const cacheKey = computeTourCacheKey(tour.scanId, lang, jsonString, activeModel);
  const cachedText = getCachedAIResponse(cacheKey);

  if (cachedText) {
    return {
      projectId,
      scanId: tour.scanId,
      lang,
      isAiGenerated: true,
      provider: aiConfig.provider,
      headline: tour.walkthrough.headline,
      narrativeMarkdown: cachedText,
      whatWasNotChecked: tour.walkthrough.whatWasNotChecked,
      cached: true,
      generatedAt: new Date().toISOString(),
    };
  }

  // 7. Build System & User Prompts
  const systemPrompt = buildTourSystemPrompt();
  const userPrompt = buildTourUserPrompt(jsonString, lang);

  // 8. Invoke AI with failover support
  let generatedText: string | null = null;
  let providerUsed: string = aiConfig.provider;

  if (options?.adapter) {
    // Injected mock adapter for unit/integration tests
    try {
      const resp = await options.adapter.generate({
        systemPrompt,
        userPrompt,
        maxTokens: 1200,
      });
      generatedText = resp.text;
      providerUsed = resp.provider || aiConfig.provider;
    } catch (err: any) {
      const mappedReason = mapAIErrorToFallbackReason(err);
      return returnOfflineFallback(mappedReason);
    }
  } else {
    // Multi-candidate failover execution (reusing the existing chat fallback pattern)
    const candidates =
      aiConfig.candidates && aiConfig.candidates.length > 0
        ? aiConfig.candidates
        : [
            {
              provider: aiConfig.provider,
              apiKey: aiConfig.apiKey,
              model: aiConfig.model,
              apiBase: aiConfig.apiBase,
            },
          ];

    let lastError: any = null;

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (i > 0) {
        consumeRateLimit(aiConfig.ratePerMinute);
      }

      const candidateConfig: AIConfig = {
        ...aiConfig,
        provider: candidate.provider,
        apiKey: candidate.apiKey,
        model: candidate.model,
        apiBase: candidate.apiBase,
      };

      try {
        const adapter = createAIAdapter(candidateConfig);
        const resp = await adapter.generate({
          systemPrompt,
          userPrompt,
          maxTokens: 1200,
        });

        if (resp && resp.text && resp.text.trim().length > 0) {
          generatedText = resp.text;
          providerUsed = candidate.provider;
          break; // Success!
        }
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!generatedText) {
      const mappedReason = mapAIErrorToFallbackReason(lastError);
      return returnOfflineFallback(mappedReason);
    }
  }

  // 9. Validate Model Output against evidence grounding rules
  const validation = validateTourNarrative(generatedText, allowedPaths, packet);
  if (!validation.valid) {
    // Ungrounded or invalid output: fallback to offline text
    console.warn('[Tour Narrative Validation Failed]:', validation.reason);
    console.warn('[Tour Generated Text Was]:\n', generatedText);
    return returnOfflineFallback('VALIDATION_FAILED');
  }

  // 10. Cache valid AI response and return
  setCachedAIResponse(cacheKey, generatedText, providerUsed, activeModel);

  return {
    projectId,
    scanId: tour.scanId,
    lang,
    isAiGenerated: true,
    provider: providerUsed,
    headline: tour.walkthrough.headline,
    narrativeMarkdown: generatedText,
    whatWasNotChecked: tour.walkthrough.whatWasNotChecked,
    cached: false,
    generatedAt: new Date().toISOString(),
  };
}

function mapAIErrorToFallbackReason(err: any): TourNarrativeFallbackReason {
  if (!err) return 'AI_UNAVAILABLE';
  const code = err.code || err.message || '';
  if (code.includes('QUOTA') || code.includes('429') || err.statusCode === 429) {
    return 'AI_QUOTA_EXHAUSTED';
  }
  if (code.includes('TIMEOUT') || code.includes('504') || err.statusCode === 504) {
    return 'AI_TIMEOUT';
  }
  if (code.includes('RATE_LIMIT')) {
    return 'AI_RATE_LIMITED';
  }
  if (code.includes('NOT_CONFIGURED')) {
    return 'AI_NOT_CONFIGURED';
  }
  return 'AI_UNAVAILABLE';
}
