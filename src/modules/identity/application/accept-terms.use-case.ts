import { Inject, Injectable } from '@nestjs/common';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

/** Records the terms of use the user accepted (version and date). */
@Injectable()
export class AcceptTerms {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  execute(userId: string, version: string, acceptedAt: Date): Promise<void> {
    return this.users.acceptTerms(userId, version, acceptedAt);
  }
}
