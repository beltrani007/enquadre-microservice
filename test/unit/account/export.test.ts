import { describe, expect, it } from 'vitest';
import { ExportAccountCsv } from '../../../src/modules/account/application/export-account-csv.use-case';
import { ExportAccountData } from '../../../src/modules/account/application/export-account-data.use-case';
import type { ArchiveWriter } from '../../../src/modules/account/application/ports/archive-writer';
import type { AccountDataReader } from '../../../src/modules/account/application/ports/account-data.reader';
import type { AccountData } from '../../../src/modules/account/domain/account-data';
import { FakeClock } from '../../fakes/fake-clock';

const data: AccountData = {
  user: {
    email: 'ana@example.test',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    totpEnabled: true,
    termsVersion: '2026-12',
    termsAcceptedAt: new Date('2026-12-01T10:00:00Z'),
  },
  company: null,
  monthlyRecords: [],
  patients: [],
  patientMonths: [],
  obligations: [],
  auditedCalculations: [],
  sentReminders: [],
};

class FakeReader implements AccountDataReader {
  read(userId: string): Promise<AccountData | null> {
    return Promise.resolve(userId === 'user-1' ? structuredClone(data) : null);
  }
}

/** Keeps the files instead of compressing them. */
class RecordingArchive implements ArchiveWriter {
  files: { name: string; content: string }[] = [];

  zip(files: { name: string; content: string }[]): Uint8Array {
    this.files = files;
    return new Uint8Array([1, 2, 3]);
  }
}

function exporter() {
  const archive = new RecordingArchive();
  const json = new ExportAccountData(new FakeReader(), new FakeClock());
  return { archive, json, csv: new ExportAccountCsv(json, archive) };
}

describe('ExportAccountData', () => {
  it('returns the account data with the time of the export', async () => {
    const exported = await exporter().json.execute('user-1');
    expect(exported).toEqual({ exportedAt: new Date('2026-12-06T12:00:00Z'), ...data });
  });

  it('refuses a user that no longer exists', async () => {
    await expect(exporter().json.execute('gone')).rejects.toMatchObject({
      kind: 'not_found',
      code: 'user_not_found',
    });
  });
});

describe('ExportAccountCsv', () => {
  it('zips one CSV file per table', async () => {
    const e = exporter();

    const zip = await e.csv.execute('user-1');

    expect(zip).toEqual(new Uint8Array([1, 2, 3]));
    expect(e.archive.files).toHaveLength(8);
    expect(e.archive.files[0]!.content).toContain('ana@example.test');
  });
});
