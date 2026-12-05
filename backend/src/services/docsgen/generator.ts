/**
 * backend/src/services/docsgen/generator.ts
 *
 * Pure core document generator: converts normalized ProjectDocsData into deterministic plain-language Markdown.
 */

import type { DocKind, DocLang, GeneratedDocResult, DocSection, ProjectDocsData, ExtractedRouteDoc } from './types.js';
import { getDocStrings, formatProvenanceFooter, scrubManifestCommand, FORBIDDEN_WORDS_REGEX } from './templates.js';

export function generateDocMarkdown(data: ProjectDocsData, kind: DocKind, lang: DocLang = 'en'): GeneratedDocResult {
  const S = getDocStrings(lang);
  const footer = formatProvenanceFooter(data.scanNumber, data.scanDate, lang);
  const sections: DocSection[] = [];

  let markdown = '';

  if (kind === 'readme') {
    const title = `# ${data.projectName}\n\n`;

    const langList = data.languages.length > 0 ? data.languages.join(', ') : 'Unknown';
    const overviewContent =
      `## ${S.overviewHeading}\n` +
      `${S.formatOverviewSentence(data.totalFiles, data.modules.length)}\n\n` +
      `${S.formatLanguagesLine(langList)}\n\n`;
    sections.push({ id: 'overview', title: S.overviewHeading, content: overviewContent.trim() });

    let howToRunContent = `## ${S.howToRunHeading}\n`;
    if (data.manifestCommands.length > 0) {
      for (const cmd of data.manifestCommands) {
        const scrubbed = scrubManifestCommand(cmd.command);
        howToRunContent += `- **${cmd.name}**:\n  \`\`\`bash\n  ${scrubbed}\n  \`\`\`\n`;
      }
      howToRunContent += '\n';
    } else {
      howToRunContent += `${S.noCommandsMessage}\n\n`;
    }
    sections.push({ id: 'how-to-run', title: S.howToRunHeading, content: howToRunContent.trim() });

    let archContent = `## ${S.architectureHeading}\n`;
    if (data.modules.length > 0) {
      for (const mod of data.modules) {
        archContent += `- **${mod.name}** (${mod.fileCount} file${mod.fileCount === 1 ? '' : 's'}): ${mod.description}.\n`;
      }
      archContent += '\n';
    } else {
      archContent += `Total scanned files: ${data.totalFiles}.\n\n`;
    }
    sections.push({ id: 'architecture', title: S.architectureHeading, content: archContent.trim() });

    let envContent = `## ${S.envHeading}\n`;
    if (data.envVars.length > 0) {
      envContent += `| Variable Name | Read In (File:Line) | Declared in Template |\n| :--- | :--- | :--- |\n`;
      for (const ev of data.envVars) {
        const locations = ev.readLocations.map((l) => `\`${l.file}:${l.line}\``).join(', ');
        const declared = ev.inTemplate ? 'Yes (`.env.example`)' : 'No';
        envContent += `| \`${ev.name}\` | ${locations} | ${declared} |\n`;
      }
      envContent += '\n';
    } else {
      envContent += `${S.noEnvMessage}\n\n`;
    }
    sections.push({ id: 'environment', title: S.envHeading, content: envContent.trim() });

    let routesContent = `## ${S.routesHeading}\n`;
    if (data.routes.length > 0) {
      routesContent += `| Method | Path | Handler | Matched Frontend Calls |\n| :--- | :--- | :--- | :--- |\n`;
      for (const r of data.routes) {
        routesContent += `| \`${r.method}\` | \`${r.path}\` | \`${r.handlerFile}:${r.handlerLine}\` | ${r.matchedFrontendCalls} |\n`;
      }
      routesContent += '\n';
    } else {
      routesContent += `${S.noRoutesMessage}\n\n`;
    }
    sections.push({ id: 'api-routes', title: S.routesHeading, content: routesContent.trim() });

    let issuesContent = `## ${S.issuesHeading}\n`;
    if (data.findingCountsByRule.length > 0) {
      for (const item of data.findingCountsByRule) {
        const note = item.count === 1 ? S.issuesNoteSingular : S.issuesNotePlural;
        issuesContent += `- \`${item.rule}\`: ${item.count} ${note}\n`;
      }
      issuesContent += '\n';
    } else {
      issuesContent += `${S.noIssuesMessage}\n\n`;
    }
    sections.push({ id: 'known-issues', title: S.issuesHeading, content: issuesContent.trim() });

    markdown =
      title +
      overviewContent +
      howToRunContent +
      archContent +
      envContent +
      routesContent +
      issuesContent +
      `---\n${footer}\n`;
  } else if (kind === 'api') {
    const title = `# ${S.apiTitle}: ${data.projectName}\n\n${S.apiSubtitle}\n\n`;
    let body = `## ${S.apiSummaryHeading}\n`;

    if (data.routes.length === 0) {
      body += `${S.noRoutesMessage}\n\n`;
      sections.push({ id: 'summary', title: S.apiSummaryHeading, content: S.noRoutesMessage });
    } else {
      const routesByFile = new Map<string, ExtractedRouteDoc[]>();
      for (const r of data.routes) {
        const list = routesByFile.get(r.handlerFile) || [];
        list.push(r);
        routesByFile.set(r.handlerFile, list);
      }

      const summaryLine = S.formatRoutesSummary(data.routes.length, routesByFile.size);
      body += `${summaryLine}\n\n`;
      sections.push({
        id: 'summary',
        title: S.apiSummaryHeading,
        content: summaryLine,
      });

      for (const [file, routeList] of routesByFile.entries()) {
        let fileSectionContent = `### \`${file}\`\n`;
        for (const r of routeList) {
          fileSectionContent += `- **\`${r.method} ${r.path}\`**\n`;
          fileSectionContent += `  - **Handler**: \`${r.handlerFile}:${r.handlerLine}\`\n`;
          if (r.matchedFrontendCalls > 0) {
            const callers = r.callingComponents.length > 0 ? r.callingComponents.map((c: string) => `\`${c}\``).join(', ') : 'frontend';
            fileSectionContent += `  - **${S.frontendCallsLabel}**: ${r.matchedFrontendCalls} call${r.matchedFrontendCalls === 1 ? '' : 's'} from ${callers}\n`;
          } else {
            fileSectionContent += `  - **${S.frontendCallsLabel}**: ${S.noFrontendCalls}\n`;
          }
        }
        fileSectionContent += '\n';
        body += fileSectionContent;
        sections.push({ id: `file-${file}`, title: file, content: fileSectionContent.trim() });
      }
    }

    markdown = title + body + `---\n${footer}\n`;
  } else if (kind === 'env') {
    const title = `# ${S.envTitle}: ${data.projectName}\n\n${S.envSubtitle}\n\n`;
    let body = `## ${S.envDetectedHeading}\n`;

    if (data.envVars.length === 0) {
      body += `${S.noEnvMessage}\n\n`;
      sections.push({ id: 'variables', title: S.envDetectedHeading, content: S.noEnvMessage });
    } else {
      const countLine = S.formatEnvCountLine(data.envVars.length);
      body += `${countLine}\n\n`;
      body += `| Variable | Referenced In | Declared in Template |\n| :--- | :--- | :--- |\n`;
      for (const ev of data.envVars) {
        const locations = ev.readLocations.map((l) => `\`${l.file}:${l.line}\``).join(', ');
        const declared = ev.inTemplate ? 'Yes (`.env.example`)' : 'No';
        body += `| \`${ev.name}\` | ${locations} | ${declared} |\n`;
      }
      body += '\n';
      sections.push({ id: 'variables', title: S.envDetectedHeading, content: countLine });
    }

    let templateSection = `## ${S.envTemplateHeading}\n${S.envTemplateIntro}\n\n\`\`\`env\n`;
    templateSection += `${S.envTemplateComment}\n`;
    if (data.envVars.length > 0) {
      for (const ev of data.envVars) {
        templateSection += `${ev.name}=\n`;
      }
    } else {
      templateSection += `# No environment variables required\n`;
    }
    templateSection += `\`\`\`\n\n`;
    body += templateSection;
    sections.push({ id: 'template', title: S.envTemplateHeading, content: templateSection.trim() });

    markdown = title + body + `---\n${footer}\n`;
  }

  if (FORBIDDEN_WORDS_REGEX.test(markdown)) {
    throw new Error('Documentation constraint failed: forbidden certainty word in output.');
  }

  const totalFindings = data.findingCountsByRule.reduce((sum, item) => sum + item.count, 0);

  return {
    kind,
    lang,
    markdown,
    sections,
    stats: {
      fileCount: data.totalFiles,
      routeCount: data.routes.length,
      envVarCount: data.envVars.length,
      findingCount: totalFindings,
    },
  };
}
