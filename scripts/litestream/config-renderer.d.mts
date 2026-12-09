export const REQUIRED_LITESTREAM_ENV: readonly string[];
export const DEFAULT_LITESTREAM_VERSION: string;
export const DEFAULT_LITESTREAM_REPLICA_PATH: string;
export const DEFAULT_S3_REGION: string;

export function validateLitestreamEnv(env?: Record<string, string | undefined>): {
  valid: boolean;
  missing: string[];
};

export function buildLitestreamProcessEnv(
  env?: Record<string, string | undefined>
): Record<string, string | undefined>;

export function renderLitestreamYaml(env?: Record<string, string | undefined>): string;

export function resolveStartMode(
  env?: Record<string, string | undefined>
):
  | { mode: 'plain'; command: string; args: string[] }
  | {
      mode: 'litestream';
      binaryCandidates: string[];
      restoreArgs: string[];
      execTarget: string;
    };

export function evaluateRestoreOutcome(params: {
  exitCode: number;
  dbExists: boolean;
  verifyOk: boolean;
  verifyError?: string;
}): { proceed: boolean; reason: string };
