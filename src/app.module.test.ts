import { describe, expect, it } from 'vitest';
import { sanitizeLoggedUrl } from './app.module';

describe('sanitizeLoggedUrl', () => {
  it('drops the query string', () => {
    expect(sanitizeLoggedUrl('/v1/dashboard/2026-12?x=1')).toBe('/v1/dashboard/2026-12');
  });

  it('hides the secret calendar token', () => {
    expect(sanitizeLoggedUrl('/v1/calendar/a8f3k2secret.ics')).toBe('/v1/calendar/***.ics');
  });
});
