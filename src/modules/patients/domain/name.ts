export const NAME_MAX_LENGTH = 40;

export type NameProblem =
  'empty' | 'too_long' | 'looks_like_cpf' | 'looks_like_email' | 'control_characters';

/**
 * Patients are kept only by name or initials (PRD RF-09). This catches
 * the obvious slips, a CPF or an e-mail typed in the field; it cannot tell a
 * full name from a name, so the frontend also says what to type.
 */
export function nameProblem(raw: string): NameProblem | null {
  const name = raw.trim();
  if (name.length === 0) return 'empty';
  if (name.length > NAME_MAX_LENGTH) return 'too_long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'control_characters';
  if (/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(name)) return 'looks_like_cpf';
  if (/\S+@\S+\.\S+/.test(name)) return 'looks_like_email';
  return null;
}
