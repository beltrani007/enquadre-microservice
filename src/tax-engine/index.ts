/**
 * Pure tax engine. No NestJS, Prisma or I/O here (enforced by ESLint):
 * functions take data and return results with their calculation trail.
 */
export * from './assessment';
export * from './calendar';
export * from './deadlines';
export * from './errors';
export * from './ledger';
export * from './money';
export * from './payroll';
export * from './simples';
export * from './tables';
export * from './trail';
export * from './year-month';
export * from './version';
