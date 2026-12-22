import { describe, expect, it } from 'vitest';
import { nameProblem } from './name';

describe('nameProblem (PRD RF-09: name or initials only)', () => {
  it.each(['Ana P.', 'J.M.', 'Paciente 3', 'Bia (terças)'])('accepts %j', (name) => {
    expect(nameProblem(name)).toBeNull();
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['A'.repeat(41), 'too_long'],
    ['Ana 123.456.789-09', 'looks_like_cpf'],
    ['12345678909', 'looks_like_cpf'],
    ['ana@example.com', 'looks_like_email'],
    ['Ana\nSilva', 'control_characters'],
  ])('rejects %j as %s', (name, problem) => {
    expect(nameProblem(name)).toBe(problem);
  });
});
