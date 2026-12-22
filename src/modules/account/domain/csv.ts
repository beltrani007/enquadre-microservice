import type { AccountData } from './account-data';

type Cell = string | number | boolean | Date | null | undefined | object;

/** Characters that make spreadsheets read a text cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: Cell): string {
  if (value === null || value === undefined) return '';
  let text: string;
  if (value instanceof Date) text = value.toISOString();
  else if (typeof value === 'object') text = JSON.stringify(value);
  else if (typeof value === 'string') text = FORMULA_START.test(value) ? `'${value}` : value;
  else text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180 CSV with a header line and CRLF line endings. */
export function toCsv(columns: readonly string[], rows: readonly Record<string, Cell>[]): string {
  const lines = [
    columns.join(','),
    ...rows.map((row) => columns.map((c) => cell(row[c])).join(',')),
  ];
  return lines.map((line) => `${line}\r\n`).join('');
}

export interface ExportFile {
  name: string;
  content: string;
}

/** Excel reads the accents right only with a byte order mark. */
const BOM = '\uFEFF';

const TABLES: { name: string; columns: string[]; rows: (data: AccountData) => object[] }[] = [
  {
    name: 'user.csv',
    columns: ['email', 'createdAt', 'totpEnabled', 'termsVersion', 'termsAcceptedAt'],
    rows: (d) => [d.user],
  },
  {
    name: 'company.csv',
    columns: [
      'tradeName',
      'activityStart',
      'createdAt',
      'factorRTarget',
      'includeCppInPayroll',
      'proLaboreDay',
      'invoiceMode',
      'invoiceDay',
      'irrfDependents',
      'emailReminders',
    ],
    rows: (d) => (d.company ? [d.company] : []),
  },
  {
    name: 'monthly-records.csv',
    columns: [
      'month',
      'revenueCents',
      'revenueSource',
      'proLaboreCents',
      'proLaborePaidAt',
      'otherPayrollCents',
      'actualDasCents',
      'closedAt',
    ],
    rows: (d) => d.monthlyRecords,
  },
  {
    name: 'patients.csv',
    columns: [
      'id',
      'name',
      'cpf',
      'payerName',
      'payerCpf',
      'startDate',
      'frequency',
      'sessionFeeCents',
      'defaultSessionsPerMonth',
      'documentType',
      'status',
      'createdAt',
      'erasedAt',
    ],
    rows: (d) =>
      d.patients.map(({ payer, ...patient }) => ({
        ...patient,
        payerName: payer?.name ?? null,
        payerCpf: payer?.cpf ?? null,
      })),
  },
  {
    name: 'patient-months.csv',
    columns: [
      'patientId',
      'month',
      'sessions',
      'sessionFeeCents',
      'invoiceIssuedAt',
      'invoiceNumber',
      'receiptIssuedAt',
    ],
    rows: (d) => d.patientMonths,
  },
  {
    name: 'obligations.csv',
    columns: ['type', 'reference', 'dueDate', 'doneAt'],
    rows: (d) => d.obligations,
  },
  {
    name: 'audited-calculations.csv',
    columns: ['id', 'month', 'inputs', 'taxTableIds', 'result', 'engineVersion', 'createdAt'],
    rows: (d) => d.auditedCalculations,
  },
  {
    name: 'sent-reminders.csv',
    columns: ['type', 'reference', 'moment', 'channel', 'sentAt'],
    rows: (d) => d.sentReminders,
  },
];

/** One CSV file per table of the account, header included even when it is empty. */
export function accountCsvFiles(data: AccountData): ExportFile[] {
  return TABLES.map((table) => ({
    name: table.name,
    content: BOM + toCsv(table.columns, table.rows(data) as Record<string, Cell>[]),
  }));
}
