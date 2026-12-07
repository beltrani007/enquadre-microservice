import { z } from 'zod';
import { centsSchema, monthSchema } from '../../../shared/presentation/schemas';

export const rangeSchema = z.object({ from: monthSchema.optional(), to: monthSchema.optional() });

export const monthlyRecordUpdateSchema = z.strictObject({
  revenueCents: centsSchema.nullable().optional(),
  proLaboreCents: centsSchema.nullable().optional(),
  otherPayrollCents: centsSchema.optional(),
  actualDasCents: centsSchema.nullable().optional(),
});
