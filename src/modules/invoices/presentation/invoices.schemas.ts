import { z } from 'zod';

export const checklistUpdateSchema = z.strictObject({
  sessions: z.number().int().min(0).max(31).optional(),
  invoiceIssued: z.boolean().optional(),
  /** As the Emissor Nacional prints it: letters, digits, dots and dashes. */
  invoiceNumber: z
    .string()
    .trim()
    .regex(/^[\w.-]{1,30}$/)
    .optional(),
  receiptIssued: z.boolean().optional(),
});
