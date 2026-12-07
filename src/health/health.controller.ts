import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../shared/presentation/auth/auth.decorators';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';

interface HealthStatus {
  status: 'ok';
}

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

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
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', reason: 'database_unavailable' });
    }
  }
}
