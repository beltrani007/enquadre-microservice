import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../shared/domain/domain-error';
import { checkCpf, maskCpf } from './cpf';

describe('checkCpf', () => {
  it.each([
    ['123.456.789-09', '12345678909'],
    ['12345678909', '12345678909'],
    [' 529.982.247-25 ', '52998224725'],
  ])('keeps only the digits of %j', (raw, digits) => {
    expect(checkCpf(raw, 'cpf')).toBe(digits);
  });

  it.each(['12345678900', '111.111.111-11', '00000000000', '1234567890', '123456789091', 'abc'])(
    'refuses %j',
    (raw) => {
      expect(() => checkCpf(raw, 'payer.cpf')).toThrow(
        new DomainError('invalid', 'invalid_cpf', { field: 'payer.cpf' }),
      );
    },
  );
});

describe('maskCpf', () => {
  it('shows only the middle digits, as the Receita does', () => {
    expect(maskCpf('12345678909')).toBe('***.456.789-**');
  });
});
