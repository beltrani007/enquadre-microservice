import type { Mailer, MailMessage } from '../../application/mailer';

export type HttpFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ResendSettings {
  apiKey: string;
  /** Sender on a domain verified in Resend, such as `PSIEnquadre <no-reply@...>`. */
  from: string;
}

type Attempt = { sent: true } | { sent: false; failure: string; retryAfterMs: number | null };

const ENDPOINT = 'https://api.resend.com/emails';
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_WAIT_MS = 1_000;
const MAX_WAIT_MS = 10_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Production mailer: the Resend HTTP API. A rate limit (429), a server error or
 * a network failure is tried again, up to three attempts; any other refusal
 * fails at once. Errors name only the status, never the address or the body.
 */
export class ResendMailer implements Mailer {
  constructor(
    private readonly settings: ResendSettings,
    private readonly fetch: HttpFetch = globalThis.fetch,
    private readonly sleep: (ms: number) => Promise<void> = wait,
  ) {}

  async send(message: MailMessage): Promise<void> {
    let attempt = await this.attempt(message);
    for (let count = 1; !attempt.sent && attempt.retryAfterMs !== null; count += 1) {
      if (count === MAX_ATTEMPTS) break;
      await this.sleep(attempt.retryAfterMs);
      attempt = await this.attempt(message);
    }
    if (!attempt.sent) throw new Error(`Resend did not accept the e-mail: ${attempt.failure}`);
  }

  private async attempt(message: MailMessage): Promise<Attempt> {
    let response: Response;
    try {
      response = await this.post(message);
    } catch (error) {
      const failure = `network error (${(error as Error).name})`;
      return { sent: false, failure, retryAfterMs: DEFAULT_WAIT_MS };
    }
    if (response.ok) return { sent: true };
    const retryable = response.status === 429 || response.status >= 500;
    return {
      sent: false,
      failure: `status ${response.status}`,
      retryAfterMs: retryable ? waitFrom(response.headers.get('retry-after')) : null,
    };
  }

  private post(message: MailMessage): Promise<Response> {
    return this.fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.settings.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.settings.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }
}

/** Retry-After in seconds, capped so a job never hangs on one message. */
function waitFrom(retryAfter: string | null): number {
  const seconds = Number(retryAfter);
  if (!retryAfter || !Number.isFinite(seconds) || seconds <= 0) return DEFAULT_WAIT_MS;
  return Math.min(seconds * 1000, MAX_WAIT_MS);
}
