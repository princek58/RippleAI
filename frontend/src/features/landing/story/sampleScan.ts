/**
 * Snapshot of a real scan of samples/demo-erp-sample.zip taken on 2026-11-04; regenerate if the sample changes.
 */

export interface SampleFinding {
  id: string;
  rule_id: string;
  title: string;
  summary: string;
  severity: 'high' | 'medium' | 'low';
  confidence: 'confirmed' | 'likely' | 'hypothesis';
  verification: 'not run' | 'passed' | 'failed';
  file: string;
  line_start?: number;
  line_end?: number;
  evidenceLine?: string;
}

export interface SampleFix {
  id: string;
  finding_id: string;
  file: string;
  status: 'proposed' | 'approved' | 'rejected' | 'no automatic fix';
  diff_text?: string;
  diff?: string;
  explanation?: string;
}

export interface SampleFile {
  name: string;
  path: string;
  folder: string;
  kind: 'backend' | 'frontend' | 'database' | 'config' | 'test';
}

export interface SampleNode {
  id: string;
  label: string;
  path: string;
  type: 'project' | 'module' | 'backend' | 'frontend' | 'database' | 'config' | 'test' | 'api';
  level: number;
}

export interface SampleEdge {
  id: string;
  source: string; // node label or path
  target: string; // node label or path
  relation: 'imports' | 'serves' | 'calls' | 'reads' | 'tests';
  status: 'resolved' | 'unresolved';
}

export interface ImpactItem {
  id: string;
  name: string;
  path: string;
  type: 'backend' | 'frontend' | 'test' | 'api';
  evidence: string;
}

export interface ImpactRound {
  round: number;
  count: number;
  items: ImpactItem[];
  evidenceLine: string;
}

export interface SampleChatData {
  question: string;
  totalAffected: number;
  roundsCount: number;
  chain: string[];
  summary: string;
}

export interface SampleScanData {
  totals: {
    files: number;
    nodes: number;
    edges: number;
    unresolvedEdges: number;
    findings: number;
  };
  files: SampleFile[];
  nodes: SampleNode[];
  edges: SampleEdge[];
  impactNoticeService: {
    target: string;
    targetPath: string;
    totalAffected: number;
    rounds: ImpactRound[];
  };
  findings: SampleFinding[];
  fixes: SampleFix[];
  chat: SampleChatData;
}

export const SAMPLE_SCAN: SampleScanData = {
  totals: {
    files: 17,
    nodes: 30,
    edges: 25,
    unresolvedEdges: 3,
    findings: 9,
  },
  files: [
    { name: '.env.example', path: '.env.example', folder: '/', kind: 'config' },
    { name: 'db.js', path: 'backend/config/db.js', folder: 'backend/config', kind: 'database' },
    { name: 'Notice.js', path: 'backend/models/Notice.js', folder: 'backend/models', kind: 'database' },
    { name: 'fees.js', path: 'backend/routes/fees.js', folder: 'backend/routes', kind: 'backend' },
    { name: 'login.js', path: 'backend/routes/login.js', folder: 'backend/routes', kind: 'backend' },
    { name: 'marks.js', path: 'backend/routes/marks.js', folder: 'backend/routes', kind: 'backend' },
    { name: 'notices.js', path: 'backend/routes/notices.js', folder: 'backend/routes', kind: 'backend' },
    { name: 'server.js', path: 'backend/server.js', folder: 'backend', kind: 'backend' },
    { name: 'legacyReport.js', path: 'backend/services/legacyReport.js', folder: 'backend/services', kind: 'backend' },
    { name: 'marksService.js', path: 'backend/services/marksService.js', folder: 'backend/services', kind: 'backend' },
    { name: 'noticeService.js', path: 'backend/services/noticeService.js', folder: 'backend/services', kind: 'backend' },
    { name: 'notices.test.js', path: 'backend/tests/notices.test.js', folder: 'backend/tests', kind: 'test' },
    { name: 'format.js', path: 'backend/utils/format.js', folder: 'backend/utils', kind: 'backend' },
    { name: 'helpers.js', path: 'backend/utils/helpers.js', folder: 'backend/utils', kind: 'backend' },
    { name: 'MarksTable.tsx', path: 'frontend/src/components/MarksTable.tsx', folder: 'frontend/src/components', kind: 'frontend' },
    { name: 'Dynamic.tsx', path: 'frontend/src/pages/Dynamic.tsx', folder: 'frontend/src/pages', kind: 'frontend' },
    { name: 'NoticePage.tsx', path: 'frontend/src/pages/NoticePage.tsx', folder: 'frontend/src/pages', kind: 'frontend' },
  ],
  nodes: [
    { id: 'proj-1', label: 'demo-erp-sample', path: '/', type: 'project', level: 1 },
    { id: 'mod-fees', label: 'fees', path: 'module:fees', type: 'module', level: 1 },
    { id: 'mod-login', label: 'login', path: 'module:login', type: 'module', level: 1 },
    { id: 'mod-marks', label: 'marks', path: 'module:marks', type: 'module', level: 1 },
    { id: 'mod-notices', label: 'notices', path: 'module:notices', type: 'module', level: 1 },
    { id: 'mod-shared', label: 'shared', path: 'module:shared', type: 'module', level: 1 },
    { id: 'f-env', label: '.env.example', path: '.env.example', type: 'config', level: 3 },
    { id: 'f-db', label: 'db.js', path: 'backend/config/db.js', type: 'database', level: 3 },
    { id: 'f-notice-model', label: 'Notice.js', path: 'backend/models/Notice.js', type: 'database', level: 3 },
    { id: 'f-fees-route', label: 'fees.js', path: 'backend/routes/fees.js', type: 'backend', level: 3 },
    { id: 'f-login-route', label: 'login.js', path: 'backend/routes/login.js', type: 'backend', level: 3 },
    { id: 'f-marks-route', label: 'marks.js', path: 'backend/routes/marks.js', type: 'backend', level: 3 },
    { id: 'f-notices-route', label: 'notices.js', path: 'backend/routes/notices.js', type: 'backend', level: 3 },
    { id: 'f-server', label: 'server.js', path: 'backend/server.js', type: 'backend', level: 3 },
    { id: 'f-legacy', label: 'legacyReport.js', path: 'backend/services/legacyReport.js', type: 'backend', level: 3 },
    { id: 'f-marks-svc', label: 'marksService.js', path: 'backend/services/marksService.js', type: 'backend', level: 3 },
    { id: 'f-notice-svc', label: 'noticeService.js', path: 'backend/services/noticeService.js', type: 'backend', level: 3 },
    { id: 'f-notices-test', label: 'notices.test.js', path: 'backend/tests/notices.test.js', type: 'test', level: 3 },
    { id: 'f-format', label: 'format.js', path: 'backend/utils/format.js', type: 'backend', level: 3 },
    { id: 'f-helpers', label: 'helpers.js', path: 'backend/utils/helpers.js', type: 'backend', level: 3 },
    { id: 'f-marks-table', label: 'MarksTable.tsx', path: 'frontend/src/components/MarksTable.tsx', type: 'frontend', level: 3 },
    { id: 'f-dynamic', label: 'Dynamic.tsx', path: 'frontend/src/pages/Dynamic.tsx', type: 'frontend', level: 3 },
    { id: 'f-notice-page', label: 'NoticePage.tsx', path: 'frontend/src/pages/NoticePage.tsx', type: 'frontend', level: 3 },
    { id: 'api-root', label: 'GET /', path: '/', type: 'api', level: 3 },
    { id: 'api-login', label: 'POST /api/login', path: '/api/login', type: 'api', level: 3 },
    { id: 'api-marks', label: 'GET /api/marks', path: '/api/marks', type: 'api', level: 3 },
    { id: 'api-notices-get', label: 'GET /api/notices', path: '/api/notices', type: 'api', level: 3 },
    { id: 'api-notices-post', label: 'POST /api/notices', path: '/api/notices', type: 'api', level: 3 },
    { id: 'cfg-db-url', label: 'env:DB_URL', path: 'DB_URL', type: 'config', level: 3 },
    { id: 'cfg-jwt-secret', label: 'env:JWT_SECRET', path: 'JWT_SECRET', type: 'config', level: 3 },
  ],
  edges: [
    { id: 'e-1', source: 'fees.js', target: 'GET /', relation: 'serves', status: 'resolved' },
    { id: 'e-2', source: 'login.js', target: 'POST /api/login', relation: 'serves', status: 'resolved' },
    { id: 'e-3', source: 'marks.js', target: 'GET /api/marks', relation: 'serves', status: 'resolved' },
    { id: 'e-4', source: 'notices.js', target: 'GET /api/notices', relation: 'serves', status: 'resolved' },
    { id: 'e-5', source: 'notices.js', target: 'POST /api/notices', relation: 'serves', status: 'resolved' },
    { id: 'e-6', source: 'MarksTable.tsx', target: 'GET /api/marks', relation: 'serves', status: 'resolved' },
    { id: 'e-7', source: '.env.example', target: 'env:DB_URL', relation: 'reads', status: 'resolved' },
    { id: 'e-8', source: 'db.js', target: 'env:DB_URL', relation: 'reads', status: 'resolved' },
    { id: 'e-9', source: 'db.js', target: 'env:JWT_SECRET', relation: 'reads', status: 'resolved' },
    { id: 'e-10', source: 'Notice.js', target: 'db.js', relation: 'imports', status: 'resolved' },
    { id: 'e-11', source: 'fees.js', target: 'fees.js', relation: 'imports', status: 'unresolved' },
    { id: 'e-12', source: 'marks.js', target: 'marksService.js', relation: 'imports', status: 'resolved' },
    { id: 'e-13', source: 'notices.js', target: 'noticeService.js', relation: 'imports', status: 'resolved' },
    { id: 'e-14', source: 'server.js', target: 'notices.js', relation: 'imports', status: 'resolved' },
    { id: 'e-15', source: 'server.js', target: 'marks.js', relation: 'imports', status: 'resolved' },
    { id: 'e-16', source: 'server.js', target: 'login.js', relation: 'imports', status: 'resolved' },
    { id: 'e-17', source: 'noticeService.js', target: 'Notice.js', relation: 'imports', status: 'resolved' },
    { id: 'e-18', source: 'noticeService.js', target: 'helpers.js', relation: 'imports', status: 'resolved' },
    { id: 'e-19', source: 'notices.test.js', target: 'noticeService.js', relation: 'tests', status: 'resolved' },
    { id: 'e-20', source: 'format.js', target: 'helpers.js', relation: 'imports', status: 'resolved' },
    { id: 'e-21', source: 'helpers.js', target: 'format.js', relation: 'imports', status: 'resolved' },
    { id: 'e-22', source: 'Dynamic.tsx', target: 'Dynamic.tsx', relation: 'imports', status: 'unresolved' },
    { id: 'e-23', source: 'MarksTable.tsx', target: 'GET /api/marks', relation: 'calls', status: 'resolved' },
    { id: 'e-24', source: 'Dynamic.tsx', target: 'Dynamic.tsx', relation: 'calls', status: 'unresolved' },
    { id: 'e-25', source: 'NoticePage.tsx', target: 'GET /api/notices', relation: 'calls', status: 'resolved' },
  ],
  impactNoticeService: {
    target: 'noticeService.js',
    targetPath: 'backend/services/noticeService.js',
    totalAffected: 6,
    rounds: [
      {
        round: 1,
        count: 2,
        evidenceLine: 'notices.js imports noticeService.js',
        items: [
          {
            id: 'imp-1-1',
            name: 'notices.js',
            path: 'backend/routes/notices.js',
            type: 'backend',
            evidence: 'backend/routes/notices.js imports backend/services/noticeService.js',
          },
          {
            id: 'imp-1-2',
            name: 'notices.test.js',
            path: 'backend/tests/notices.test.js',
            type: 'test',
            evidence: 'backend/tests/notices.test.js tests backend/services/noticeService.js',
          },
        ],
      },
      {
        round: 2,
        count: 3,
        evidenceLine: 'server.js imports notices.js',
        items: [
          {
            id: 'imp-2-1',
            name: 'server.js',
            path: 'backend/server.js',
            type: 'backend',
            evidence: 'backend/server.js imports backend/routes/notices.js',
          },
          {
            id: 'imp-2-2',
            name: 'GET /api/notices',
            path: '/api/notices',
            type: 'api',
            evidence: 'backend/routes/notices.js serves GET /api/notices',
          },
          {
            id: 'imp-2-3',
            name: 'POST /api/notices',
            path: '/api/notices',
            type: 'api',
            evidence: 'backend/routes/notices.js serves POST /api/notices',
          },
        ],
      },
      {
        round: 3,
        count: 1,
        evidenceLine: 'NoticePage.tsx calls GET /api/notices',
        items: [
          {
            id: 'imp-3-1',
            name: 'NoticePage.tsx',
            path: 'frontend/src/pages/NoticePage.tsx',
            type: 'frontend',
            evidence: 'frontend/src/pages/NoticePage.tsx calls /api/notices',
          },
        ],
      },
    ],
  },
  findings: [
    {
      id: 'aca480e4-5bb3-4a8d-a42c-6977dd350cde',
      rule_id: 'broken_import',
      title: 'Broken import "../services/feeService" in fees.js',
      summary: 'The relative import "../services/feeService" at line 2 could not be resolved to any file in the project.',
      severity: 'high',
      confidence: 'confirmed',
      verification: 'not run',
      file: 'backend/routes/fees.js',
      line_start: 2,
      line_end: 2,
      evidenceLine: 'const feeService = require("../services/feeService");',
    },
    {
      id: '9b3d0e09-50f0-4ed8-b420-843b90c80a02',
      rule_id: 'api_unmatched_call',
      title: 'Unmatched API call "GET /api/notice/list" in NoticePage.tsx',
      summary: 'Frontend calls "GET /api/notice/list" at line 13, but no matching Express backend route was found.',
      severity: 'medium',
      confidence: 'likely',
      verification: 'not run',
      file: 'frontend/src/pages/NoticePage.tsx',
      line_start: 13,
      line_end: 13,
      evidenceLine: 'fetch("/api/notice/list")',
    },
    {
      id: 'dd486a45-f2c5-4c93-b9df-50f3e886c371',
      rule_id: 'env_undeclared',
      title: 'Undeclared environment variable "JWT_SECRET"',
      summary: 'Environment variable "JWT_SECRET" is accessed in code but is not declared in .env.example.',
      severity: 'medium',
      confidence: 'likely',
      verification: 'not run',
      file: 'backend/config/db.js',
      line_start: 2,
      line_end: 2,
      evidenceLine: 'process.env.JWT_SECRET',
    },
    {
      id: '9fbb0958-d1b1-45ff-9985-0ac16aae09ec',
      rule_id: 'circular_dependency',
      title: 'Circular dependency between format.js and helpers.js',
      summary: 'A circular import cycle was detected among: format.js, helpers.js. Circular imports can cause undefined exports and order-of-execution bugs.',
      severity: 'low',
      confidence: 'confirmed',
      verification: 'not run',
      file: 'backend/utils/format.js',
      line_start: 1,
      line_end: 1,
      evidenceLine: 'format.js <-> helpers.js',
    },
    {
      id: '18d3b765-c69c-46ed-9699-12a419806df1',
      rule_id: 'isolated_file',
      title: 'Isolated file "Dynamic.tsx" is never imported or tested',
      summary: 'The file "frontend/src/pages/Dynamic.tsx" has no incoming imports, calls, or test references in the project graph.',
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not run',
      file: 'frontend/src/pages/Dynamic.tsx',
      line_start: 1,
      line_end: 1,
      evidenceLine: 'frontend/src/pages/Dynamic.tsx (0 incoming edges)',
    },
    {
      id: '7458a13d-7f9d-470c-a0f0-5791ad195017',
      rule_id: 'isolated_file',
      title: 'Isolated file "legacyReport.js" is never imported or tested',
      summary: 'The file "backend/services/legacyReport.js" has no incoming imports, calls, or test references in the project graph.',
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not run',
      file: 'backend/services/legacyReport.js',
      line_start: 1,
      line_end: 1,
      evidenceLine: 'backend/services/legacyReport.js (0 incoming edges)',
    },
    {
      id: 'b18f99b3-7d72-42f3-a9ce-08f52a8dca2a',
      rule_id: 'isolated_file',
      title: 'Isolated file "MarksTable.tsx" is never imported or tested',
      summary: 'The file "frontend/src/components/MarksTable.tsx" has no incoming imports, calls, or test references in the project graph.',
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not run',
      file: 'frontend/src/components/MarksTable.tsx',
      line_start: 1,
      line_end: 1,
      evidenceLine: 'frontend/src/components/MarksTable.tsx (0 incoming edges)',
    },
    {
      id: 'c900c3d5-0380-43f8-903d-2bef020493fc',
      rule_id: 'isolated_file',
      title: 'Isolated file "NoticePage.tsx" is never imported or tested',
      summary: 'The file "frontend/src/pages/NoticePage.tsx" has no incoming imports, calls, or test references in the project graph.',
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not run',
      file: 'frontend/src/pages/NoticePage.tsx',
      line_start: 1,
      line_end: 1,
      evidenceLine: 'frontend/src/pages/NoticePage.tsx (0 incoming edges)',
    },
    {
      id: 'f7868f72-3778-42bd-b6ae-62a4a6f1714b',
      rule_id: 'isolated_file',
      title: 'Isolated file "fees.js" is never imported or tested',
      summary: 'The file "backend/routes/fees.js" has no incoming imports, calls, or test references in the project graph.',
      severity: 'low',
      confidence: 'hypothesis',
      verification: 'not run',
      file: 'backend/routes/fees.js',
      line_start: 1,
      line_end: 1,
      evidenceLine: 'backend/routes/fees.js (0 incoming edges)',
    },
  ],
  fixes: [
    {
      id: 'fix-env-1',
      finding_id: 'dd486a45-f2c5-4c93-b9df-50f3e886c371',
      file: '.env.example',
      status: 'proposed',
      diff_text: '--- a/.env.example\n+++ b/.env.example\n@@ -1,1 +1,2 @@\n DB_URL=\n+JWT_SECRET=',
      diff: '--- a/.env.example\n+++ b/.env.example\n@@ -1,1 +1,2 @@\n DB_URL=\n+JWT_SECRET=',
    },
    {
      id: 'fix-api-1',
      finding_id: '9b3d0e09-50f0-4ed8-b420-843b90c80a02',
      file: 'frontend/src/pages/NoticePage.tsx',
      status: 'proposed',
      diff_text: '--- a/frontend/src/pages/NoticePage.tsx\n+++ b/frontend/src/pages/NoticePage.tsx\n@@ -12,3 +12,3 @@\n-    fetch(\'/api/notice/list\')\n+    fetch(\'/api/notices\')',
      diff: '--- a/frontend/src/pages/NoticePage.tsx\n+++ b/frontend/src/pages/NoticePage.tsx\n@@ -12,3 +12,3 @@\n-    fetch(\'/api/notice/list\')\n+    fetch(\'/api/notices\')',
    },
    {
      id: 'fix-broken-1',
      finding_id: 'aca480e4-5bb3-4a8d-a42c-6977dd350cde',
      file: 'backend/routes/fees.js',
      status: 'no automatic fix',
      explanation: 'No project file matching "feeService" exists. [NO_AUTOMATIC_FIX]',
    },
    {
      id: 'fix-circ-1',
      finding_id: '9fbb0958-d1b1-45ff-9985-0ac16aae09ec',
      file: 'backend/utils/format.js',
      status: 'no automatic fix',
      explanation: 'Circular dependencies require architectural restructuring to extract shared modules or interfaces. [NO_AUTOMATIC_FIX]',
    },
  ],
  chat: {
    question: 'Which files are affected if I change noticeService.js?',
    totalAffected: 6,
    roundsCount: 3,
    chain: [
      'frontend/src/pages/NoticePage.tsx',
      'GET /api/notices',
      'backend/server.js',
      'backend/routes/notices.js',
      'backend/services/noticeService.js',
    ],
    summary: '6 files affected across 3 rounds in the dependency graph.',
  },
};
