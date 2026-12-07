import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { MonthParamPipe } from '../../../shared/presentation/month-param.pipe';
import { GetDashboard } from '../application/get-dashboard.use-case';
import { presentDashboard, type DashboardResponse } from './calculation.presenters';

@ApiTags('dashboard')
@ApiSession()
@RequireCompany()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: GetDashboard) {}

  @Get(':month')
  async get(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ): Promise<DashboardResponse> {
    return presentDashboard(await this.dashboard.execute(company, month));
  }
}
