import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../shared/presentation/auth/auth.decorators';
import {
  SendDailyReminders,
  type DailyRemindersResult,
} from '../application/send-daily-reminders.use-case';
import { JOB_SECRET_HEADER, JobSecretGuard } from './job-secret.guard';

/** Jobs the scheduler (GitHub Actions) calls; no user session, only the shared secret. */
@ApiTags('internal')
@ApiHeader({ name: JOB_SECRET_HEADER, required: true })
@Public()
@UseGuards(JobSecretGuard)
@Controller('internal/jobs')
export class JobsController {
  constructor(private readonly reminders: SendDailyReminders) {}

  @Post('reminders')
  @HttpCode(200)
  sendReminders(): Promise<DailyRemindersResult> {
    return this.reminders.execute();
  }
}
