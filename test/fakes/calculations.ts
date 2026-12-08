import type { AuditLog } from '../../src/modules/calculations/application/ports/audit-log';
import type { AuditEntry } from '../../src/modules/calculations/domain/audit';

export class RecordingAuditLog implements AuditLog {
  readonly entries: AuditEntry[] = [];

  record(entry: AuditEntry): Promise<void> {
    this.entries.push(structuredClone(entry));
    return Promise.resolve();
  }
}
