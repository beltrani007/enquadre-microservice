import { Inject, Injectable } from '@nestjs/common';
import { USER_REPOSITORY, type UserRepository } from './ports/user.repository';

/** The addresses users sign in with, where reminders go, by user id. */
@Injectable()
export class GetUserEmails {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  async execute(userIds: readonly string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const found = await this.users.findEmails(userIds);
    return new Map(found.map((u) => [u.id, u.email]));
  }
}
