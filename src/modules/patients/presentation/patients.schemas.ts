import { z } from 'zod';
import { centsSchema, dateSchema } from '../../../shared/presentation/schemas';

/**
 * Shapes only: the CPF and name rules live in the domain, so a refused value
 * is answered with a code and the field, never echoed back.
 */
const payerSchema = z.strictObject({
  name: z.string().max(200),
  cpf: z.string().max(20).nullable().optional(),
});

export const patientFields = {
  name: z.string().max(200),
  cpf: z.string().max(20).nullable(),
  payer: payerSchema.nullable(),
  startDate: dateSchema.nullable(),
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'occasional']).nullable(),
  sessionFeeCents: centsSchema,
  defaultSessionsPerMonth: z.number().int().min(0).max(31),
  documentType: z.enum(['nfse', 'nfse_receipt']),
};

export const createPatientSchema = z.strictObject({
  name: patientFields.name,
  cpf: patientFields.cpf.optional(),
  payer: patientFields.payer.optional(),
  startDate: patientFields.startDate.optional(),
  frequency: patientFields.frequency.optional(),
  sessionFeeCents: patientFields.sessionFeeCents,
  defaultSessionsPerMonth: patientFields.defaultSessionsPerMonth,
  documentType: patientFields.documentType.default('nfse'),
});
export type CreatePatientInput = z.infer<typeof createPatientSchema>;

export const updatePatientSchema = z.strictObject({
  name: patientFields.name.optional(),
  cpf: patientFields.cpf.optional(),
  payer: patientFields.payer.optional(),
  startDate: patientFields.startDate.optional(),
  frequency: patientFields.frequency.optional(),
  sessionFeeCents: patientFields.sessionFeeCents.optional(),
  defaultSessionsPerMonth: patientFields.defaultSessionsPerMonth.optional(),
  documentType: patientFields.documentType.optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
});
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;

export const listPatientsQuerySchema = z.object({
  status: z.enum(['current', 'active', 'paused', 'archived', 'all']).default('current'),
});
