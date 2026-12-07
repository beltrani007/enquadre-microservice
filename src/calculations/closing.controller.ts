import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../shared/presentation/auth/auth.decorators';
import { MonthParamPipe } from '../shared/presentation/month-param.pipe';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../shared/presentation/company/company-context';
import { ClosingService } from './closing.service';

@ApiTags('closing')
@ApiSession()
@RequireCompany()
@Controller('closing')
export class ClosingController {
  constructor(private readonly closing: ClosingService) {}

  @Get(':month')
  get(@CurrentCompany() company: CompanyContext, @Param('month', MonthParamPipe) month: string) {
    return this.closing.get(company.id, month);
  }

  @Post(':month')
  @HttpCode(200)
  close(@CurrentCompany() company: CompanyContext, @Param('month', MonthParamPipe) month: string) {
    return this.closing.close(company.id, month);
  }
}
