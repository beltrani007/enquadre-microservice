import { describe, expect, it } from 'vitest';
import { nicknameProblem } from './nickname';

describe('nicknameProblem (PRD RF-09: nickname or initials only)', () => {
  it.each(['Ana P.', 'J.M.', 'Paciente 3', 'Bia (terças)'])('accepts %j', (nickname) => {
    expect(nicknameProblem(nickname)).toBeNull();
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['A'.repeat(41), 'too_long'],
    ['Ana 123.456.789-09', 'looks_like_cpf'],
    ['12345678909', 'looks_like_cpf'],
    ['ana@example.com', 'looks_like_email'],
    ['Ana\nSilva', 'control_characters'],
  ])('rejects %j as %s', (nickname, problem) => {
    expect(nicknameProblem(nickname)).toBe(problem);
  });
});
