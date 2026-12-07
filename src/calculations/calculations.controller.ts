import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiSession } from '../auth/auth.decorators';
import { MonthParamPipe } from '../common/month-param.pipe';
import { centsSchema } from '../common/schemas';
import { ApiZodBody, ZodValidationPipe } from '../common/zod';
import { CurrentCompany, RequireCompany, type CompanyContext } from '../company/company.guard';
import { ClosingService } from './closing.service';
import { DashboardService } from './dashboard.service';
import { ProLaboreService } from './pro-labore.service';

const paymentSchema = z.strictObject({
  /** Defaults to the minimum pró-labore of the month. */
  amountCents: centsSchema.optional(),
});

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
