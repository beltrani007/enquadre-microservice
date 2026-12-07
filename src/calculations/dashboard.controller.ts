import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../shared/presentation/auth/auth.decorators';
import { MonthParamPipe } from '../shared/presentation/month-param.pipe';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../shared/presentation/company/company-context';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@ApiSession()
@RequireCompany()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get(':month')
  get(@CurrentCompany() company: CompanyContext, @Param('month', MonthParamPipe) month: string) {
    return this.dashboard.get(company.id, month);
  }
}
