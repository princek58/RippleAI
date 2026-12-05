import path from 'node:path';
import type {
  ProjectTourResponse,
  RequestJourney,
  TourArchitecture,
  TourEnvVariable,
  TourFindingsSummary,
  TourInventory,
  TourPattern,
  TourTopFinding,
  TourWalkthrough,
} from '../../types.js';

export interface OfflineTourSummaryInput {
  projectName?: string;
  inventory: TourInventory;
  architecture: TourArchitecture;
  requestJourneys: RequestJourney[];
  brokenCalls: RequestJourney[];
  patterns: TourPattern[];
  findingsSummary: TourFindingsSummary;
  envVariables?: TourEnvVariable[];
  topFindings?: TourTopFinding[];
}

/**
 * Pure template function that generates the offline deterministic tour walkthrough.
 * Strictly adheres to master rules:
 * - Deterministic (same input -> identical output)
 * - Zero AI calls, zero network
 * - English text only
 * - Contains "read, not run"
 * - Mentions only files, languages, and numbers present in the tour input data
 * - Contains no banned words ("algorithm", "verified", "guarantee", "100%")
 * - Contains zero person names
 */
export function buildOfflineTourSummary(data: OfflineTourSummaryInput): TourWalkthrough {
  const {
    projectName,
    inventory,
    architecture,
    requestJourneys,
    brokenCalls,
    patterns,
    findingsSummary,
  } = data;

  const totalCodeFiles = inventory.languages.reduce((acc, l) => acc + l.fileCount, 0);
  const configCount = inventory.configFiles?.length || 0;
  const configPhrase =
    configCount > 0
      ? ` plus ${configCount} configuration file${configCount === 1 ? '' : 's'}`
      : '';
  const primaryLang = inventory.languages.length > 0 ? inventory.languages[0].name : 'Codebase';
  const styleName = architecture.style?.name || 'Modular Architecture';

  const pythonCount = inventory.languages.find((l) => l.name === 'Python')?.fileCount || 0;
  const jsTsCount = inventory.languages
    .filter((l) => ['JavaScript', 'JavaScript (JSX)', 'TypeScript', 'TypeScript (TSX)'].includes(l.name))
    .reduce((acc, l) => acc + l.fileCount, 0);
  const isPythonDominant = pythonCount > jsTsCount && pythonCount > 0;

  const headline = `${projectName || 'Project'} Tour: ${styleName} (${primaryLang})`;

  const lines: string[] = [];
  lines.push(`# ${headline}`);
  lines.push('');

  // 1. What this project is made of
  lines.push('## What this project is made of');
  lines.push(
    `This project contains ${totalCodeFiles} code file${totalCodeFiles === 1 ? '' : 's'}${configPhrase} analysed across ${
      inventory.languages.length
    } language dialect${inventory.languages.length === 1 ? '' : 's'}:`
  );
  for (const lang of inventory.languages) {
    lines.push(`- **${lang.name}**: ${lang.fileCount} file${lang.fileCount === 1 ? '' : 's'} (${lang.percentage}%)`);
  }

  if (inventory.frameworks.length > 0) {
    lines.push('');
    lines.push('Detected frameworks:');
    for (const fw of inventory.frameworks) {
      lines.push(`- **${fw.name}** (${fw.confidence})`);
    }
  }

  if (inventory.entrypoints.length > 0) {
    lines.push('');
    lines.push('Primary entrypoints:');
    for (const ep of inventory.entrypoints) {
      lines.push(`- \`${ep.path}\` (${ep.role})`);
    }
  }

  if (inventory.configFiles && inventory.configFiles.length > 0) {
    lines.push('');
    lines.push('Configuration templates:');
    for (const cf of inventory.configFiles) {
      lines.push(`- \`${cf}\``);
    }
  } else if (data.envVariables && data.envVariables.length > 0) {
    lines.push('');
    lines.push('Configuration:');
    lines.push('no environment template file was found; variables below were found in code:');
    for (const ev of data.envVariables) {
      const readers =
        ev.readBy && ev.readBy.length > 0
          ? ` (read by ${ev.readBy.map((p) => path.basename(p)).join(', ')})`
          : '';
      lines.push(`- \`${ev.name}\`${readers}`);
    }
  }

  if (architecture.modules && architecture.modules.length > 0) {
    lines.push('');
    const moduleNames = architecture.modules.map((m) => `\`${m.label}\``).join(', ');
    lines.push(
      `Architecture contains ${architecture.modules.length} modules (${moduleNames}) connected across ${architecture.connections.length} cross-module dependency link${architecture.connections.length === 1 ? '' : 's'}.`
    );
    const httpLinks = architecture.connections.filter((c) => c.kind === 'http');
    if (httpLinks.length > 0) {
      lines.push(
        `Cross-module communication includes ${httpLinks.length} HTTP link${httpLinks.length === 1 ? '' : 's'} where frontend modules call backend endpoints over HTTP.`
      );
    }
  }

  lines.push('');

  // 2. How a request travels
  lines.push('## How a request travels');
  if (requestJourneys.length > 0) {
    // Pick the journey with the most steps (tie: GET before POST, then alphabetical)
    const sortedJourneys = [...requestJourneys].sort((a, b) => {
      const stepDiff = (b.steps?.length || 0) - (a.steps?.length || 0);
      if (stepDiff !== 0) return stepDiff;

      // Tie breaker: GET before POST
      if (a.method !== b.method) {
        if (a.method === 'GET') return -1;
        if (b.method === 'GET') return 1;
        return a.method.localeCompare(b.method);
      }

      const titleA = a.title || a.endpoint || '';
      const titleB = b.title || b.endpoint || '';
      return titleA.localeCompare(titleB);
    });

    const chosenJourney = sortedJourneys[0];
    lines.push(
      `Tracing request journey for \`${chosenJourney.title}\` (${chosenJourney.steps.length} steps):`
    );
    lines.push('');

    for (const step of chosenJourney.steps) {
      let stepDesc = '';
      switch (step.type) {
        case 'client_component':
          stepDesc = `Client component \`${step.path}\` triggers an HTTP call to \`${chosenJourney.endpoint}\`.`;
          break;
        case 'api_endpoint':
          stepDesc = `API endpoint \`${step.label}\` matches the incoming request path.`;
          break;
        case 'route_handler':
          stepDesc = `Route handler in \`${step.path}\` receives and processes the request.`;
          break;
        case 'server_mount':
          stepDesc = `Server application \`${step.path}\` (mount) mounts the router (\`${step.label}\`).`;
          break;
        case 'service':
          stepDesc = `Business logic executes in service module \`${step.path}\`.`;
          break;
        case 'model':
          stepDesc = `Entity schema and persistence logic defined in model \`${step.path}\`.`;
          break;
        case 'database':
          stepDesc = `Database connection client initialized in \`${step.path}\`.`;
          break;
        case 'config': {
          const readerMatch = step.label.match(/\(read by ([^)]+)\)/);
          const readerSuffix = readerMatch ? ` (as read by ${path.basename(readerMatch[1])})` : '';
          stepDesc = `Configuration parameter \`${step.path}\` loaded from environment${readerSuffix}.`;
          break;
        }
        default:
          stepDesc = `Execution proceeds through \`${step.path}\`.`;
      }
      lines.push(`${step.stepIndex}. **[${step.type}]** ${stepDesc}`);
    }

    if (chosenJourney.databaseAccess && chosenJourney.databaseAccess.detected) {
      lines.push('');
      lines.push(
        `Database access detected via model \`${chosenJourney.databaseAccess.modelPath}\`: ${chosenJourney.databaseAccess.note}`
      );
    }
  } else {
    lines.push('No complete HTTP request journeys were detected in this codebase.');
  }

  lines.push('');

  // 3. Patterns we detected / likely / could not decide
  lines.push('## Patterns we detected / likely / could not decide');
  const detectedPatterns = patterns.filter((p) => p.confidence === 'Detected');
  const likelyPatterns = patterns.filter((p) => p.confidence === 'Likely');
  const unknownPatterns = patterns.filter((p) => p.confidence === 'Unknown');

  lines.push('### Confirmed Patterns (Detected)');
  if (detectedPatterns.length > 0) {
    for (const dp of detectedPatterns) {
      lines.push(`- **${dp.name}**: ${dp.description}`);
    }
  } else {
    lines.push('- None');
  }

  lines.push('');
  lines.push('### Probable Patterns (Likely)');
  if (likelyPatterns.length > 0) {
    for (const lp of likelyPatterns) {
      lines.push(`- **${lp.name}**: ${lp.description}`);
    }
  } else {
    lines.push('- None');
  }

  lines.push('');
  lines.push('### Inconclusive Signals (Unknown)');
  if (unknownPatterns.length > 0) {
    for (const up of unknownPatterns) {
      lines.push(`- **${up.name}**: ${up.description}`);
    }
  } else {
    lines.push('- None');
  }

  lines.push('');

  // 4. What needs attention
  lines.push('## What needs attention');
  if (data.topFindings && data.topFindings.length > 0) {
    lines.push('Key findings requiring attention:');
    for (const f of data.topFindings) {
      const sevLabel = f.severity.toLowerCase();
      lines.push(`- **${sevLabel.charAt(0).toUpperCase() + sevLabel.slice(1)}**: ${f.title}`);
    }
    lines.push('');
  }

  if (brokenCalls.length > 0) {
    lines.push(`Found ${brokenCalls.length} broken or unmatched client call${brokenCalls.length === 1 ? '' : 's'}:`);
    for (const bc of brokenCalls) {
      const callerPath = bc.steps[0]?.path || 'client';
      const reason = bc.unresolvedNotes[0] || 'Unmatched target';
      lines.push(`- \`${bc.title}\` from \`${callerPath}\`: ${reason}`);
    }
  } else {
    lines.push('No broken or unmatched client API calls were identified.');
  }

  lines.push('');
  lines.push(
    `Total findings in static scan: ${findingsSummary.total} (` +
      `${findingsSummary.bySeverity.high} high, ` +
      `${findingsSummary.bySeverity.medium} medium, ` +
      `${findingsSummary.bySeverity.low} low` +
      `${findingsSummary.bySeverity.critical ? `, ${findingsSummary.bySeverity.critical} critical` : ''}).`
  );

  lines.push('');
  lines.push('This tour is an offline static reading of the codebase — read, not run.');

  const narrativeMarkdown = lines.join('\n');

  const hasPythonRoutes = architecture.style?.name === 'Python project (imports and web routes analysed)';

  const whatWasNotChecked = [
    'Code was not executed.',
    'Runtime behaviour and live API responses were not observed.',
    'Database contents and query results were not read.',
    'Dynamic routes and non-literal URLs are labelled Unknown.',
    'Only JavaScript/TypeScript is analysed.',
    ...(isPythonDominant
      ? [
          hasPythonRoutes
            ? 'Python models and runtime behaviour were not analysed.'
            : 'Python web routes, models and runtime behaviour were not analysed.',
        ]
      : []),
  ];

  return {
    isAiGenerated: false,
    headline,
    narrativeMarkdown,
    whatWasNotChecked,
  };
}
