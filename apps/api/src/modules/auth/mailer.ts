import type { FastifyBaseLogger } from 'fastify';

export interface Email {
  to: string;
  subject: string;
  /** Plain text, for mail apps that do not show HTML. */
  text: string;
  /** The designed version (see emails.ts); built from the text when missing. */
  html?: string;
}

/** Sends a transactional email (see docs/decisions.md, D-036). */
export interface Mailer {
  send(email: Email): Promise<void>;
}

/**
 * Stand-in when no provider is configured: writes the email to the API log.
 * Outside development the text (which holds a code) is not logged.
 */
export class LogMailer implements Mailer {
  constructor(
    private readonly logger: FastifyBaseLogger,
    private readonly showText: boolean,
  ) {}

  send(email: Email): Promise<void> {
    if (this.showText) {
      this.logger.warn(email, 'Email (not sent: no provider configured)');
    } else {
      this.logger.warn('Email not sent: no provider configured');
    }
    return Promise.resolve();
  }
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 10_000;

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Paragraphs of the text as simple HTML: most mail apps prefer an HTML part. */
export function textToHtml(text: string): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return `<!DOCTYPE html><html lang="fr"><body style="font-family:'Poppins','Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2933">\n${paragraphs}\n</body></html>`;
}

export class MailerError extends Error {
  override readonly name = 'MailerError';
}

/** Brevo transactional emails (https://developers.brevo.com/reference/sendtransacemail). */
export class BrevoMailer implements Mailer {
  constructor(
    private readonly config: { apiKey: string; fromEmail: string; fromName: string },
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(email: Email): Promise<void> {
    const response = await this.fetchFn(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': this.config.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: this.config.fromEmail, name: this.config.fromName },
        to: [{ email: email.to }],
        subject: email.subject,
        textContent: email.text,
        htmlContent: email.html ?? textToHtml(email.text),
      }),
      signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
    });
    if (!response.ok) {
      // Brevo's error body names the problem (unverified sender, bad key…), never the key.
      const detail = await response.text().catch(() => '');
      throw new MailerError(`Brevo answered ${response.status}: ${detail.slice(0, 300)}`);
    }
  }
}

/**
 * Domains that can never receive email (RFC 2606 and RFC 6761): tests and
 * demos use them, and they must not cost a send or hurt the sender's reputation.
 */
const RESERVED_DOMAIN = /(^|\.)(test|example|invalid|localhost)$|^example\.(com|net|org)$/;

export function isReservedAddress(address: string): boolean {
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase();
  return RESERVED_DOMAIN.test(domain);
}

/** The last emails to reserved addresses, kept in memory in development only. */
export class DevOutbox {
  private readonly emails: Email[] = [];

  constructor(private readonly capacity = 100) {}

  add(email: Email): void {
    this.emails.push(email);
    if (this.emails.length > this.capacity) this.emails.shift();
  }

  latest(to: string): Email | undefined {
    const address = to.toLowerCase();
    return this.emails.findLast((email) => email.to.toLowerCase() === address);
  }
}

/** Sends through `inner`, except to reserved addresses, which go to the outbox (if any). */
export class ReservedAddressMailer implements Mailer {
  constructor(
    private readonly inner: Mailer,
    private readonly outbox?: DevOutbox,
  ) {}

  send(email: Email): Promise<void> {
    if (isReservedAddress(email.to)) {
      this.outbox?.add(email);
      return Promise.resolve();
    }
    return this.inner.send(email);
  }
}
