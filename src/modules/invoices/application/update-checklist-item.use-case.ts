import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { DomainError } from '../../../shared/domain/domain-error';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import { addMonths, type YearMonth } from '../../../tax-engine';
import { ListPatients } from '../../patients/application/list-patients.use-case';
import { checklistItem, type ChecklistItem } from '../domain/checklist';
import { checklistChanges, type ChecklistPatch } from '../domain/patient-month';
import { MONTH_LOCK, type MonthLock } from './ports/month-lock';
import {
  PATIENT_MONTH_REPOSITORY,
  type PatientMonthRepository,
} from './ports/patient-month.repository';
import { OpenPatientMonth } from './open-patient-month.use-case';

/** Edits the sessions of a patient in a month or ticks their documents. */
@Injectable()
export class UpdateChecklistItem {
  constructor(
    @Inject(PATIENT_MONTH_REPOSITORY) private readonly rows: PatientMonthRepository,
    @Inject(MONTH_LOCK) private readonly lock: MonthLock,
    private readonly open: OpenPatientMonth,
    private readonly patients: ListPatients,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(
    company: CompanyRef,
    month: YearMonth,
    patientId: string,
    patch: ChecklistPatch,
  ): Promise<ChecklistItem> {
    const now = this.clock.now();
    assertMonthInRange(month, company.activityStartMonth, addMonths(currentMonth(now), 1));
    // The forecast of a closed month is frozen, so its checklist is read-only.
    if (await this.lock.isClosed(company.id, month)) {
      throw new DomainError('conflict', 'month_closed');
    }
    await this.open.execute(company.id, month);
    const [row, patients] = await Promise.all([
      this.rows.find(company.id, patientId, month),
      this.patients.execute(company.id, 'all'),
    ]);
    const patient = patients.find((p) => p.id === patientId);
    if (!row || !patient) throw new DomainError('not_found', 'patient_month_not_found');

    const changes = checklistChanges(patient.documentType, patch, now);
    const updated = await this.rows.update(patientId, month, changes);
    return checklistItem(updated, patient);
  }
}
