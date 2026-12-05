import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 1. Read backend checks
const checksIndexPath = path.join(rootDir, 'backend', 'src', 'checks', 'index.ts');
const checksIndexSource = fs.readFileSync(checksIndexPath, 'utf-8');

// Parse checks array: { name: 'circular_dependency', ... }
const coreBlockMatch = checksIndexSource.match(/const CORE_CHECKS[\s\S]*?=\s*\[([\s\S]*?)\];/);
const checkMatches = coreBlockMatch
  ? [...coreBlockMatch[1].matchAll(/name:\s*'([^']+)'/g)]
  : [...checksIndexSource.matchAll(/name:\s*'([^']+)'/g)];
const checkNames = checkMatches.map((m) => m[1]);
if (checkNames.length === 0) {
  throw new Error(`Failed to extract checks from ${checksIndexPath}`);
}

// 2. Read sampleScan.ts
const sampleScanPath = path.join(rootDir, 'frontend', 'src', 'features', 'landing', 'story', 'sampleScan.ts');
const sampleScanSource = fs.readFileSync(sampleScanPath, 'utf-8');

// Extract totals from SAMPLE_SCAN object literal
const filesMatch = sampleScanSource.match(/files:\s*(\d+)/);
const nodesMatch = sampleScanSource.match(/nodes:\s*(\d+)/);
const edgesMatch = sampleScanSource.match(/edges:\s*(\d+)/);
const unresolvedMatch = sampleScanSource.match(/unresolvedEdges:\s*(\d+)/);
const findingsMatch = sampleScanSource.match(/findings:\s*(\d+)/);

if (!filesMatch || !nodesMatch || !edgesMatch || !unresolvedMatch || !findingsMatch) {
  throw new Error(`Failed to parse totals from ${sampleScanPath}`);
}

const facts = {
  checksCount: checkNames.length,
  checkNames,
  levelsCount: 4,
  demoTotals: {
    files: parseInt(filesMatch[1], 10),
    nodes: parseInt(nodesMatch[1], 10),
    edges: parseInt(edgesMatch[1], 10),
    unresolvedEdges: parseInt(unresolvedMatch[1], 10),
    findings: parseInt(findingsMatch[1], 10),
  },
};

// 3. Ensure target directory exists and write JSON only when content changed
const targetDir = path.join(rootDir, 'frontend', 'src', 'features', 'landing', 'closing');
fs.mkdirSync(targetDir, { recursive: true });

const targetFile = path.join(targetDir, 'facts.json');
const newContent = JSON.stringify(facts, null, 2) + '\n';
let existingContent = null;
if (fs.existsSync(targetFile)) {
  existingContent = fs.readFileSync(targetFile, 'utf-8');
}

if (existingContent !== newContent) {
  fs.writeFileSync(targetFile, newContent, 'utf-8');
  console.log(`[landing-facts] Wrote facts to ${targetFile}:`);
  console.log(JSON.stringify(facts, null, 2));
} else {
  console.log(`[landing-facts] facts.json is up-to-date (no changes)`);
}


