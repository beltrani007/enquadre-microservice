import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../shared/presentation/auth/auth.decorators';
import { MonthParamPipe } from '../shared/presentation/month-param.pipe';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../shared/presentation/company/company-context';
import { z } from 'zod';
import { centsSchema } from '../shared/presentation/schemas';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import { ProLaboreService } from './pro-labore.service';

const paymentSchema = z.strictObject({
  /** Defaults to the minimum pró-labore of the month. */
  amountCents: centsSchema.optional(),
});

@ApiTags('pro-labore')
@ApiSession()
@RequireCompany()
@Controller('pro-labore')
export class ProLaboreController {
  constructor(private readonly proLabore: ProLaboreService) {}

  @Get(':month')
  get(@CurrentCompany() company: CompanyContext, @Param('month', MonthParamPipe) month: string) {
    return this.proLabore.get(company.id, month);
  }

  @Post(':month/payment')
  @HttpCode(200)
  @ApiZodBody(paymentSchema)
  pay(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
    @Body(new ZodValidationPipe(paymentSchema)) body: z.infer<typeof paymentSchema>,
  ) {
    return this.proLabore.pay(company.id, month, body.amountCents);
  }
}
