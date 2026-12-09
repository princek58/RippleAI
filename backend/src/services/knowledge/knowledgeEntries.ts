export type KnowledgeCategory = 'feature' | 'rule' | 'flag' | 'non_goal';

export interface ProductKnowledgeEntry {
  id: string;
  category: KnowledgeCategory;
  name: string;
  nameHi: string;
  whatItDoes: string;
  whatItDoesHi: string;
  whereInUi: string;
  whereInUiHi: string;
  limits: string;
  limitsHi: string;
  doesNotDo: string;
  doesNotDoHi: string;
  coversRules?: string[];
  coversFlags?: string[];
  keywords: string[];
}

export const SUPPORTED_LANGUAGES = ['JavaScript', 'TypeScript', 'Python'] as const;

export const PRODUCT_KNOWLEDGE_ENTRIES: ProductKnowledgeEntry[] = [
  // --- Features ---
  {
    id: 'project_import',
    category: 'feature',
    name: 'Project Import (ZIP & Public GitHub)',
    nameHi: 'Project Import (ZIP aur Public GitHub)',
    whatItDoes:
      'Creates a project from an uploaded ZIP archive (up to 50 MB / 5,000 files) or a public https://github.com/owner/repo URL, strips .env secret values during storage, and prepares static analysis.',
    whatItDoesHi:
      'ZIP archive (50 MB / 5,000 files tak) ya public https://github.com/owner/repo URL se project import karta hai, store karte waqt .env ke secret values hata deta hai, aur static scan ke liye ready karta hai.',
    whereInUi: 'Projects page (/app/projects): Upload ZIP tab or Import GitHub tab.',
    whereInUiHi: 'Projects page (/app/projects): Upload ZIP ya Import GitHub tab mein.',
    limits: 'ZIP cap: 50 MB zip, 200 MB extracted, 5,000 files, symlinks skipped, 100:1 compression ratio limit.',
    limitsHi: 'ZIP limit: 50 MB archive, 200 MB uncompressed, 5,000 files, symlinks skip hote hain.',
    doesNotDo: 'Does not support private GitHub repositories, SSH git URLs, OAuth tokens, or npm/pip installs.',
    doesNotDoHi: 'Private GitHub repos, SSH URLs, OAuth login, ya dependency install nahi karta.',
    coversFlags: ['STORAGE_DRIVER'],
    keywords: [
      'upload zip',
      'import github',
      'github import',
      'add project',
      'how do i upload',
      'zip limit',
      'project kaise add',
      'github se import',
      'zip upload kaise',
      'public repo import',
    ],
  },
  {
    id: 'overview_dashboard',
    category: 'feature',
    name: 'Project Overview & Risk Dashboard',
    nameHi: 'Project Overview aur Risk Dashboard',
    whatItDoes:
      'Summarizes open findings by severity and confidence (Confirmed, Likely, Hypothesis), highlights the most affected module, embeds the Level 1 graph, and displays generated Project Documentation.',
    whatItDoesHi:
      'Project ke findings ko severity aur confidence (Confirmed, Likely, Hypothesis) ke hisaab se dikhata hai, sabse zyada affected module batata hai, aur Project Documentation preview deta hai.',
    whereInUi: 'Overview tab (/app/overview) and Summary endpoint GET /api/projects/:id/summary.',
    whereInUiHi: 'Top navigation bar mein Overview tab (/app/overview).',
    limits: 'Metrics reflect the latest completed static scan only; runtime coverage is not measured.',
    limitsHi: 'Numbers sirf aakhri static scan par based hain; live runtime metrics nahi dikhata.',
    doesNotDo: 'Does not execute tests or measure production uptime.',
    doesNotDoHi: 'Live production monitoring ya test execution nahi karta.',
    keywords: [
      'overview',
      'dashboard',
      'severity and confidence',
      'confidence level',
      'risk dashboard',
      'overview mein kya',
      'project summary',
      'severity aur confidence',
    ],
  },
  {
    id: 'dependency_graph',
    category: 'feature',
    name: 'Multi-Level Dependency Graph (L1-L4)',
    nameHi: 'Multi-Level Dependency Graph (L1-L4)',
    whatItDoes:
      'Maps project subsystems at Level 1, directory modules and files/APIs/configs at Level 2, single-file neighborhoods at Level 3, and finding evidence subgraphs at Level 4 with search and filters.',
    whatItDoesHi:
      'Level 1 par main modules, Level 2 par module ke andar files/APIs/configs, Level 3 par file neighbors, aur Level 4 par finding evidence graph dikhata hai.',
    whereInUi: 'Graph tab (/app/graph) or clicking "View in Graph" inside an Investigation.',
    whereInUiHi: 'Top bar mein Graph tab (/app/graph) ya finding detail mein "View in Graph".',
    limits: 'Static imports, calls, and declared routes only; dynamic runtime reflection is marked unresolved.',
    limitsHi: 'Sirf static imports/calls aur declared routes dikhta hai; dynamic runtime calls unresolved rehte hain.',
    doesNotDo: 'Does not trace runtime monkey-patching or external microservice network calls at runtime.',
    doesNotDoHi: 'Runtime execution flow ya live network calls trace nahi karta.',
    keywords: [
      'dependency graph',
      'graph levels',
      'level 1',
      'level 2',
      'level 3',
      'l1',
      'l2',
      'l3',
      'l4',
      'view in graph',
      'architecture map',
      'graph kaise samjhein',
    ],
  },
  {
    id: 'impact_analysis',
    category: 'feature',
    name: 'Blast-Radius Impact Analysis (File & Module)',
    nameHi: 'Blast-Radius Impact Analysis (File aur Module)',
    whatItDoes:
      'Computes transitive upstream callers and downstream dependencies for either a single file/node or an entire module so you can see what may break before editing.',
    whatItDoesHi:
      'Kisi ek file ya poore module ko badalne se kaunse upstream callers aur downstream files affect ho sakti hain, uska blast radius nikalta hai.',
    whereInUi: 'Graph page (/app/graph): select any node or module and click "Show impact".',
    whereInUiHi: 'Graph page (/app/graph) par kisi node ya module ko select karke "Show impact" dabayein.',
    limits: 'Traversal depth is bounded to avoid graph explosion; purely static edges.',
    limitsHi: 'Depth limited hai aur sirf static dependency edges use karta hai.',
    doesNotDo: 'Does not run tests to prove runtime breakage.',
    doesNotDoHi: 'Code run karke breakage confirm nahi karta.',
    keywords: [
      'impact',
      'blast radius',
      'ripple impact',
      'module impact',
      'file impact',
      'show impact',
      'what breaks if i change',
      'impact analysis kaise',
      'ripple view',
    ],
  },
  {
    id: 'scan_history',
    category: 'feature',
    name: 'Scan History & Diff Buckets',
    nameHi: 'Scan History aur Scan Comparison',
    whatItDoes:
      'Stores scan runs and compares consecutive scans using deterministic finding fingerprints into New, Fixed, and Unchanged buckets.',
    whatItDoesHi:
      'Har rescan ko save karta hai aur pichle scan se compare karke findings ko New, Fixed, aur Unchanged buckets mein batata hai.',
    whereInUi: 'Investigations page (/app/investigations): Scan History strip and Compare modal.',
    whereInUiHi: 'Investigations page (/app/investigations) ke upar Scan History strip mein.',
    limits: 'Compares static finding fingerprints within the same project.',
    limitsHi: 'Sirf usi project ke scans ke beech static fingerprints compare karta hai.',
    doesNotDo: 'Does not fetch git blame or external CI commit diffs.',
    doesNotDoHi: 'Git history ya external PR diff fetch nahi karta.',
    keywords: [
      'scan history',
      'rescan',
      'fixed findings',
      'new findings',
      'compare scans',
      'scan diff',
      'pichla scan',
      'history kahan',
    ],
  },
  {
    id: 'investigations',
    category: 'feature',
    name: 'Investigations & Evidence Cards',
    nameHi: 'Investigations aur Evidence Cards',
    whatItDoes:
      'Lists static analysis findings filterable by rule, severity, and confidence, showing exact file:line evidence, plain-language explanation, mini graph, and remediation steps.',
    whatItDoesHi:
      'Saare findings ko rule, severity, aur confidence ke hisaab se filter karke dikhata hai, saath mein file:line evidence aur fix guidance deta hai.',
    whereInUi: 'Investigations tab (/app/investigations).',
    whereInUiHi: 'Top bar mein Investigations tab (/app/investigations).',
    limits: 'Findings capped at 100 items per rule per scan to keep responses fast.',
    limitsHi: 'Performance ke liye ek rule par maximum 100 findings per scan store hoti hain.',
    doesNotDo: 'Does not edit files on disk or apply patches.',
    doesNotDoHi: 'Files ko khud edit nahi karta.',
    keywords: [
      'investigations',
      'findings list',
      'how to fix',
      'filter findings',
      'evidence card',
      'findings kahan dekhein',
      'findings kaise filter karein',
    ],
  },
  {
    id: 'errors_to_code',
    category: 'feature',
    name: 'Error Stack Trace to Code Correlator',
    nameHi: 'Error Trace se Code Mapping',
    whatItDoes:
      'Parses pasted JavaScript, TypeScript, or Python stack traces, groups related frames, maps file:line frames onto scanned project nodes, and ranks likely related findings.',
    whatItDoesHi:
      'Paste kiye gaye JS/TS ya Python error stack trace ko parse karta hai, project files aur line numbers se match karta hai, aur probable findings dikhata hai.',
    whereInUi: 'Investigations page (/app/investigations) -> Error Trace panel (/api/projects/:id/errors/analyze).',
    whereInUiHi: 'Investigations page (/app/investigations) mein Error / Stack Trace analyzer ke andar.',
    limits: 'Works on pasted text traces against already scanned project paths; does not intercept live logs.',
    limitsHi: 'Sirf paste kiye gaye trace text ko scanned files se match karta hai; live logs stream nahi karta.',
    doesNotDo: 'Does not execute reproductions or inspect live runtime memory.',
    doesNotDoHi: 'Code chala kar error reproduce nahi karta.',
    keywords: [
      'error trace',
      'stack trace',
      'paste error',
      'errors to code',
      'map error',
      'errors panel',
      'traceback',
      'stack trace kaise',
      'error kahan paste',
    ],
  },
  {
    id: 'fixes_preview',
    category: 'feature',
    name: 'Fix Previews & Diff Review',
    nameHi: 'Fix Previews aur Diff Review',
    whatItDoes:
      'Generates deterministic diff patch previews for reviewable findings and stores them as read-only preview records (proposed / approved statuses) without changing project source automatically.',
    whatItDoesHi:
      'Kuch rules ke liye diff patch preview banata hai taaki aap review kar sakein; bina user action ke code auto-edit nahi hota.',
    whereInUi: 'Fixes tab (/app/fixes).',
    whereInUiHi: 'Top bar mein Fixes tab (/app/fixes).',
    limits: 'Provides preview diffs for eligible findings; manual review is always required.',
    limitsHi: 'Har finding ke liye auto patch nahi banta; manual review zaroori hai.',
    doesNotDo: 'Does not automatically commit, push, or overwrite your original repository.',
    doesNotDoHi: 'GitHub repo mein automatically push ya code overwrite nahi karta.',
    keywords: [
      'fixes page',
      'fix preview',
      'fix proposed',
      'patch preview',
      'approve fix',
      'diff preview',
      'fix kaise review',
    ],
  },
  {
    id: 'reports',
    category: 'feature',
    name: 'Audit Reports & Markdown Export',
    nameHi: 'Audit Reports aur Markdown Export',
    whatItDoes:
      'Generates static architecture & finding summary reports saved per project and lets you copy or download them as Markdown (.md).',
    whatItDoesHi:
      'Project ke static scan aur findings ki structured audit report banata hai jise aap copy ya .md file mein download kar sakte hain.',
    whereInUi: 'Reports tab (/app/reports).',
    whereInUiHi: 'Top bar mein Reports tab (/app/reports).',
    limits: 'Reflects static findings only and states clearly that checks were read, not executed.',
    limitsHi: 'Sirf static scan data par based hai; code run nahi hota.',
    doesNotDo: 'Does not certify security compliance or export PDF natively.',
    doesNotDoHi: 'PDF export ya formal security certification nahi deta.',
    keywords: [
      'reports',
      'architecture report',
      'export report',
      'download report',
      'report kaise banaye',
    ],
  },
  {
    id: 'tests_page',
    category: 'feature',
    name: 'Tests Catalog (Static Inventory)',
    nameHi: 'Tests Catalog (Bina Run Kiye List)',
    whatItDoes:
      'Catalogs discovered test files in the project and marks their execution status explicitly as not_run because uploaded code is never executed.',
    whatItDoesHi:
      'Project mein mile test files ki list dikhata hai aur sabka status not_run rakhta hai kyunki Ripple AI code execute nahi karta.',
    whereInUi: 'Tests tab (/app/tests).',
    whereInUiHi: 'Top bar mein Tests tab (/app/tests).',
    limits: 'Phase 1 static test inventory only; counts files without running Vitest/Jest/Pytest.',
    limitsHi: 'Sirf test files ko list karta hai; test runner chalata nahi hai.',
    doesNotDo: 'Does not run unit tests, integration suites, or compute live code coverage.',
    doesNotDoHi: 'Tests run nahi karta aur coverage percentage nahi nikalta.',
    keywords: [
      'tests page',
      'tests tab',
      'not_run',
      'test inventory',
      'why tests not run',
      'tests kyun nahi chale',
      'test catalog',
    ],
  },
  {
    id: 'project_tour',
    category: 'feature',
    name: 'Interactive Project Tour & Request Journeys',
    nameHi: 'Project Tour aur Request Journeys',
    whatItDoes:
      'Walks through tech stack languages/frameworks, module connections, end-to-end client-to-route-to-DB request journeys, detected architectural patterns, and optional EN/Hinglish summaries.',
    whatItDoesHi:
      'Project kis language/framework se bana hai, modules kaise judte hain, aur client request backend/DB tak kaise jaati hai, uska walkthrough aur Markdown export deta hai.',
    whereInUi: 'Project Tour button on Overview or /app/tour.',
    whereInUiHi: 'Overview page par Project Tour button ya /app/tour par.',
    limits: 'Deterministic request journeys built from static route mounts and client fetch/axios calls.',
    limitsHi: 'Static route mounts aur fetch calls se journeys banata hai.',
    doesNotDo: 'Does not capture live HTTP traffic or browser traces.',
    doesNotDoHi: 'Live HTTP requests record nahi karta.',
    keywords: [
      'project tour',
      'tour',
      'request journey',
      'what it is made of',
      'walkthrough',
      'download tour',
      'tour kahan',
    ],
  },
  {
    id: 'docs_generation',
    category: 'feature',
    name: 'Generated Project Docs Drafts (README / API / ENV)',
    nameHi: 'Project Documentation Drafts (README / API / ENV)',
    whatItDoes:
      'Produces plain-language README, API Reference, and ENV Reference Markdown drafts from SQLite scan metadata (zero file reads during render) in English and Hinglish.',
    whatItDoesHi:
      'Scan metadata se English aur Hinglish mein README, API Reference, aur ENV Reference drafts banata hai bina kisi .env secret value ko padhe ya dikhaye.',
    whereInUi: 'Overview page (/app/overview) -> Project Documentation card (controlled by DOCS_GEN flag).',
    whereInUiHi: 'Overview page (/app/overview) par Project Documentation card mein.',
    limits: 'Controlled by DOCS_GEN (default true); scripts shown are extracted strictly from manifests.',
    limitsHi: 'DOCS_GEN flag (default true) se control hota hai; secret values kabhi nahi dikhte.',
    doesNotDo: 'Does not push generated README files back to GitHub automatically.',
    doesNotDoHi: 'GitHub repo mein README commit nahi karta.',
    coversFlags: ['DOCS_GEN'],
    keywords: [
      'docs generation',
      'project documentation',
      'docsgen',
      'readme draft',
      'api reference',
      'env reference',
      'hinglish docs',
      'docs card',
      'DOCS_GEN',
    ],
  },
  {
    id: 'module_naming',
    category: 'feature',
    name: 'Non-ERP Directory Module Naming',
    nameHi: 'Non-ERP Projects ke Liye Module Naming',
    whatItDoes:
      'Groups JavaScript/TypeScript files into meaningful two-segment directory modules (e.g. client/components, server/controllers) capped at 12 modules when ERP keywords cover too few files.',
    whatItDoesHi:
      'Non-ERP codebases mein files ko folder structure (jaise client/components) ke hisaab se max 12 modules mein group karta hai taaki sab shared mein na jaye.',
    whereInUi: 'Graph Level 1 (/app/graph?level=1), Overview Affected Modules, and Tour Module Map.',
    whereInUiHi: 'Graph Level 1, Overview, aur Tour module map mein.',
    limits: 'Controlled by MODULE_RULE_GENERIC (default true); overflow folders merge into other.',
    limitsHi: 'MODULE_RULE_GENERIC flag (default true) se control hota hai; chhote folders other mein merge hote hain.',
    doesNotDo: 'Does not alter file paths on disk or finding fingerprints.',
    doesNotDoHi: 'Files rename nahi karta.',
    coversFlags: ['MODULE_RULE_GENERIC'],
    keywords: [
      'module naming',
      'module rule',
      'non-erp module',
      'MODULE_RULE_GENERIC',
      'client/components',
      'module grouping',
      'modules kaise bante',
    ],
  },
  {
    id: 'python_analysis',
    category: 'feature',
    name: 'Python Import, Env & Web Route Analysis',
    nameHi: 'Python Imports, Env aur Web Route Analysis',
    whatItDoes:
      'Parses Python files offline for relative/package imports, stdlib exclusions, os.environ/os.getenv reads, and Flask, FastAPI, or Django web routes.',
    whatItDoesHi:
      'Python code ko bina execute kiye imports, stdlib modules, environment variables, aur Flask/FastAPI/Django web routes scan karta hai.',
    whereInUi: 'Works automatically during ZIP/GitHub scan when PYTHON_ANALYSIS is enabled (default true).',
    whereInUiHi: 'ZIP ya GitHub scan ke dauran automatically chalta hai (PYTHON_ANALYSIS default true).',
    limits: 'Static AST/syntax scan of Python source; dynamic importlib strings remain unresolved.',
    limitsHi: 'Static Python parser hai; runtime dynamic imports unresolved rehte hain.',
    doesNotDo: 'Does not create virtualenvs, run pip install, or execute Python scripts.',
    doesNotDoHi: 'pip install nahi karta aur Python code run nahi karta.',
    coversFlags: ['PYTHON_ANALYSIS'],
    keywords: [
      'python',
      'python support',
      'flask',
      'fastapi',
      'django',
      'python imports',
      'python web routes',
      'PYTHON_ANALYSIS',
      'does it support python',
      'python scan',
    ],
  },
  {
    id: 'accounts_and_quotas',
    category: 'feature',
    name: 'Accounts, Email Flow, Auth & Usage Quotas',
    nameHi: 'Accounts, Email Auth aur Usage Quotas',
    whatItDoes:
      'Optional multi-user accounts with scrypt password hashing, HttpOnly sessions, email confirmation & password reset (Brevo in production), CSRF protection, and per-user quotas when enabled.',
    whatItDoesHi:
      'Optional user login, signup, email confirmation, password reset, CSRF safety, aur per-user project/AI usage quotas provide karta hai.',
    whereInUi: 'Login (/login), Signup (/signup), Verify Email (/verify-email), Forgot/Reset Password, Account (/app/account).',
    whereInUiHi: 'Login, Signup, aur top-right Account page (/app/account) mein.',
    limits:
      'Flags & defaults: ACCOUNTS_ENFORCED=false, SIGNUP_ENABLED=true, EMAIL_REQUIRED_AT_SIGNUP=true, DISPOSABLE_EMAIL_BLOCK=true, QUOTAS_ENABLED=false, MAX_PROJECTS_PER_USER=5, AI_QUESTIONS_PER_HOUR_PER_USER=20.',
    limitsHi:
      'Default flags: ACCOUNTS_ENFORCED=false, SIGNUP_ENABLED=true, EMAIL_REQUIRED_AT_SIGNUP=true, QUOTAS_ENABLED=false (enable par 5 projects aur 20 AI questions/hour limit).',
    doesNotDo: 'Does not provide third-party SSO/OAuth login (Google/GitHub login).',
    doesNotDoHi: 'Google ya GitHub OAuth login support nahi karta.',
    coversFlags: [
      'ACCOUNTS_ENFORCED',
      'SIGNUP_ENABLED',
      'EMAIL_REQUIRED_AT_SIGNUP',
      'DISPOSABLE_EMAIL_BLOCK',
      'QUOTAS_ENABLED',
      'MAX_PROJECTS_PER_USER',
      'AI_QUESTIONS_PER_HOUR_PER_USER',
    ],
    keywords: [
      'accounts',
      'login',
      'signup',
      'email verification',
      'password reset',
      'quotas',
      'quota',
      'limits',
      'rate limit',
      'account aur quota kaise kaam',
      'ACCOUNTS_ENFORCED',
      'SIGNUP_ENABLED',
      'EMAIL_REQUIRED_AT_SIGNUP',
      'DISPOSABLE_EMAIL_BLOCK',
      'QUOTAS_ENABLED',
      'MAX_PROJECTS_PER_USER',
      'AI_QUESTIONS_PER_HOUR_PER_USER',
    ],
  },
  {
    id: 'security_and_storage',
    category: 'feature',
    name: 'Security Safeguards, S3 Storage & Litestream Persistence',
    nameHi: 'Security Safeguards, S3 Storage aur Litestream Backup',
    whatItDoes:
      'Enforces CSRF origin validation, CSP/security headers, ZIP traversal/bomb limits, GitHub SSRF allowlisting (github.com HTTPS only), secret redaction before AI prompts, optional S3/B2 storage hydration, and optional Litestream WAL backup.',
    whatItDoesHi:
      'CSRF protection, security headers, ZIP path-traversal/bomb safety, GitHub SSRF checks, AI secret scrubbing, aur Render par optional S3 + Litestream backup deta hai.',
    whereInUi: 'Automatic across backend API routes; configured via backend environment flags.',
    whereInUiHi: 'Backend API par automatic chalta hai; S3/Litestream env flags se configure hota hai.',
    limits: 'TRUST_PROXY=false, STORAGE_DRIVER=local, LITESTREAM_ENABLED=false by default.',
    limitsHi: 'Default flags: TRUST_PROXY=false, STORAGE_DRIVER=local, LITESTREAM_ENABLED=false.',
    doesNotDo: 'Does not bypass private firewall boundaries or run dynamic penetration scans.',
    doesNotDoHi: 'Live pentesting ya firewall bypass nahi karta.',
    coversFlags: ['TRUST_PROXY', 'STORAGE_DRIVER', 'LITESTREAM_ENABLED'],
    keywords: [
      'security',
      'csrf',
      'ssrf',
      'litestream',
      'backblaze',
      'b2 storage',
      's3 storage',
      'persistence',
      'TRUST_PROXY',
      'LITESTREAM_ENABLED',
      'STORAGE_DRIVER',
      'zip bomb',
      'security aur storage kaise kaam',
    ],
  },
  {
    id: 'ai_chat_assistant',
    category: 'feature',
    name: 'Built-in Assistant (Gemini/Groq + Product Knowledge)',
    nameHi: 'Built-in Assistant (AI + Product Knowledge)',
    whatItDoes:
      'Answers questions using Gemini or Groq with per-project consent and live scan context when configured, and falls back to built-in offline product & project-data knowledge when no AI key is set.',
    whatItDoesHi:
      'AI key set hone par Gemini/Groq aur project context se jawaab deta hai; AI off ya key missing hone par built-in product knowledge aur project data se offline madad karta hai.',
    whereInUi: 'Floating "Ask Ripple AI" button on bottom-right inside the app.',
    whereInUiHi: 'App ke bottom-right mein "Ask Ripple AI" button par.',
    limits: 'External AI sees structured context only; code excerpts require explicit Share Code consent and skip .env/secrets.',
    limitsHi: 'AI ko sirf structured summary milti hai; code snippet sirf consent ke baad aur bina secrets ke jaata hai.',
    doesNotDo: 'Does not host local models like Ollama or claim AI answers are always correct.',
    doesNotDoHi: 'Local LLM (jaise Ollama) host nahi karta aur AI ke har jawaab ke sahi hone ka daava nahi karta.',
    keywords: [
      'ask ripple ai',
      'chat assistant',
      'offline help',
      'product knowledge',
      'gemini',
      'groq',
      'ai chat',
      'assistant kaise kaam',
    ],
  },

  // --- Rules: Core ---
  {
    id: 'rule_broken_import',
    category: 'rule',
    name: 'Rule: broken_import',
    nameHi: 'Rule: broken_import',
    whatItDoes: 'Flags relative/module imports whose target file cannot be resolved in the project (severity: high).',
    whatItDoesHi: 'Aise imports pakadta hai jinki target file project mein missing ho (severity: high).',
    whereInUi: 'Investigations (/app/investigations) and Graph node warnings.',
    whereInUiHi: 'Investigations aur Graph mein high severity badge ke saath.',
    limits: 'Does not resolve webpack custom aliases beyond tsconfig/relative rules.',
    limitsHi: 'Complex custom bundler aliases resolve nahi karta.',
    doesNotDo: 'Does not install missing packages automatically.',
    doesNotDoHi: 'Missing file ya package khud nahi banata.',
    coversRules: ['broken_import'],
    keywords: ['broken_import', 'broken import rule', 'missing import target', 'tuta import rule', 'broken_import rule kya hai'],
  },
  {
    id: 'rule_circular_dependency',
    category: 'rule',
    name: 'Rule: circular_dependency',
    nameHi: 'Rule: circular_dependency',
    whatItDoes: 'Detects import cycles (A -> B -> A) across project modules/files (severity: low, confidence: confirmed).',
    whatItDoesHi: 'Files ya modules ke beech circular import loop (A -> B -> A) detect karta hai.',
    whereInUi: 'Investigations and Graph L1/L3 dependency arrows.',
    whereInUiHi: 'Investigations aur Graph L1/L3 mein.',
    limits: 'Static import graph cycles only.',
    limitsHi: 'Sirf static import cycles dekhta hai.',
    doesNotDo: 'Does not automatically refactor modules.',
    doesNotDoHi: 'Code automatically refactor nahi karta.',
    coversRules: ['circular_dependency'],
    keywords: ['circular_dependency', 'circular dependency rule', 'import cycle', 'dependency loop', 'circular_dependency kya karta hai'],
  },
  {
    id: 'rule_isolated_file',
    category: 'rule',
    name: 'Rule: isolated_file',
    nameHi: 'Rule: isolated_file',
    whatItDoes: 'Flags non-entrypoint source files with zero inbound static imports or route references (severity: low, confidence: hypothesis).',
    whatItDoesHi: 'Aisi source files batata hai jinhe koi aur file import ya route use nahi karta (hypothesis).',
    whereInUi: 'Investigations (/app/investigations).',
    whereInUiHi: 'Investigations list mein.',
    limits: 'Dynamic string loaders or framework plugins can appear isolated statically.',
    limitsHi: 'Dynamic plugins false isolation dikha sakte hain.',
    doesNotDo: 'Does not delete any unused files.',
    doesNotDoHi: 'Files delete nahi karta.',
    coversRules: ['isolated_file'],
    keywords: ['isolated_file', 'isolated file rule', 'orphan file', 'akela file rule', 'isolated_file kya hota hai'],
  },
  {
    id: 'rule_env_undeclared',
    category: 'rule',
    name: 'Rule: env_undeclared',
    nameHi: 'Rule: env_undeclared',
    whatItDoes: 'Flags environment variables read in code (process.env.X or os.environ) that are missing from .env templates (severity: medium).',
    whatItDoesHi: 'Code mein read kiye gaye env variable names jo .env.example mein declared nahi hain, unhe flag karta hai.',
    whereInUi: 'Investigations and Overview Project Documentation ENV table.',
    whereInUiHi: 'Investigations aur Project Documentation ke ENV Reference tab mein.',
    limits: 'Tracks variable names only; values are never stored.',
    limitsHi: 'Sirf variable ke naam check karta hai; values kabhi store nahi karta.',
    doesNotDo: 'Does not read secrets from hosting dashboards.',
    doesNotDoHi: 'Cloud provider se secrets read nahi karta.',
    coversRules: ['env_undeclared'],
    keywords: ['env_undeclared', 'undeclared env', 'missing env template', 'process.env check', 'env_undeclared rule kya hai'],
  },
  {
    id: 'rule_api_unmatched_call',
    category: 'rule',
    name: 'Rule: api_unmatched_call',
    nameHi: 'Rule: api_unmatched_call',
    whatItDoes: 'Detects frontend fetch/axios API calls whose method and URL path do not match any scanned backend route (severity: medium, confidence: likely).',
    whatItDoesHi: 'Frontend fetch/axios calls jinka endpoint scanned backend routes se match nahi karta, unhe dikhata hai.',
    whereInUi: 'Investigations and Project Tour Request Journeys.',
    whereInUiHi: 'Investigations aur Project Tour mein.',
    limits: 'Skips external third-party URLs and dynamically constructed route strings.',
    limitsHi: 'Dynamic URL strings ya external APIs ko skip karta hai.',
    doesNotDo: 'Does not send live HTTP calls to test endpoints.',
    doesNotDoHi: 'Live HTTP requests bhej kar test nahi karta.',
    coversRules: ['api_unmatched_call'],
    keywords: ['api_unmatched_call', 'unmatched api', 'missing backend endpoint', 'frontend call mismatch', 'api_unmatched_call kya hai'],
  },
  {
    id: 'rule_secret_pattern',
    category: 'rule',
    name: 'Rule: secret_pattern',
    nameHi: 'Rule: secret_pattern',
    whatItDoes: 'Scans source lines for hardcoded private keys, AWS/cloud keys, and token literals without echoing raw values cleanly (severity: high, confidence: likely).',
    whatItDoesHi: 'Source code mein hardcoded API keys, tokens, ya private key patterns dhoondhta hai.',
    whereInUi: 'Investigations (/app/investigations).',
    whereInUiHi: 'Investigations mein.',
    limits: 'Regex heuristic only; may flag synthetic test fixtures if not ignored.',
    limitsHi: 'Pattern-based check hai; full DLP audit nahi hai.',
    doesNotDo: 'Does not revoke leaked keys with external providers.',
    doesNotDoHi: 'Keys ko rotate ya revoke nahi karta.',
    coversRules: ['secret_pattern'],
    keywords: ['secret_pattern', 'hardcoded secret', 'api key leak check', 'secret scanner', 'secret_pattern kaise kaam karta hai'],
  },

  // --- Rule: Contracts ---
  {
    id: 'rule_api_response_shape',
    category: 'rule',
    name: 'Response-Shape Check (api_response_shape)',
    nameHi: 'Response-Shape Check (api_response_shape)',
    whatItDoes:
      'Compares top-level frontend JSON destructuring/property reads against Express res.json({...}) literal keys to flag missing fields (severity: low, confidence: hypothesis).',
    whatItDoesHi:
      'Frontend mein padhe gaye API response fields ko backend Express res.json({...}) keys se match karke mismatch flag karta hai.',
    whereInUi: 'Investigations (/app/investigations) with dual frontend+backend evidence (controlled by RESPONSE_SHAPE_CHECK, default true).',
    whereInUiHi: 'Investigations mein frontend aur backend dono evidence lines ke saath.',
    limits: 'Conservative JS/TS heuristic: skips spreads, variables, and nesting deeper than 2 levels.',
    limitsHi: 'RESPONSE_SHAPE_CHECK (default true) flag se control hota hai; spreads aur variables skip hote hain.',
    doesNotDo: 'Does not execute endpoints or validate live database schemas.',
    doesNotDoHi: 'Live JSON payloads fetch karke check nahi karta.',
    coversRules: ['api_response_shape'],
    coversFlags: ['RESPONSE_SHAPE_CHECK'],
    keywords: [
      'api_response_shape',
      'response-shape',
      'response shape check',
      'RESPONSE_SHAPE_CHECK',
      'json key mismatch',
      'contract check',
      'response shape kya hai',
    ],
  },

  // --- Rules: Hygiene (all 10 rules mapped explicitly) ---
  {
    id: 'hygiene_dependencies',
    category: 'rule',
    name: 'Dependency & Package Hygiene (unused, missing, risky, lockfile, engines, test script)',
    nameHi: 'Dependency aur Package Hygiene Checks',
    whatItDoes:
      'Checks package manifests for unused packages (dep_unused), undeclared imports (dep_missing), wildcard/risky ranges (dep_risky_version), missing lockfiles (lockfile_missing), missing engines (engines_missing), and missing test scripts (test_script_missing).',
    whatItDoesHi:
      'Unused packages (dep_unused), missing dependencies (dep_missing), risky version ranges (dep_risky_version), lockfile missing, engines missing, aur test script missing check karta hai.',
    whereInUi: 'Investigations (/app/investigations) when HYGIENE_CHECKS is enabled (default true).',
    whereInUiHi: 'Investigations tab mein hygiene findings ke roop mein.',
    limits: 'Static manifest vs import comparison (severity: low, confidence: hypothesis); controlled by HYGIENE_CHECKS.',
    limitsHi: 'Static manifest scan hai; HYGIENE_CHECKS (default true) se band kiya ja sakta hai.',
    doesNotDo: 'Does not run npm install, pip install, or query online CVE databases.',
    doesNotDoHi: 'Packages install nahi karta aur online CVE database query nahi karta.',
    coversRules: [
      'dep_unused',
      'dep_missing',
      'dep_risky_version',
      'lockfile_missing',
      'engines_missing',
      'test_script_missing',
    ],
    coversFlags: ['HYGIENE_CHECKS'],
    keywords: [
      'hygiene',
      'dependency hygiene',
      'HYGIENE_CHECKS',
      'dep_unused',
      'dep_missing',
      'dep_risky_version',
      'lockfile_missing',
      'engines_missing',
      'test_script_missing',
      'unused dependency',
      'missing dependency',
      'missing lockfile',
      'dependency hygiene kya hai',
    ],
  },
  {
    id: 'hygiene_ci_and_docker',
    category: 'rule',
    name: 'CI & Docker Hygiene Checks (ci_missing, ci_no_tests, ci_secret_inline, docker_latest)',
    nameHi: 'CI aur Docker Hygiene Checks',
    whatItDoes:
      'Flags projects missing CI workflows (ci_missing), CI files without a test step (ci_no_tests), inline secrets in CI YAML (ci_secret_inline), and Dockerfiles using :latest base tags (docker_latest).',
    whatItDoesHi:
      'CI workflow missing (ci_missing), bina test step wala CI (ci_no_tests), CI mein inline secrets (ci_secret_inline), aur Dockerfile mein :latest tag (docker_latest) check karta hai.',
    whereInUi: 'Investigations (/app/investigations) under HYGIENE_CHECKS (default true).',
    whereInUiHi: 'Investigations tab mein.',
    limits: 'Inspects common workflow and Dockerfile paths statically (severity: low, confidence: hypothesis).',
    limitsHi: 'Static workflow/Dockerfile files scan karta hai.',
    doesNotDo: 'Does not run Docker builds or trigger CI pipelines.',
    doesNotDoHi: 'Docker container build ya CI run nahi karta.',
    coversRules: ['ci_missing', 'ci_no_tests', 'ci_secret_inline', 'docker_latest'],
    coversFlags: ['HYGIENE_CHECKS'],
    keywords: [
      'ci_missing',
      'ci_no_tests',
      'ci_secret_inline',
      'docker_latest',
      'ci checks',
      'docker check',
      'docker latest',
      'workflow hygiene',
      'ci aur docker checks kya hain',
    ],
  },

  // --- Dedicated Explicit Non-Goals (Negative Safety Entries) ---
  {
    id: 'unsupported_private_repos',
    category: 'non_goal',
    name: 'Unsupported: Private Repositories & OAuth',
    nameHi: 'Supported Nahi: Private Repositories aur OAuth',
    whatItDoes:
      'Not supported. Ripple AI can only import public https://github.com/owner/repo URLs or ZIP archives uploaded directly by you.',
    whatItDoesHi:
      'Supported nahi hai. Ripple AI sirf public https://github.com/owner/repo URLs ya aapki upload ki gayi ZIP files hi scan kar sakta hai.',
    whereInUi: 'Projects (/app/projects) shows public GitHub URL and ZIP upload options only.',
    whereInUiHi: 'Projects page par sirf public GitHub URL aur ZIP upload ka option hai.',
    limits: 'Private repositories, SSH URLs, and GitHub OAuth tokens are intentionally rejected.',
    limitsHi: 'Private repos, SSH git URLs, aur OAuth access tokens reject kiye jaate hain.',
    doesNotDo: 'Does not accept GitHub PATs, deploy keys, or OAuth credentials.',
    doesNotDoHi: 'Koi private token ya GitHub password store nahi karta.',
    keywords: [
      'private repo',
      'private repository',
      'private github',
      'oauth',
      'github token',
      'pat token',
      'ssh git',
      'private project',
      'private project',
      'private repo scan',
      'private repo support',
      'kya private repo scan ho sakta hai',
    ],
  },
  {
    id: 'unsupported_code_execution',
    category: 'non_goal',
    name: 'Unsupported: Running / Executing Uploaded Code',
    nameHi: 'Supported Nahi: Uploaded Code Execute Karna',
    whatItDoes:
      'Not supported. Ripple AI is strictly static-only and never runs your code, test suites, dev servers, or package installers (npm/pip).',
    whatItDoesHi:
      'Supported nahi hai. Ripple AI strictly static scanner hai aur aapka uploaded code, tests, ya npm/pip install kabhi execute nahi karta.',
    whereInUi: 'All test items remain marked not_run on the Tests page (/app/tests).',
    whereInUiHi: 'Tests page (/app/tests) par sabhi tests not_run dikhte hain.',
    limits: 'Static AST and graph inspection only.',
    limitsHi: 'Sirf static analysis chalti hai.',
    doesNotDo: 'Does not execute code, spawn sandboxes, or run Vitest/Jest/Pytest on uploaded zips.',
    doesNotDoHi: 'Uploaded code ko run ya test execute nahi karta.',
    keywords: [
      'run my code',
      'execute code',
      'code execution',
      'does it run tests',
      'run unit tests',
      'execute script',
      'run npm',
      'kya code run',
      'test chalata hai',
      'can it run',
    ],
  },
  {
    id: 'unsupported_auto_fix',
    category: 'non_goal',
    name: 'Unsupported: Automatic Source Patching / Auto-Fix',
    nameHi: 'Supported Nahi: Automatic Code Editing / Auto-Fix',
    whatItDoes:
      'Not supported. Ripple AI generates preview diffs for review on the Fixes page, but never edits your live repository or applies patches automatically.',
    whatItDoesHi:
      'Supported nahi hai. Ripple AI sirf review ke liye diff previews banata hai; aapka source code khud automatically change ya GitHub par push nahi karta.',
    whereInUi: 'Fixes page (/app/fixes) shows preview diffs that you apply manually in your editor.',
    whereInUiHi: 'Fixes page par sirf preview diff milta hai jise aap khud editor mein apply karte hain.',
    limits: 'Human review and manual edit required.',
    limitsHi: 'Khud editor mein changes apply karne hote hain.',
    doesNotDo: 'Does not auto-fix bugs, open PRs, or push commits back to GitHub.',
    doesNotDoHi: 'Auto-fix karke PR ya commit nahi bhejta.',
    keywords: [
      'auto fix',
      'auto-fix',
      'autofix',
      'fix automatically',
      'automatically fix',
      'apply patch automatically',
      'open pr',
      'edit my code',
      'khud fix',
      'auto patch',
    ],
  },
  {
    id: 'unsupported_local_llm',
    category: 'non_goal',
    name: 'Unsupported: Local LLMs / Ollama / Self-Hosted Models',
    nameHi: 'Supported Nahi: Local LLM / Ollama',
    whatItDoes:
      'Not supported. Ripple AI supports optional cloud AI keys (Gemini or Groq) or runs with zero external AI using built-in offline product and scan knowledge.',
    whatItDoesHi:
      'Supported nahi hai. Ripple AI sirf optional Gemini/Groq API keys ya bina AI ke built-in offline knowledge mode mein chalta hai; Ollama ya local LLM nahi chalata.',
    whereInUi: 'Chat settings gear icon inside the Ask Ripple AI panel.',
    whereInUiHi: 'Ask Ripple AI panel ke settings icon mein.',
    limits: 'No built-in local model runtime or GPU inference server.',
    limitsHi: 'Koi local model runner ya Ollama integration nahi hai.',
    doesNotDo: 'Does not run Ollama, llama.cpp, vLLM, or local GGUF weights.',
    doesNotDoHi: 'Ollama ya local model weights load nahi karta.',
    keywords: [
      'ollama',
      'local llm',
      'local model',
      'self hosted llm',
      'gguf',
      'llama.cpp',
      'lm studio',
      'local ai model',
      'kya ollama chalega',
    ],
  },
];

function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[`'"?!.,:;()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic keyword + synonym + negative-intent matcher over PRODUCT_KNOWLEDGE_ENTRIES.
 * Returns the highest scoring entry or null when nothing matches confidently.
 */
export function matchProductKnowledge(question: string): ProductKnowledgeEntry | null {
  const clean = normalizeQuery(question);
  if (!clean || clean.length < 2) return null;

  const qTokens = new Set(clean.split(' ').filter((t) => t.length >= 2));

  let best: { entry: ProductKnowledgeEntry; score: number } | null = null;

  for (const entry of PRODUCT_KNOWLEDGE_ENTRIES) {
    let score = 0;

    // 1. Exact ID / covered rule ID / covered flag name hit (strongest signal)
    const idNorm = entry.id.toLowerCase();
    if (clean.includes(idNorm)) score += 120;
    for (const r of entry.coversRules || []) {
      if (clean.includes(r.toLowerCase()) || clean.includes(r.toLowerCase().replace(/_/g, ' '))) {
        score += 110 + r.length;
      }
    }
    for (const f of entry.coversFlags || []) {
      if (clean.includes(f.toLowerCase())) {
        score += 115 + f.length;
      }
    }

    // 2. Entry display name match
    const nameNorm = normalizeQuery(entry.name);
    if (nameNorm && clean.includes(nameNorm)) score += 80 + nameNorm.length;

    // 3. Keywords & synonyms substring match (favor longer explicit phrases)
    for (const rawKw of entry.keywords) {
      const kw = normalizeQuery(rawKw);
      if (!kw) continue;
      if (clean.includes(kw)) {
        const weight = entry.category === 'non_goal' ? 50 + kw.length : 30 + kw.length;
        if (weight > score) score = weight;
      }
    }

    // 4. Token overlap fallback when at least 2 meaningful keyword tokens overlap
    if (score === 0 && qTokens.size >= 2) {
      const entryTokenPool = new Set(
        [entry.id, entry.name, ...entry.keywords]
          .flatMap((s) => normalizeQuery(s).split(' '))
          .filter((t) => t.length >= 3)
      );
      let overlap = 0;
      for (const tok of qTokens) {
        if (entryTokenPool.has(tok)) overlap++;
      }
      if (overlap >= 2) {
        score = overlap * 8;
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }

  return best ? best.entry : null;
}

export function formatProductKnowledgeAnswer(
  entry: ProductKnowledgeEntry,
  lang: 'en' | 'hi' = 'en'
): string {
  const isHi = lang === 'hi';
  const header = isHi
    ? 'Built-in product help (AI se nahi):'
    : 'Built-in product help (not AI-written):';
  const name = isHi ? entry.nameHi : entry.name;
  const what = isHi ? entry.whatItDoesHi : entry.whatItDoes;
  const where = isHi ? entry.whereInUiHi : entry.whereInUi;
  const limits = isHi ? entry.limitsHi : entry.limits;
  const doesNot = isHi ? entry.doesNotDoHi : entry.doesNotDo;

  return [
    header,
    '',
    `${name}: ${what}`,
    `${isHi ? 'Kahan milega' : 'Where in UI'}: ${where}`,
    `${isHi ? 'Limits' : 'Limits'}: ${limits}`,
    `${isHi ? 'Kya nahi karta' : 'Does not do'}: ${doesNot}`,
  ].join('\n');
}

export function getProductKnowledgeFallback(lang: 'en' | 'hi' = 'en'): string {
  if (lang === 'hi') {
    return [
      'Built-in product help mein aap Ripple AI ke features, rules, ya limits pooch sakte hain:',
      '',
      '- "ZIP ya GitHub se project kaise upload karein?"',
      '- "Kya Ripple AI private repo scan ya code run karta hai?"',
      '- "Scan history, Graph L1-L3, impact analysis, ya Tour kaise use karein?"',
      '- "Python support, hygiene checks, response-shape, ya docs generation kya hai?"',
    ].join('\n');
  }
  return [
    'Built-in product help can answer questions about Ripple AI features, rules, flags, and limits:',
    '',
    '- "How do I upload a ZIP or import a public GitHub repo?"',
    '- "Does Ripple AI support private repos, code execution, auto-fix, or Ollama?"',
    '- "How do Graph L1-L3, Impact Analysis, Scan History, Error Trace, and Project Tour work?"',
    '- "What do Python analysis, hygiene checks, response-shape, and docs generation cover?"',
  ].join('\n');
}
