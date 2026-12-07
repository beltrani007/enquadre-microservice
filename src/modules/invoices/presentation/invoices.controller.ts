import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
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
import { UpdateChecklistItem } from '../application/update-checklist-item.use-case';
import { ViewInvoiceChecklist } from '../application/view-invoice-checklist.use-case';
import {
  presentChecklist,
  presentChecklistItem,
  type ChecklistItemResponse,
  type ChecklistResponse,
} from './checklist.presenter';
import { checklistUpdateSchema } from './invoices.schemas';

@ApiTags('invoices')
@ApiSession()
@RequireCompany()
@Controller('invoices')
export class InvoicesController {
  constructor(
    private readonly viewChecklist: ViewInvoiceChecklist,
    private readonly updateItem: UpdateChecklistItem,
  ) {}

  @Get(':month')
  async checklist(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
  ): Promise<ChecklistResponse> {
    return presentChecklist(await this.viewChecklist.execute(company, month));
  }

  @Patch(':month/:patientId')
  @ApiZodBody(checklistUpdateSchema)
  async update(
    @CurrentCompany() company: CompanyContext,
    @Param('month', MonthParamPipe) month: string,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Body(new ZodValidationPipe(checklistUpdateSchema)) body: z.infer<typeof checklistUpdateSchema>,
  ): Promise<ChecklistItemResponse> {
    return presentChecklistItem(await this.updateItem.execute(company, month, patientId, body));
  }
}
