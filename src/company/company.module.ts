import { Module } from '@nestjs/common';
import { CompanyController } from './company.controller';
import { CompanyMonthsService } from './company-months.service';
import { CompanyGuard } from './company.guard';
import { CompanyService } from './company.service';

@Module({
  controllers: [CompanyController],
  providers: [CompanyService, CompanyGuard, CompanyMonthsService],
  exports: [CompanyService, CompanyGuard, CompanyMonthsService],
})
export class CompanyModule {}
