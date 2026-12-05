/**
 * backend/src/analysis/extractors/dockerParser.ts
 *
 * Lightweight parser for Dockerfile instructions.
 * Scans for `FROM` directives and evaluates base image tag pinning.
 */

export interface DockerFromInstruction {
  line: number;
  image: string;
  tag: string | null;
  isLatestOrUntagged: boolean;
  platform?: string;
  alias?: string;
}

/**
 * Parses Dockerfile content and returns all FROM instructions.
 */
export function parseDockerfile(content: string): DockerFromInstruction[] {
  const instructions: DockerFromInstruction[] = [];
  if (!content || typeof content !== 'string') {
    return instructions;
  }

  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const lineNum = i + 1;
    const trimmed = rawLine.trim();

    // Ignore comments and empty lines
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    // Match FROM instruction: FROM [--platform=...] <image>[:<tag>] [AS <alias>]
    const fromMatch = trimmed.match(/^FROM\s+(?:--platform=\S+\s+)?([^\s]+)(?:\s+AS\s+([^\s]+))?/i);
    if (fromMatch) {
      const fullImageSpec = fromMatch[1];
      const alias = fromMatch[2];

      let platform: string | undefined;
      const platMatch = trimmed.match(/--platform=([^\s]+)/i);
      if (platMatch) {
        platform = platMatch[1];
      }

      // Check if tag is specified
      // Handles images with port/host like registry.example.com:5000/image:tag or plain node:20
      const lastColonIdx = fullImageSpec.lastIndexOf(':');
      const lastSlashIdx = fullImageSpec.lastIndexOf('/');

      let image = fullImageSpec;
      let tag: string | null = null;

      if (lastColonIdx > lastSlashIdx) {
        // Colon appears after last slash: indicates a tag
        image = fullImageSpec.slice(0, lastColonIdx);
        tag = fullImageSpec.slice(lastColonIdx + 1);
      }

      // If digest is used (e.g. image@sha256:...), considered pinned
      const hasDigest = fullImageSpec.includes('@sha256:');

      const isLatestOrUntagged = !hasDigest && (!tag || tag.toLowerCase() === 'latest');

      instructions.push({
        line: lineNum,
        image,
        tag,
        isLatestOrUntagged,
        platform,
        alias,
      });
    }
  }

  return instructions;
}
