import { DomainError } from '../../../shared/domain/domain-error';
import { nicknameProblem } from './nickname';

export type DocumentType = 'nfse' | 'nfse_receipt';
export type PatientStatus = 'active' | 'paused' | 'archived';
export type PatientFilter = 'current' | 'active' | 'paused' | 'archived' | 'all';

/** Identified only by a nickname: no CPF, full name or clinical data (PRD RF-09). */
export interface Patient {
  id: string;
  companyId: string;
  nickname: string;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  documentType: DocumentType;
  status: PatientStatus;
}

const FILTERS: Record<PatientFilter, readonly PatientStatus[] | undefined> = {
  current: ['active', 'paused'],
  active: ['active'],
  paused: ['paused'],
  archived: ['archived'],
  all: undefined,
};

/** Statuses a filter shows; undefined shows every patient. */
export function statusesFor(filter: PatientFilter): readonly PatientStatus[] | undefined {
  return FILTERS[filter];
}

/** The nickname as stored: trimmed, and refused when it looks like a CPF or an e-mail. */
export function checkNickname(raw: string): string {
  const problem = nicknameProblem(raw);
  if (problem) throw new DomainError('invalid', 'invalid_nickname', { problem });
  return raw.trim();
}

export function byNickname(a: Patient, b: Patient): number {
  return a.nickname.localeCompare(b.nickname, 'pt-BR');
}
