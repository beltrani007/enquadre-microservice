import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from './auth/auth.decorators';
import { NoRateLimit } from './rate-limit/rate-limit.decorators';
import { DATABASE_PROBE, type DatabaseProbe } from '../application/database-probe';

interface HealthStatus {
  status: 'ok';
}

@ApiTags('health')
@Public()
@NoRateLimit()
@Controller('health')
export class HealthController {
  constructor(@Inject(DATABASE_PROBE) private readonly probe: DatabaseProbe) {}

  /**
   * Deliberately does not touch the database: the uptime monitor that keeps the
   * API awake calls this every few minutes, and querying on every call would
   * keep Neon from suspending and burn the free compute hours.
   */
  @Get()
  @ApiOperation({ summary: 'The API is up' })
  liveness(): HealthStatus {
    return { status: 'ok' };
  }

  @Get('db')
  @ApiOperation({ summary: 'The API can reach the database' })
  async database(): Promise<HealthStatus> {
    try {
      await this.probe.ping();
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', reason: 'database_unavailable' });
    }
  }
}
