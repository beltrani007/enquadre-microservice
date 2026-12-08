import { z } from 'zod';
import { centsSchema } from '../../../shared/presentation/schemas';

export const paymentSchema = z.strictObject({
  /** Defaults to the minimum pró-labore of the month. */
  amountCents: centsSchema.optional(),
});
