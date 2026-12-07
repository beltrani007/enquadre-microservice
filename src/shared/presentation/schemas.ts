import { z } from 'zod';

/** `YYYY-MM`. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

/** `YYYY-MM-DD`, a real calendar date. */
export const dateSchema = z.iso.date();

/** Money in integer cents, never reais. The cap keeps sums far from Int overflow. */
export const centsSchema = z.number().int().min(0).max(100_000_000_00);
