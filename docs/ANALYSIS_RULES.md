# Static Analysis Rules & Metrics

All checks in Ripple AI run deterministically without installing dependencies, spawning shells, or executing project code.

## Core Static Checks (JS / TS & Python)

| Rule ID | Description |
|---|---|
| `broken_import` | Import/require or Python import targeting a missing local module or unresolved relative path. |
| `circular_dependency` | Strongly connected dependency cycles across files or modules. |
| `isolated_file` | Files with zero incoming or outgoing architectural edges (excluding recognized entrypoints/config). |
| `env_undeclared` | `process.env.*` or Python `os.environ`/`os.getenv` keys referenced in code without declaration in `.env.example`. |
| `api_unmatched_call` | Frontend `fetch`/`axios` endpoint calls without a matching registered server route (`Express`, `Flask`, `FastAPI`, `Django`). |
| `secret_pattern` | Hardcoded private keys, cloud access keys, or credential token assignments (values are never logged or persisted). |

## Hygiene Checks

- `ci_missing`, `ci_no_tests`, `ci_secret_inline`: CI workflow presence, test execution check, and inline secret usage.
- `dep_missing`, `dep_unused`, `dep_risky_version`: Declared dependency vs import reconciliation and floating/wildcard ranges.
- `docker_latest`, `engines_missing`, `lockfile_missing`, `test_script_missing`: Runtime reproducibility hygiene.

## Proportional L2 Module Assignment (`MODULE_RULE_GENERIC`)

1. Evaluated across non-Python files when `MODULE_RULE_GENERIC` is enabled (default `true`).
2. If ERP keywords (`notices`, `marks`, `fees`, `login`) cover **< 25%** of project files **OR** the default `shared` bucket exceeds **60%**, the scanner switches to 2-segment directory clustering (`<topRoot>/<nextDir>`, capping unique modules at `12` with deterministic overflow into `other`).
3. Shallow files (`depth <= 2`) remain in `shared`, keeping Python package modules and ERP-structured demos isolated and deterministic.

## Finding Taxonomy

- **Severity**: `critical` | `high` | `medium` | `low` | `unknown`
- **Confidence**: `confirmed` | `likely` | `hypothesis`
- **Verification**: Static scans initialize findings at `not_tested` (`fix_proposed` / `reproduced` / `fix_verified` updated by explicit fix workflow steps).
