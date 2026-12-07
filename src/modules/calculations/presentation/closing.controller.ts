import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { MonthParamPipe } from '../../../shared/presentation/month-param.pipe';
import { CloseMonth } from '../application/close-month.use-case';
import { GetClosing } from '../application/get-closing.use-case';
import { presentClosing, type ClosingResponse } from './calculation.presenters';

@ApiTags('closing')
@ApiSession()
@RequireCompany()
@Controller('closing')
export class ClosingController {
  constructor(
    private readonly getClosing: GetClosing,
    private readonly closeMonth: CloseMonth,
  ) {}

  @Get(':month')
  async get(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ): Promise<ClosingResponse> {
    return presentClosing(await this.getClosing.execute(company, month));
  }

  @Post(':month')
  @HttpCode(200)
  async close(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ): Promise<ClosingResponse> {
    return presentClosing(await this.closeMonth.execute(company, month));
  }
}
