import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiSession } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { ListPatients } from '../application/list-patients.use-case';
import { RegisterPatient } from '../application/register-patient.use-case';
import { UpdatePatient } from '../application/update-patient.use-case';
import type { PatientFilter } from '../domain/patient';
import { presentPatient, type PatientResponse } from './patient.presenter';
import {
  createPatientSchema,
  listPatientsQuerySchema,
  updatePatientSchema,
  type CreatePatientInput,
  type UpdatePatientInput,
} from './patients.schemas';

@ApiTags('patients')
@ApiSession()
@RequireCompany()
@Controller('patients')
export class PatientsController {
  constructor(
    private readonly listPatients: ListPatients,
    private readonly registerPatient: RegisterPatient,
    private readonly updatePatient: UpdatePatient,
  ) {}

  @Get()
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['current', 'active', 'paused', 'archived', 'all'],
  })
  async list(
    @CurrentCompany() company: CompanyContext,
    @Query(new ZodValidationPipe(listPatientsQuerySchema)) query: { status: PatientFilter },
  ): Promise<PatientResponse[]> {
    return (await this.listPatients.execute(company.id, query.status)).map(presentPatient);
  }

  @Post()
  @ApiZodBody(createPatientSchema)
  async create(
    @CurrentCompany() company: CompanyContext,
    @Body(new ZodValidationPipe(createPatientSchema)) body: CreatePatientInput,
  ): Promise<PatientResponse> {
    return presentPatient(await this.registerPatient.execute(company.id, body));
  }

  @Patch(':id')
  @ApiZodBody(updatePatientSchema)
  async update(
    @CurrentCompany() company: CompanyContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updatePatientSchema)) body: UpdatePatientInput,
  ): Promise<PatientResponse> {
    return presentPatient(await this.updatePatient.execute(company.id, id, body));
  }
}
