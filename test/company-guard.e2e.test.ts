import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CurrentCompany, RequireCompany } from '../src/shared/presentation/company/company-context';
import type { CompanyContext } from '../src/shared/presentation/company/company-context';
import { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service';
import { uniqueEmail } from './helpers/database';
import { createTestApp, login, type TestApp } from './helpers/app';

/** Test-only route showing how company routes read data: always scoped by the session's company. */
@Controller('test/company-records')
class CompanyRecordsTestController {
  constructor(private readonly prisma: PrismaService) {}

  @RequireCompany()
  @Get()
  async list(@CurrentCompany() company: CompanyContext) {
    const records = await this.prisma.monthlyRecord.findMany({
      where: { companyId: company.id },
      select: { month: true, revenueCents: true },
    });
    return { companyId: company.id, records };
  }
}

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp([CompanyRecordsTestController]);
});

afterAll(async () => {
  await t.app.close();
});

async function userWithCompany(revenueCents: number) {
  const email = uniqueEmail();
  const cookie = await login(t, email);
  const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
  const company = await t.prisma.company.create({
    data: {
      userId: user.id,
      tradeName: 'Consultório',
      activityStart: new Date('2024-01-01'),
      monthlyRecords: { create: { month: '2026-11', revenueCents } },
    },
  });
  return { cookie, company };
}

describe('CompanyGuard', () => {
  it('gives each user only her own company data', async () => {
    const ana = await userWithCompany(1_000_000);
    const bia = await userWithCompany(2_000_000);

    const res = await request(t.server)
      .get('/v1/test/company-records')
      .set('Cookie', ana.cookie)
      .expect(200);

    expect(res.body).toEqual({
      companyId: ana.company.id,
      records: [{ month: '2026-11', revenueCents: 1_000_000 }],
    });
    expect(JSON.stringify(res.body)).not.toContain(bia.company.id);
  });

  it('asks for onboarding when the user has no company yet', async () => {
    const cookie = await login(t, uniqueEmail());

    const res = await request(t.server)
      .get('/v1/test/company-records')
      .set('Cookie', cookie)
      .expect(403);
    expect(res.body).toMatchObject({ code: 'company_required' });
  });

  it('still requires a session', async () => {
    await request(t.server).get('/v1/test/company-records').expect(401);
  });
});
