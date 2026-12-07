import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../shared/presentation/auth/auth.decorators';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import { CurrentCompany, RequireCompany, type CompanyContext } from '../company/company.guard';
import {
  createPatientSchema,
  listPatientsQuerySchema,
  updatePatientSchema,
  type CreatePatientInput,
  type UpdatePatientInput,
} from './patients.schemas';
import { PatientsService } from './patients.service';

@ApiTags('patients')
@ApiSession()
@RequireCompany()
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['current', 'active', 'paused', 'archived', 'all'],
  })
  list(
    @CurrentCompany() company: CompanyContext,
    @Query(new ZodValidationPipe(listPatientsQuerySchema)) query: { status: string },
  ) {
    return this.patients.list(company.id, query.status);
  }

  @Post()
  @ApiZodBody(createPatientSchema)
  create(
    @CurrentCompany() company: CompanyContext,
    @Body(new ZodValidationPipe(createPatientSchema)) body: CreatePatientInput,
  ) {
    return this.patients.create(company.id, body);
  }

  @Patch(':id')
  @ApiZodBody(updatePatientSchema)
  update(
    @CurrentCompany() company: CompanyContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updatePatientSchema)) body: UpdatePatientInput,
  ) {
    return this.patients.update(company.id, id, body);
  }
}
