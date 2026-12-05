import type { ProjectTourResponse } from '../../../../shared/types.js';

export interface TourExportNarrative {
  narrativeMarkdown: string;
  provider?: string | null;
  isAiGenerated: boolean;
}

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Sanitizes project name for export file name.
 * ASCII only, alphanumeric and dashes, max 80 chars including "-tour.md".
 */
export function sanitizeTourFileName(projectName?: string): string {
  if (!projectName || typeof projectName !== 'string') {
    return 'project-tour.md';
  }

  // Replace any non-ascii or non-alphanumeric chars with hyphen
  const clean = projectName
    .replace(/[^\x00-\x7F]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  const base = clean || 'project';
  const suffix = '-tour.md';
  const maxBaseLen = 80 - suffix.length;
  const truncatedBase = base.slice(0, Math.max(1, maxBaseLen));

  return `${truncatedBase}${suffix}`;
}

/**
 * Builds a deterministic, evidence-grounded Markdown export document from Tour data.
 */
export function buildTourMarkdown(
  tour: ProjectTourResponse,
  narrative?: TourExportNarrative | null
): string {
  const lines: string[] = [];

  const headlineMatch = tour.walkthrough?.headline?.match(/^([a-zA-Z0-9_\-]+)\s+Tour/i);
  const projectName = headlineMatch ? headlineMatch[1] : (tour.projectId ? 'project' : 'Project');
  const safeTitle = tour.inventory?.languages?.length
    ? `${projectName} Tour`
    : 'Project Tour';

  // Header and scan note
  lines.push(`# ${safeTitle}`);
  lines.push('');
  lines.push('This tour is an offline static reading of the codebase — read, not run.');
  lines.push('');
  lines.push(`- **Scan date**: ${tour.generatedAt}`);
  lines.push(`- **Analysis mode**: read_not_run`);
  lines.push('');

  // 2. What it is made of
  lines.push('## What it is made of');
  lines.push('');
  if (tour.inventory?.languages?.length) {
    lines.push('### Languages');
    for (const l of tour.inventory.languages) {
      lines.push(`- **${l.name}**: ${l.fileCount} ${l.fileCount === 1 ? 'file' : 'files'} (${l.percentage}%)`);
    }
    lines.push('');
  }

  if (tour.inventory?.frameworks?.length || tour.inventory?.libraries?.length) {
    lines.push('### Frameworks and Libraries');
    for (const f of tour.inventory.frameworks || []) {
      lines.push(`- **${f.name}** (${f.confidence})`);
    }
    for (const lib of tour.inventory.libraries || []) {
      const v = lib.version ? ` v${lib.version}` : '';
      const cat = lib.category ? ` (${lib.category})` : '';
      lines.push(`- **${lib.name}**${v}${cat}`);
    }
    lines.push('');
  }

  if (tour.inventory?.entrypoints?.length) {
    lines.push('### Primary Entrypoints');
    for (const ep of tour.inventory.entrypoints) {
      lines.push(`- \`${ep.path}\` (${ep.role || 'entrypoint'})`);
    }
    lines.push('');
  }

  if (tour.inventory?.configFiles?.length) {
    lines.push('### Configuration Templates');
    for (const cfg of tour.inventory.configFiles) {
      lines.push(`- \`${cfg}\``);
    }
    lines.push('');
  }

  if (tour.inventory?.note) {
    lines.push(`> [!NOTE]\n> ${tour.inventory.note}`);
    lines.push('');
  }

  // 3. Environment variables
  const envVars = tour.envVariables || tour.inventory?.envVariables || [];
  if (envVars.length) {
    lines.push('## Environment variables');
    lines.push('');
    lines.push('| Variable Name | Declared in template | Read by |');
    lines.push('| :--- | :--- | :--- |');
    for (const ev of envVars) {
      const declared = ev.declaredInTemplate ? 'yes' : 'no (undeclared)';
      const readers = (ev.readBy || []).map((r) => `\`${r}\``).join(', ') || 'none';
      lines.push(`| \`${ev.name}\` | ${declared} | ${readers} |`);
    }
    lines.push('');
  }

  // 4. Modules and connections (as a table)
  lines.push('## Modules and connections');
  lines.push('');
  if (tour.architecture?.modules?.length) {
    lines.push('### Modules');
    for (const m of tour.architecture.modules) {
      lines.push(`- **${m.label}**: ${m.fileCount} ${m.fileCount === 1 ? 'file' : 'files'} · ${m.role || 'Module'}`);
    }
    lines.push('');
  }

  if (tour.architecture?.connections?.length) {
    lines.push('### Cross-Module Connections');
    lines.push('');
    lines.push('| From Module | To Module | Relation | Connections Count |');
    lines.push('| :--- | :--- | :--- | :--- |');
    for (const c of tour.architecture.connections) {
      lines.push(`| ${c.from} | ${c.to} | ${c.relation} | ${c.count} |`);
    }
    lines.push('');
  }

  // 5. Request journeys
  if (tour.requestJourneys?.length) {
    lines.push('## How a request travels');
    lines.push('');
    for (const j of tour.requestJourneys) {
      lines.push(`### ${j.method} ${j.endpoint} (${j.steps.length} steps)`);
      lines.push('');
      for (const step of j.steps) {
        const rel = step.relationToNext ? ` · ${step.relationToNext}` : '';
        const isBranch = step.type === 'server_mount' ? ' [Branch]' : '';
        lines.push(`${step.stepIndex}. **[${step.type}]**\`${step.label}\`${isBranch}${rel}`);
      }
      lines.push('');
    }
  }

  // 6. Calls that did not match
  if (tour.brokenCalls?.length) {
    lines.push('## Calls that did not match');
    lines.push('');
    for (const b of tour.brokenCalls) {
      const step1 = b.steps?.[0];
      const caller = step1?.path ? ` called from \`${step1.path}\`` : '';
      const line = step1?.line ? ` (line ${step1.line})` : '';
      const note = b.unresolvedNotes?.length ? `: ${b.unresolvedNotes.join('; ')}` : '';
      lines.push(`- **${b.title}**${caller}${line}${note}`);
    }
    lines.push('');
  }

  // 7. Routes not shown
  if (tour.skippedRoutes?.length) {
    lines.push('## Routes not shown');
    lines.push('');
    for (const sr of tour.skippedRoutes) {
      lines.push(`- \`${sr.method} ${sr.path}\` (\`${sr.handlerFile}\`): ${sr.reason}`);
    }
    lines.push('');
  }

  // 8. Patterns with evidence
  if (tour.patterns?.length) {
    lines.push('## Patterns');
    lines.push('');
    for (const p of tour.patterns) {
      lines.push(`### ${p.name} (${p.confidence})`);
      lines.push(p.description);
      if (p.evidence?.length) {
        lines.push('');
        lines.push('Evidence:');
        for (const ev of p.evidence) {
          lines.push(`- ${ev}`);
        }
      }
      lines.push('');
    }
  }

  // 9. Findings needing attention
  lines.push('## Findings needing attention');
  lines.push('');
  if (tour.findingsSummary) {
    const { high, medium, low, critical } = tour.findingsSummary.bySeverity;
    lines.push(
      `Total findings in static scan: ${tour.findingsSummary.total} (${critical ? critical + ' critical, ' : ''}${high} high, ${medium} medium, ${low} low).`
    );
    lines.push('');
  }

  if (tour.topFindings?.length) {
    lines.push('### Top Findings');
    for (const tf of tour.topFindings) {
      lines.push(`- **[${tf.severity.toUpperCase()}]** ${tf.title} (\`${tf.path}\`)`);
    }
    lines.push('');
  }

  // 10. Walkthrough Narrative
  lines.push('## Walkthrough Narrative');
  lines.push('');
  if (narrative?.narrativeMarkdown) {
    if (narrative.isAiGenerated) {
      lines.push(`> [!NOTE]\n> Written with ${narrative.provider || 'AI'} from static scan data.`);
    } else {
      lines.push('> [!NOTE]\n> Deterministic offline reading.');
    }
    lines.push('');
    lines.push(narrative.narrativeMarkdown);
    lines.push('');
  } else if (tour.walkthrough?.narrativeMarkdown) {
    lines.push('> [!NOTE]\n> Deterministic offline reading.');
    lines.push('');
    lines.push(tour.walkthrough.narrativeMarkdown);
    lines.push('');
  }

  // 11. What was not checked
  if (tour.walkthrough?.whatWasNotChecked?.length) {
    lines.push('## What was not checked');
    lines.push('');
    for (const item of tour.walkthrough.whatWasNotChecked) {
      lines.push(`- ${item}`);
    }
    lines.push('');
  }

  // Combine and strip any UUIDs or secrets defensively
  let doc = lines.join('\n');
  doc = doc.replace(UUID_REGEX, projectName);

  return doc;
}

