/**
 * backend/src/services/docsgen/templates.ts
 *
 * Deterministic plain-language templates and formatting helpers for project documentation.
 */

import type { DocLang } from './types.js';

export const FORBIDDEN_WORDS_REGEX = /\b(verified|guarantee|guaranteed|100%|certain|certify)\b/i;

export function scrubManifestCommand(cmd: string): string {
  if (!cmd) return '';
  let scrubbed = cmd.trim();
  scrubbed = scrubbed.replace(/(?:password|secret|token|api[_-]?key)\s*[:=]\s*['"]?[^\s'"]+/gi, '$1=***');
  if (scrubbed.length > 200) {
    scrubbed = scrubbed.slice(0, 197) + '...';
  }
  return scrubbed;
}

export function formatProvenanceFooter(_scanNumber: number, _scanDate: string, lang: DocLang): string {
  if (lang === 'hi') {
    return 'Yeh static scan par aadharit hai; koi code run nahi kiya gaya.';
  }
  return 'Based on a static scan; nothing was run.';
}

export interface DocStringBundle {
  overviewHeading: string;
  howToRunHeading: string;
  noCommandsMessage: string;
  architectureHeading: string;
  envHeading: string;
  noEnvMessage: string;
  routesHeading: string;
  noRoutesMessage: string;
  issuesHeading: string;
  noIssuesMessage: string;
  apiTitle: string;
  apiSubtitle: string;
  apiSummaryHeading: string;
  frontendCallsLabel: string;
  noFrontendCalls: string;
  envTitle: string;
  envSubtitle: string;
  envDetectedHeading: string;
  envTemplateHeading: string;
  envTemplateIntro: string;
  envTemplateComment: string;
  issuesNoteSingular: string;
  issuesNotePlural: string;
  formatOverviewSentence: (totalFiles: number, areaCount: number) => string;
  formatLanguagesLine: (languages: string) => string;
  formatRoutesSummary: (routeCount: number, fileCount: number) => string;
  formatEnvCountLine: (count: number) => string;
}

export const STRINGS_EN: DocStringBundle = {
  overviewHeading: 'Overview',
  howToRunHeading: 'How to Run',
  noCommandsMessage: 'How to run: no run commands were found in the project files.',
  architectureHeading: 'Project Areas',
  envHeading: 'Environment Variables',
  noEnvMessage: 'No environment variables were found in the project.',
  routesHeading: 'API Routes',
  noRoutesMessage: 'No HTTP API endpoints were found in this project.',
  issuesHeading: 'Areas to Review',
  noIssuesMessage: 'No issues stood out during the static scan.',
  apiTitle: 'API Reference',
  apiSubtitle: 'HTTP routes found in source files and their frontend callers.',
  apiSummaryHeading: 'Endpoints Summary',
  frontendCallsLabel: 'Frontend calls',
  noFrontendCalls: 'none found',
  envTitle: 'Environment Configuration',
  envSubtitle: 'Environment variables read in code and a matching template.',
  envDetectedHeading: 'Detected Variables',
  envTemplateHeading: 'Suggested `.env.example`',
  envTemplateIntro: 'Copy these keys into your local `.env` file and fill in values (actual values are never shown):',
  envTemplateComment: '# Fill in local environment values',
  issuesNoteSingular: 'item may need a look.',
  issuesNotePlural: 'items may need a look.',
  formatOverviewSentence: (totalFiles, areaCount) =>
    `This project has ${totalFiles} ${totalFiles === 1 ? 'file' : 'files'} in ${areaCount} ${areaCount === 1 ? 'area' : 'areas'}.`,
  formatLanguagesLine: (languages) => `Primary languages: ${languages}.`,
  formatRoutesSummary: (routeCount, fileCount) =>
    `Found ${routeCount} ${routeCount === 1 ? 'route' : 'routes'} across ${fileCount} ${fileCount === 1 ? 'file' : 'files'}.`,
  formatEnvCountLine: (count) =>
    `Found ${count} environment ${count === 1 ? 'variable' : 'variables'}.`,
};

export const STRINGS_HI: DocStringBundle = {
  overviewHeading: 'Project Overview',
  howToRunHeading: 'Kaise Chalayein',
  noCommandsMessage: 'Kaise chalayein: project files mein koi run command nahi mili.',
  architectureHeading: 'Project ke Hisse',
  envHeading: 'Environment Variables',
  noEnvMessage: 'Project mein koi environment variable nahi mila.',
  routesHeading: 'API Routes',
  noRoutesMessage: 'Is project mein koi HTTP API endpoint nahi mila.',
  issuesHeading: 'Review ke Liye Hisse',
  noIssuesMessage: 'Static scan mein koi bada mudda nahi mila.',
  apiTitle: 'API Reference',
  apiSubtitle: 'Source files mein mile HTTP routes aur unke frontend callers.',
  apiSummaryHeading: 'Endpoints ka Summary',
  frontendCallsLabel: 'Frontend calls',
  noFrontendCalls: 'koi nahi mili',
  envTitle: 'Environment Configuration',
  envSubtitle: 'Code mein padhe gaye environment variables aur unka template.',
  envDetectedHeading: 'Mile Hue Variables',
  envTemplateHeading: 'Suggested `.env.example`',
  envTemplateIntro: 'In keys ko apni local `.env` file mein copy karke values bharein (asli values kabhi nahi dikhti):',
  envTemplateComment: '# Apne local environment ki values bharein',
  issuesNoteSingular: 'mamla review maangta hai.',
  issuesNotePlural: 'mamle review maangte hain.',
  formatOverviewSentence: (totalFiles, areaCount) =>
    `Is project mein ${areaCount} ${areaCount === 1 ? 'hisse' : 'hisson'} mein ${totalFiles} ${totalFiles === 1 ? 'file hai' : 'files hain'}.`,
  formatLanguagesLine: (languages) => `Mukhya languages: ${languages}.`,
  formatRoutesSummary: (routeCount, fileCount) =>
    `${fileCount} ${fileCount === 1 ? 'file' : 'files'} mein ${routeCount} ${routeCount === 1 ? 'route mila' : 'routes mile'}.`,
  formatEnvCountLine: (count) =>
    `${count} environment ${count === 1 ? 'variable mila' : 'variables mile'}.`,
};

export function getDocStrings(lang: DocLang): DocStringBundle {
  return lang === 'hi' ? STRINGS_HI : STRINGS_EN;
}
