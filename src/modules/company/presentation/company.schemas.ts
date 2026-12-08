import { z } from 'zod';
import { centsSchema, dateSchema, monthSchema } from '../../../shared/presentation/schemas';

const dayOfMonth = z.number().int().min(1).max(28);

/** Company settings; every field optional so the same schema serves PATCH. */
export const settingsSchema = z.strictObject({
  tradeName: z.string().trim().min(1).max(80).optional(),
  factorRTarget: z
    .number()
    .min(0.28)
    .max(0.3)
    .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-9, 'At most 3 decimal places')
    .optional(),
  includeCppInPayroll: z.boolean().optional(),
  proLaboreDay: dayOfMonth.optional(),
  invoiceMode: z.enum(['per_session', 'fixed_day', 'last_business_day']).optional(),
  invoiceDay: dayOfMonth.nullable().optional(),
  irrfDependents: z.number().int().min(0).max(20).optional(),
  emailReminders: z.boolean().optional(),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

export const historyMonthSchema = z.strictObject({
  month: monthSchema,
  revenueCents: centsSchema,
  proLaboreCents: centsSchema,
  otherPayrollCents: centsSchema.default(0),
  actualDasCents: centsSchema.nullable().optional(),
});

export const onboardingSchema = z.strictObject({
  tradeName: z.string().trim().min(1).max(80),
  activityStart: dateSchema,
  termsVersion: z.string().trim().min(1).max(40),
  settings: settingsSchema.omit({ tradeName: true }).optional(),
  history: z
    .array(historyMonthSchema)
    .max(24)
    .refine((months) => new Set(months.map((m) => m.month)).size === months.length, {
      message: 'Each month can appear only once',
    }),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;
