export type TaxEngineErrorCode =
  | 'invalid_year_month'
  | 'invalid_date'
  | 'invalid_amount'
  | 'tax_table_not_found'
  | 'revenue_above_simples_limit'
  | 'invalid_settings';

/** Error raised by the tax engine. `code` is stable and safe to expose to API clients. */
export class TaxEngineError extends Error {
  constructor(
    readonly code: TaxEngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'TaxEngineError';
  }
}
