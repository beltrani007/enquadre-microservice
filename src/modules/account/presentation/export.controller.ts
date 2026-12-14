import { Controller, Get, Inject, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiProduces, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthContext } from '../../../shared/application/auth-context';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { today } from '../../../shared/domain/time';
import { ApiSession, CurrentAuth } from '../../../shared/presentation/auth/auth.decorators';
import { ExportAccountCsv } from '../application/export-account-csv.use-case';
import { ExportAccountData, type AccountExport } from '../application/export-account-data.use-case';

const FORMATS = ['json', 'csv'] as const;

@ApiTags('account')
@ApiSession()
@Controller('export')
export class ExportController {
  constructor(
    private readonly json: ExportAccountData,
    private readonly csv: ExportAccountCsv,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** PRD RNF-07: the whole account, at any time, as a download. */
  @Get()
  @ApiQuery({ name: 'format', required: false, enum: FORMATS })
  @ApiProduces('application/json', 'application/zip')
  async download(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: Response,
    @Query('format') format = 'json',
  ): Promise<AccountExport | StreamableFile> {
    if (!(FORMATS as readonly string[]).includes(format)) {
      throw new DomainError('invalid', 'invalid_format', { allowed: FORMATS });
    }
    const name = `psienquadre-${today(this.clock.now())}`;
    if (format === 'csv') {
      const zip = await this.csv.execute(auth.userId);
      res.set({
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${name}.zip"`,
        'Cache-Control': 'no-store',
      });
      return new StreamableFile(zip);
    }
    const data = await this.json.execute(auth.userId);
    res.set({
      'Content-Disposition': `attachment; filename="${name}.json"`,
      'Cache-Control': 'no-store',
    });
    return data;
  }
}
