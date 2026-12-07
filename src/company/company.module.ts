import { Module } from '@nestjs/common';
import { CompanyController } from './company.controller';
import { CompanyGuard } from './company.guard';
import { CompanyService } from './company.service';

@Module({
  controllers: [CompanyController],
  providers: [CompanyService, CompanyGuard],
  exports: [CompanyService, CompanyGuard],
})
export class CompanyModule {}
