import type { UnitOfWork } from '../../src/shared/application/unit-of-work';

/** Runs the work inline and counts the units, so tests can see what was grouped. */
export class InlineUnitOfWork implements UnitOfWork {
  runs = 0;

  run<T>(work: () => Promise<T>): Promise<T> {
    this.runs += 1;
    return work();
  }
}
