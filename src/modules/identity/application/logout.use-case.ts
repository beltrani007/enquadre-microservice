import { Inject, Injectable } from '@nestjs/common';
import { SESSION_REPOSITORY, type SessionRepository } from './ports/session.repository';

@Injectable()
export class Logout {
  constructor(@Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository) {}

  execute(sessionId: string): Promise<void> {
    return this.sessions.delete(sessionId);
  }
}
