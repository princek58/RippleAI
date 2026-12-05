import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { MailAdapter, SendMailOptions, SendMailResult } from '../types.js';
import { MailDeliveryError } from '../types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRootDir = path.resolve(__dirname, '..', '..', '..', '..');

export interface OutboxEntry {
  filename: string;
  filePath: string;
  to: string;
  subject: string;
  content: string;
  createdAt: string;
}

export class DevOutboxAdapter implements MailAdapter {
  readonly name = 'outbox';
  private readonly outboxDir: string;

  constructor(options?: { outboxDir?: string; nodeEnv?: string }) {
    const env = options?.nodeEnv ?? process.env.NODE_ENV ?? 'development';
    if (env === 'production') {
      throw new Error('DevOutboxAdapter is refused in production environment');
    }

    const configuredDir = options?.outboxDir ?? process.env.MAIL_OUTBOX_DIR;
    if (configuredDir) {
      this.outboxDir = path.isAbsolute(configuredDir)
        ? configuredDir
        : path.resolve(backendRootDir, configuredDir);
    } else {
      this.outboxDir = path.resolve(backendRootDir, 'data', 'outbox');
    }

    fs.mkdirSync(this.outboxDir, { recursive: true });
  }

  getOutboxDir(): string {
    return this.outboxDir;
  }

  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    // Header injection prevention: reject CR and LF in To and Subject
    if (/[\r\n]/.test(options.to)) {
      throw new MailDeliveryError('Recipient address contains invalid newline characters', 400, this.name);
    }
    if (/[\r\n]/.test(options.subject)) {
      throw new MailDeliveryError('Subject contains invalid newline characters', 400, this.name);
    }

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const yyyy = now.getUTCFullYear();
    const mm = pad(now.getUTCMonth() + 1);
    const dd = pad(now.getUTCDate());
    const hh = pad(now.getUTCHours());
    const min = pad(now.getUTCMinutes());
    const ss = pad(now.getUTCSeconds());

    const timestamp = `${yyyy}${mm}${dd}-${hh}${min}${ss}`;
    const kindTag = options.kind || 'notice';
    const randTag = crypto.randomBytes(2).toString('hex'); // 4 hex chars
    const filename = `${timestamp}-${kindTag}-${randTag}.txt`;
    const filePath = path.join(this.outboxDir, filename);

    const fileContent = [
      `To: ${options.to}`,
      `Subject: ${options.subject}`,
      `Date: ${now.toISOString()}`,
      '',
      options.text
    ].join('\n');

    fs.writeFileSync(filePath, fileContent, 'utf8');

    // Enforce retention: keep only the newest 50 files
    this.enforceRetention(50);

    return {
      messageId: filename,
      outboxFile: filePath
    };
  }

  /**
   * Enforces retention limit by deleting older files when count exceeds maxCount.
   */
  private enforceRetention(maxCount = 50): void {
    try {
      const files = fs
        .readdirSync(this.outboxDir)
        .filter((f) => f.endsWith('.txt'))
        .sort(); // Lexicographical sort matches chronological sort due to YYYYMMDD-HHmmss format

      if (files.length > maxCount) {
        const excessCount = files.length - maxCount;
        for (let i = 0; i < excessCount; i++) {
          try {
            fs.unlinkSync(path.join(this.outboxDir, files[i]));
          } catch {}
        }
      }
    } catch {}
  }

  /**
   * Read-only helper to inspect outbox files during tests.
   */
  listOutbox(): OutboxEntry[] {
    if (!fs.existsSync(this.outboxDir)) {
      return [];
    }

    const files = fs
      .readdirSync(this.outboxDir)
      .filter((f) => f.endsWith('.txt'))
      .sort()
      .reverse(); // Newest first

    const entries: OutboxEntry[] = [];
    for (const f of files) {
      const full = path.join(this.outboxDir, f);
      try {
        const content = fs.readFileSync(full, 'utf8');
        const lines = content.split('\n');
        const toLine = lines.find((l) => l.startsWith('To: ')) || '';
        const subjectLine = lines.find((l) => l.startsWith('Subject: ')) || '';
        const dateLine = lines.find((l) => l.startsWith('Date: ')) || '';

        entries.push({
          filename: f,
          filePath: full,
          to: toLine.replace(/^To:\s*/, ''),
          subject: subjectLine.replace(/^Subject:\s*/, ''),
          content,
          createdAt: dateLine.replace(/^Date:\s*/, '')
        });
      } catch {}
    }

    return entries;
  }

  /**
   * Cleans all outbox files (test utility).
   */
  cleanOutbox(): void {
    if (!fs.existsSync(this.outboxDir)) return;
    const files = fs.readdirSync(this.outboxDir).filter((f) => f.endsWith('.txt'));
    for (const f of files) {
      try {
        fs.unlinkSync(path.join(this.outboxDir, f));
      } catch {}
    }
  }
}
