import type { Clock } from '../../src/shared/application/clock';

/** Clock the tests move by hand, to cross expirations without waiting. */
export class FakeClock implements Clock {
  constructor(private current = new Date('2026-12-06T12:00:00Z')) {}

  now(): Date {
    return new Date(this.current);
  }

  set(at: Date | string): void {
    this.current = new Date(at);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
