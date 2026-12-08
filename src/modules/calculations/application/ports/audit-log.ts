import type { AuditEntry } from '../../domain/audit';

export const AUDIT_LOG = Symbol('AUDIT_LOG');

/** Append-only log of the calculations behind each payment (PRD RNF-02). */
export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
}
