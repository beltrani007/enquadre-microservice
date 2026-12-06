export const NICKNAME_MAX_LENGTH = 40;

export type NicknameProblem =
  | 'empty'
  | 'too_long'
  | 'looks_like_cpf'
  | 'looks_like_email'
  | 'control_characters';

/**
 * Patients are kept only by nickname or initials (PRD RF-09). This catches
 * the obvious slips, a CPF or an e-mail typed in the field; it cannot tell a
 * full name from a nickname, so the frontend also says what to type.
 */
export function nicknameProblem(raw: string): NicknameProblem | null {
  const nickname = raw.trim();
  if (nickname.length === 0) return 'empty';
  if (nickname.length > NICKNAME_MAX_LENGTH) return 'too_long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(nickname)) return 'control_characters';
  if (/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(nickname)) return 'looks_like_cpf';
  if (/\S+@\S+\.\S+/.test(nickname)) return 'looks_like_email';
  return null;
}
