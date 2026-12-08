import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiSession } from '../shared/presentation/auth/auth.decorators';
import { MonthParamPipe } from '../shared/presentation/month-param.pipe';
import { centsSchema, monthSchema } from '../shared/presentation/schemas';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../shared/presentation/company/company-context';
import { MonthlyRecordsService } from './monthly-records.service';

const rangeSchema = z.object({ from: monthSchema.optional(), to: monthSchema.optional() });
const putSchema = z.strictObject({
  revenueCents: centsSchema.nullable().optional(),
  proLaboreCents: centsSchema.nullable().optional(),
  otherPayrollCents: centsSchema.optional(),
  actualDasCents: centsSchema.nullable().optional(),
});

@ApiTags('monthly-records')
@ApiSession()
@RequireCompany()
@Controller('monthly-records')
export class MonthlyRecordsController {
  constructor(private readonly records: MonthlyRecordsService) {}

  @Get()
  @ApiQuery({ name: 'from', required: false, description: 'YYYY-MM' })
  @ApiQuery({ name: 'to', required: false, description: 'YYYY-MM' })
  list(
    @CurrentCompany() company: CompanyContext,
    @Query(new ZodValidationPipe(rangeSchema)) query: z.infer<typeof rangeSchema>,
  ) {
    return this.records.list(company.id, query.from, query.to);
  }

  @Put(':month')
  @ApiZodBody(putSchema)
  put(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
    @Body(new ZodValidationPipe(putSchema)) body: z.infer<typeof putSchema>,
  ) {
    return this.records.put(company.id, month, body);
  }
}
