import { Controller, Delete, Get, Param, Put, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { DomainError } from '../../../shared/domain/domain-error';
import { ApiSession } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { MonthParamPipe } from '../../../shared/presentation/month-param.pipe';
import { SetObligationStatus } from '../application/set-obligation-status.use-case';
import { ViewAnnualDeadlines } from '../application/view-annual-deadlines.use-case';
import { ViewMonthDeadlines } from '../application/view-month-deadlines.use-case';
import {
  presentAnnualDeadlines,
  presentDeadline,
  presentMonthDeadlines,
  type DeadlineResponse,
} from './deadline.presenter';

function parseYear(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d{4}$/.test(value)) throw new DomainError('invalid', 'invalid_year');
  return Number(value);
}

@ApiTags('deadlines')
@ApiSession()
@RequireCompany()
@Controller('deadlines')
export class DeadlinesController {
  constructor(
    private readonly month: ViewMonthDeadlines,
    private readonly annual: ViewAnnualDeadlines,
    private readonly status: SetObligationStatus,
  ) {}

  /** Declared before `:month`, which would otherwise take `annual`. */
  @Get('annual')
  @ApiQuery({ name: 'year', required: false, description: 'YYYY; this year by default' })
  async listAnnual(@CurrentCompany() company: CompanyContext, @Query('year') year?: string) {
    return presentAnnualDeadlines(await this.annual.execute(company, parseYear(year)));
  }

  @Get(':month')
  async listMonth(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ) {
    return presentMonthDeadlines(await this.month.execute(company, month));
  }

  @Put(':type/:reference/done')
  async markDone(
    @CurrentCompany() company: CompanyContext,
    @Param('type') type: string,
    @Param('reference') reference: string,
  ): Promise<DeadlineResponse> {
    return presentDeadline(await this.status.execute(company, type, reference, true));
  }

  @Delete(':type/:reference/done')
  async undo(
    @CurrentCompany() company: CompanyContext,
    @Param('type') type: string,
    @Param('reference') reference: string,
  ): Promise<DeadlineResponse> {
    return presentDeadline(await this.status.execute(company, type, reference, false));
  }
}
