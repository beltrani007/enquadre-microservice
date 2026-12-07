import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiSession } from '../shared/presentation/auth/auth.decorators';
import { MonthParamPipe } from '../shared/presentation/month-param.pipe';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../shared/presentation/company/company-context';
import { InvoicesService } from './invoices.service';

const updateSchema = z.strictObject({
  sessions: z.number().int().min(0).max(31).optional(),
  invoiceIssued: z.boolean().optional(),
  receiptIssued: z.boolean().optional(),
});

@ApiTags('invoices')
@ApiSession()
@RequireCompany()
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get(':month')
  checklist(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ) {
    return this.invoices.checklist(company.id, month);
  }

  @Patch(':month/:patientId')
  @ApiZodBody(updateSchema)
  update(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Body(new ZodValidationPipe(updateSchema)) body: z.infer<typeof updateSchema>,
  ) {
    return this.invoices.update(company.id, month, patientId, body);
  }
}
