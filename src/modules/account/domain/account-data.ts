import type { IsoDate, YearMonth } from '../../../tax-engine';

/**
 * Everything the account holds, as the user downloads it (PRD RNF-07). Secrets
 * stay out: TOTP secret, recovery codes, sessions and the calendar token.
 */
export interface AccountData {
  user: {
    email: string;
    createdAt: Date;
    totpEnabled: boolean;
    termsVersion: string | null;
    termsAcceptedAt: Date | null;
  };
  company: {
    tradeName: string;
    activityStart: IsoDate;
    createdAt: Date;
    factorRTarget: number;
    includeCppInPayroll: boolean;
    proLaboreDay: number;
    invoiceMode: string;
    invoiceDay: number | null;
    irrfDependents: number;
    emailReminders: boolean;
  } | null;
  monthlyRecords: {
    month: YearMonth;
    revenueCents: number | null;
    revenueSource: string;
    proLaboreCents: number | null;
    proLaborePaidAt: Date | null;
    otherPayrollCents: number;
    actualDasCents: number | null;
    closedAt: Date | null;
  }[];
  /**
   * Names, CPFs and payers decrypted: the file is the user's own copy, and how
   * she answers a patient's request for their data (LGPD, art. 18, II and V).
   */
  patients: {
    id: string;
    name: string;
    cpf: string | null;
    payer: { name: string; cpf: string | null } | null;
    startDate: IsoDate | null;
    frequency: string | null;
    sessionFeeCents: number;
    defaultSessionsPerMonth: number;
    documentType: string;
    status: string;
    createdAt: Date;
    erasedAt: Date | null;
  }[];
  patientMonths: {
    patientId: string;
    month: YearMonth;
    sessions: number;
    sessionFeeCents: number;
    invoiceIssuedAt: Date | null;
    invoiceNumber: string | null;
    receiptIssuedAt: Date | null;
  }[];
  obligations: { type: string; reference: string; dueDate: IsoDate; doneAt: Date }[];
  auditedCalculations: {
    id: string;
    month: YearMonth;
    inputs: unknown;
    taxTableIds: string[];
    result: unknown;
    engineVersion: string;
    createdAt: Date;
  }[];
  sentReminders: {
    type: string;
    reference: string;
    moment: string;
    channel: string;
    sentAt: Date;
  }[];
}

export interface AccountExport extends AccountData {
  exportedAt: Date;
}
