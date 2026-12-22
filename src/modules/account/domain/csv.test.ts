import { describe, expect, it } from 'vitest';
import { accountCsvFiles, toCsv } from './csv';
import type { AccountData } from './account-data';

describe('toCsv', () => {
  it('writes a header, CRLF lines and quotes only where needed', () => {
    const csv = toCsv(
      ['a', 'b', 'c'],
      [
        { a: 'plain', b: 'with, comma', c: 'with "quotes"' },
        { a: 'line\nbreak', b: 42, c: null },
      ],
    );

    expect(csv).toBe('a,b,c\r\nplain,"with, comma","with ""quotes"""\r\n"line\nbreak",42,\r\n');
  });

  it('keeps spreadsheets from running text as a formula', () => {
    const csv = toCsv(['x'], [{ x: '=SUM(A1)' }, { x: '+1' }, { x: '-2' }, { x: '@x' }, { x: -3 }]);
    expect(csv).toBe("x\r\n'=SUM(A1)\r\n'+1\r\n'-2\r\n'@x\r\n-3\r\n");
  });

  it('writes dates as ISO strings, booleans as words and objects as JSON', () => {
    const csv = toCsv(
      ['d', 'b', 'o'],
      [{ d: new Date('2026-12-06T12:00:00Z'), b: true, o: { k: [1, 2] } }],
    );
    expect(csv).toBe('d,b,o\r\n2026-12-06T12:00:00.000Z,true,"{""k"":[1,2]}"\r\n');
  });
});

const data: AccountData = {
  user: {
    email: 'ana@example.test',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    totpEnabled: false,
    termsVersion: '2026-12',
    termsAcceptedAt: new Date('2026-12-01T10:00:00Z'),
  },
  company: null,
  monthlyRecords: [],
  patients: [
    {
      id: 'p1',
      name: 'Ana',
      cpf: '12345678909',
      payer: { name: 'Maria', cpf: null },
      startDate: '2026-12-01',
      frequency: 'weekly',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse',
      status: 'active',
      createdAt: new Date('2026-12-02T10:00:00Z'),
      erasedAt: null,
    },
  ],
  patientMonths: [],
  obligations: [],
  auditedCalculations: [],
  sentReminders: [],
};

describe('accountCsvFiles', () => {
  it('writes one UTF-8 file with a BOM per table, header included even when empty', () => {
    const files = accountCsvFiles(data);

    expect(files.map((f) => f.name)).toEqual([
      'user.csv',
      'company.csv',
      'monthly-records.csv',
      'patients.csv',
      'patient-months.csv',
      'obligations.csv',
      'audited-calculations.csv',
      'sent-reminders.csv',
    ]);
    for (const file of files) expect(file.content.startsWith('\uFEFF')).toBe(true);
    const patients = files.find((f) => f.name === 'patients.csv')!.content;
    expect(patients).toBe(
      '\uFEFFid,name,cpf,payerName,payerCpf,startDate,frequency,sessionFeeCents,' +
        'defaultSessionsPerMonth,documentType,status,createdAt,erasedAt\r\n' +
        'p1,Ana,12345678909,Maria,,2026-12-01,weekly,20000,4,nfse,active,2026-12-02T10:00:00.000Z,\r\n',
    );
    expect(files.find((f) => f.name === 'company.csv')!.content).toMatch(/^\uFEFFtradeName,/);
  });
});
