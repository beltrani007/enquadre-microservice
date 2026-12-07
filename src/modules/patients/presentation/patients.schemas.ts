import { z } from 'zod';
import { centsSchema } from '../../../shared/presentation/schemas';

export const patientFields = {
  nickname: z.string(),
  sessionFeeCents: centsSchema,
  defaultSessionsPerMonth: z.number().int().min(0).max(31),
  documentType: z.enum(['nfse', 'nfse_receipt']),
};

export const createPatientSchema = z.strictObject({
  ...patientFields,
  documentType: patientFields.documentType.default('nfse'),
});
export type CreatePatientInput = z.infer<typeof createPatientSchema>;

export const updatePatientSchema = z.strictObject({
  nickname: patientFields.nickname.optional(),
  sessionFeeCents: patientFields.sessionFeeCents.optional(),
  defaultSessionsPerMonth: patientFields.defaultSessionsPerMonth.optional(),
  documentType: patientFields.documentType.optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
});
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;

export const listPatientsQuerySchema = z.object({
  status: z.enum(['current', 'active', 'paused', 'archived', 'all']).default('current'),
});
