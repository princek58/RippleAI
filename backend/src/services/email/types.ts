export type EmailTokenKind = 'verify' | 'reset';

export interface EmailTokenRecord {
  id: string;
  user_id: string;
  kind: EmailTokenKind;
  token_hash: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  requested_ip: string | null;
  email_at_issue: string | null;
}

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
  kind?: EmailTokenKind | 'notice';
}

export interface SendMailResult {
  messageId?: string;
  outboxFile?: string;
}

export interface MailAdapter {
  readonly name: string;
  sendMail(options: SendMailOptions): Promise<SendMailResult>;
}

export class MailDeliveryError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly adapterName?: string
  ) {
    super(message);
    this.name = 'MailDeliveryError';
  }
}
