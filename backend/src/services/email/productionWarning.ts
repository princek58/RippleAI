import config from '../../config.js';

export interface CheckProductionMailOptions {
  nodeEnv?: string;
  emailRequiredAtSignup?: boolean;
  mailDriver?: string;
  logger?: (message: string) => void;
}

/**
 * In production, if email is required at signup but no real mail provider is configured,
 * logs a single warning line:
 * "WARNING: email is required at signup but no real mail provider is configured"
 */
export function checkProductionMailConfig(options?: CheckProductionMailOptions): boolean {
  const nodeEnv = options?.nodeEnv ?? config.nodeEnv;
  const emailRequired = options?.emailRequiredAtSignup ?? config.emailRequiredAtSignup;
  const rawDriver = (options?.mailDriver ?? config.mailDriver ?? '').trim().toLowerCase();
  const logger = options?.logger ?? console.warn;

  const isProduction = nodeEnv === 'production';
  // Real mail drivers currently supported: 'brevo'. 'outbox', 'none', empty or missing are non-real/refused in prod.
  const isNoRealProvider = !rawDriver || rawDriver === 'outbox' || rawDriver === 'none';

  if (isProduction && emailRequired && isNoRealProvider) {
    logger('WARNING: email is required at signup but no real mail provider is configured');
    return true;
  }

  return false;
}
