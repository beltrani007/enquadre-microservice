import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { ApiSession } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { MonthParamPipe } from '../../../shared/presentation/month-param.pipe';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { GetProLabore } from '../application/get-pro-labore.use-case';
import { PayProLabore } from '../application/pay-pro-labore.use-case';
import { presentProLabore, type ProLaboreResponse } from './calculation.presenters';
import { paymentSchema } from './pro-labore.schemas';

@ApiTags('pro-labore')
@ApiSession()
@RequireCompany()
@Controller('pro-labore')
export class ProLaboreController {
  constructor(
    private readonly getProLabore: GetProLabore,
    private readonly payProLabore: PayProLabore,
  ) {}

  @Get(':month')
  async get(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ): Promise<ProLaboreResponse> {
    return presentProLabore(await this.getProLabore.execute(company, month));
  }

  @Post(':month/payment')
  @HttpCode(200)
  @ApiZodBody(paymentSchema)
  async pay(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
    @Body(new ZodValidationPipe(paymentSchema)) body: z.infer<typeof paymentSchema>,
  ): Promise<ProLaboreResponse> {
    return presentProLabore(await this.payProLabore.execute(company, month, body.amountCents));
  }
}
