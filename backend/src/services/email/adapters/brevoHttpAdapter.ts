import type { MailAdapter, SendMailOptions, SendMailResult } from '../types.js';
import { MailDeliveryError } from '../types.js';

export interface BrevoHttpAdapterOptions {
  apiKey: string;
  senderEmail: string;
  senderName?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

/**
 * Brevo (formerly Sendinblue) HTTP API Transactional Email Adapter.
 * Uses native Node fetch.
 * NOTE: API endpoint, request headers, and response structure are marked as NOT VERIFIED
 * against live Brevo production servers (verified via unit test mock fetch only).
 */
export class BrevoHttpAdapter implements MailAdapter {
  readonly name = 'brevo';
  private readonly apiKey: string;
  private readonly senderEmail: string;
  private readonly senderName: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  static readonly ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

  constructor(options: BrevoHttpAdapterOptions) {
    if (!options.apiKey || typeof options.apiKey !== 'string' || options.apiKey.trim().length === 0) {
      throw new Error('BrevoHttpAdapter requires a valid non-empty apiKey');
    }
    if (!options.senderEmail || typeof options.senderEmail !== 'string' || options.senderEmail.trim().length === 0) {
      throw new Error('BrevoHttpAdapter requires a valid non-empty senderEmail');
    }

    this.apiKey = options.apiKey.trim();
    this.senderEmail = options.senderEmail.trim();
    this.senderName = (options.senderName || 'Ripple AI').trim();
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
  }

  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    if (/[\r\n]/.test(options.to)) {
      throw new MailDeliveryError('Recipient address contains invalid newline characters', 400, this.name);
    }
    if (/[\r\n]/.test(options.subject)) {
      throw new MailDeliveryError('Subject contains invalid newline characters', 400, this.name);
    }

    const payload = {
      sender: {
        email: this.senderEmail,
        name: this.senderName,
      },
      to: [
        {
          email: options.to,
        },
      ],
      subject: options.subject,
      textContent: options.text,
      htmlContent: options.html || options.text,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(BrevoHttpAdapter.ENDPOINT, {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        let errorDetails = '';
        try {
          const errJson = await response.json() as any;
          errorDetails = errJson?.message ? `: ${errJson.message}` : '';
        } catch {
          // If body is not JSON, safely ignore to avoid leaking raw body
        }

        // Security guarantee: never include apiKey in the thrown error message
        const sanitizedMsg = `Brevo mail delivery failed with HTTP status ${response.status}${errorDetails}`;
        throw new MailDeliveryError(sanitizedMsg, response.status, this.name);
      }

      let messageId: string | undefined;
      try {
        const resJson = await response.json() as any;
        messageId = resJson?.messageId;
      } catch {}

      return {
        messageId: messageId || 'brevo-sent',
      };
    } catch (err: any) {
      clearTimeout(timer);

      if (err instanceof MailDeliveryError) {
        throw err;
      }

      if (err.name === 'AbortError') {
        throw new MailDeliveryError(`Brevo mail delivery timed out after ${this.timeoutMs}ms`, 504, this.name);
      }

      // Security guarantee: clean error message from any accidental API key reflection
      let cleanMessage = err.message || 'Unknown network error';
      if (this.apiKey && cleanMessage.includes(this.apiKey)) {
        cleanMessage = cleanMessage.replaceAll(this.apiKey, '[REDACTED_KEY]');
      }

      throw new MailDeliveryError(`Brevo mail delivery network failure: ${cleanMessage}`, 502, this.name);
    }
  }
}
