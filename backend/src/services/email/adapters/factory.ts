import type { MailAdapter } from '../types.js';
import { DevOutboxAdapter } from './devOutboxAdapter.js';
import { BrevoHttpAdapter, type BrevoHttpAdapterOptions } from './brevoHttpAdapter.js';

export interface MailAdapterFactoryOptions {
  driver?: string;
  nodeEnv?: string;
  outboxDir?: string;
  brevoOptions?: Partial<BrevoHttpAdapterOptions>;
}

/**
 * Creates a configured MailAdapter based on environment variables or explicit options.
 *
 * Supported drivers:
 * - 'outbox' (DevOutboxAdapter): default in non-production. Refused in production.
 * - 'brevo'  (BrevoHttpAdapter): requires BREVO_API_KEY and MAIL_FROM (or BREVO_SENDER_EMAIL).
 */
export function createMailAdapter(options?: MailAdapterFactoryOptions): MailAdapter {
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const rawDriver = (options?.driver ?? process.env.MAIL_DRIVER ?? '').trim().toLowerCase();

  // If driver is unset, default to 'outbox' in non-production
  const driver = rawDriver || (nodeEnv === 'production' ? 'none' : 'outbox');

  if (driver === 'outbox') {
    if (nodeEnv === 'production') {
      throw new Error('DevOutboxAdapter is not permitted in production. Configure a production mail driver.');
    }
    return new DevOutboxAdapter({
      outboxDir: options?.outboxDir,
      nodeEnv,
    });
  }

  if (driver === 'brevo') {
    const apiKey = options?.brevoOptions?.apiKey ?? process.env.BREVO_API_KEY ?? '';
    const senderEmail =
      options?.brevoOptions?.senderEmail ??
      process.env.MAIL_FROM ??
      process.env.BREVO_SENDER_EMAIL ??
      '';
    const senderName =
      options?.brevoOptions?.senderName ??
      process.env.MAIL_SENDER_NAME ??
      'Ripple AI';

    return new BrevoHttpAdapter({
      apiKey,
      senderEmail,
      senderName,
      fetchFn: options?.brevoOptions?.fetchFn,
      timeoutMs: options?.brevoOptions?.timeoutMs,
    });
  }

  if (driver === 'none') {
    throw new Error('MAIL_DRIVER is required in production environment');
  }

  throw new Error(`Unknown or unsupported MAIL_DRIVER: ${driver}`);
}
