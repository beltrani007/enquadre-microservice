export const CLOCK = Symbol('CLOCK');

/** Source of the current time, injected so tests can cross expirations. */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}
