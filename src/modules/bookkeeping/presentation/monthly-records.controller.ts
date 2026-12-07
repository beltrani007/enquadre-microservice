import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { ApiSession } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { MonthParamPipe } from '../../../shared/presentation/month-param.pipe';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { ListMonthlyRecords } from '../application/list-monthly-records.use-case';
import { UpdateMonthlyRecord } from '../application/update-monthly-record.use-case';
import { presentMonthlyRecord, type MonthlyRecordResponse } from './monthly-record.presenter';
import { monthlyRecordUpdateSchema, rangeSchema } from './monthly-records.schemas';

@ApiTags('monthly-records')
@ApiSession()
@RequireCompany()
@Controller('monthly-records')
export class MonthlyRecordsController {
  constructor(
    private readonly listRecords: ListMonthlyRecords,
    private readonly updateRecord: UpdateMonthlyRecord,
  ) {}

  @Get()
  @ApiQuery({ name: 'from', required: false, description: 'YYYY-MM' })
  @ApiQuery({ name: 'to', required: false, description: 'YYYY-MM' })
  async list(
    @CurrentCompany() company: CompanyContext,
    @Query(new ZodValidationPipe(rangeSchema)) query: z.infer<typeof rangeSchema>,
  ): Promise<MonthlyRecordResponse[]> {
    const months = await this.listRecords.execute(company, query.from, query.to);
    return months.map(presentMonthlyRecord);
  }

  @Put(':month')
  @ApiZodBody(monthlyRecordUpdateSchema)
  async put(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
    @Body(new ZodValidationPipe(monthlyRecordUpdateSchema))
    body: z.infer<typeof monthlyRecordUpdateSchema>,
  ): Promise<MonthlyRecordResponse> {
    return presentMonthlyRecord(await this.updateRecord.execute(company, month, body));
  }
}
