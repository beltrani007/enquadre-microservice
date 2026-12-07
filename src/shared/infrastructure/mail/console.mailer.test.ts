import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsoleMailer } from './console.mailer';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ConsoleMailer', () => {
  it('prints the message for development without the full e-mail address', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await new ConsoleMailer().send({
      to: 'ana.paula@example.test',
      subject: 'Seu link',
      text: 'https://app.example.test/auth/callback#token=abc',
    });

    const output = write.mock.calls.map(([chunk]) => String(chunk)).join('');
    expect(output).toContain('to: an***@example.test');
    expect(output).toContain('#token=abc');
    expect(output).not.toContain('ana.paula@');
  });
});
