import { z } from 'zod';

export const checklistUpdateSchema = z.strictObject({
  sessions: z.number().int().min(0).max(31).optional(),
  invoiceIssued: z.boolean().optional(),
  receiptIssued: z.boolean().optional(),
});
