import { describe, expect, it, vi } from 'vitest';
import { ResendMailer, type HttpFetch } from './resend.mailer';

const message = {
  to: 'ana.paula@example.test',
  subject: 'Seu link de acesso',
  text: 'https://app.example.test/auth/callback#token=abc',
};

function reply(status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(status < 300 ? { id: 'email-1' } : { message: 'nope' }), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function mailerWith(...responses: Response[]) {
  const fetch = vi.fn<HttpFetch>();
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  const sleep = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
  const mailer = new ResendMailer(
    { apiKey: 're_test_key', from: 'PSIEnquadre <no-reply@mail.example.test>' },
    fetch,
    sleep,
  );
  return { mailer, fetch, sleep };
}

describe('ResendMailer', () => {
  it('posts the message to the Resend API with the key and the sender', async () => {
    const { mailer, fetch } = mailerWith(reply(200));

    await mailer.send(message);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers);
    expect(headers.get('authorization')).toBe('Bearer re_test_key');
    expect(headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(init?.body as string)).toEqual({
      from: 'PSIEnquadre <no-reply@mail.example.test>',
      to: ['ana.paula@example.test'],
      subject: 'Seu link de acesso',
      text: 'https://app.example.test/auth/callback#token=abc',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('fails on a refused message without the address, the key or the body in the error', async () => {
    const { mailer, fetch } = mailerWith(reply(422));

    const error = (await mailer.send(message).then(
      () => null,
      (e: unknown) => e,
    )) as Error;

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain('422');
    expect(error.message).not.toMatch(/ana\.paula|re_test_key|token=abc/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('waits the Retry-After seconds and tries again when rate limited', async () => {
    const { mailer, fetch, sleep } = mailerWith(reply(429, { 'retry-after': '2' }), reply(200));

    await mailer.send(message);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it('tries again after a server error or a network failure', async () => {
    const { mailer, fetch, sleep } = mailerWith(reply(503));
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    fetch.mockResolvedValueOnce(reply(200));

    await mailer.send(message);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('gives up after three attempts', async () => {
    const { mailer, fetch } = mailerWith(reply(500), reply(502), reply(503));

    await expect(mailer.send(message)).rejects.toThrow(/503/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('never waits longer than ten seconds, whatever Retry-After says', async () => {
    const { mailer, sleep } = mailerWith(reply(429, { 'retry-after': '3600' }), reply(200));

    await mailer.send(message);

    expect(sleep).toHaveBeenCalledWith(10_000);
  });
});
