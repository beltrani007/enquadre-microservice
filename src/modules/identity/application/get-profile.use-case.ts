import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import { USER_REPOSITORY, type UserProfile, type UserRepository } from './ports/user.repository';

@Injectable()
export class GetProfile {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  async execute(userId: string): Promise<UserProfile> {
    const profile = await this.users.profile(userId);
    if (!profile) throw new DomainError('not_found', 'user_not_found');
    return profile;
  }
}
