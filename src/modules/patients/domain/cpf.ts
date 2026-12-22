import { DomainError } from '../../../shared/domain/domain-error';

/** Check digit of the first `length` digits, as the Receita Federal computes it. */
function checkDigit(digits: readonly number[], length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i += 1) sum += (digits[i] ?? 0) * (length + 1 - i);
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
}

function isValidCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const numbers = Array.from({ length: 11 }, (_, i) => Number(digits.charAt(i)));
  return checkDigit(numbers, 9) === numbers[9] && checkDigit(numbers, 10) === numbers[10];
}

/**
 * The CPF as stored: its 11 digits, refused unless the check digits match.
 * `field` names the input in the error, never the value (it is personal data).
 */
export function checkCpf(raw: string, field: string): string {
  const trimmed = raw.trim();
  const digits = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(trimmed) ? trimmed.replace(/\D/g, '') : '';
  if (!isValidCpf(digits)) throw new DomainError('invalid', 'invalid_cpf', { field });
  return digits;
}

/** "***.456.789-**": the mask the Receita uses, enough to tell two CPFs apart. */
export function maskCpf(digits: string): string {
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}
