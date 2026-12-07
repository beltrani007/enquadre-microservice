import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import architecture from '../eslint.architecture.mjs';

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [
    { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
    ...architecture,
  ],
});

/** Lints one import as if it were written in `file`; returns the rules it breaks. */
async function violations(file: string, importLine: string): Promise<string[]> {
  const [result] = await eslint.lintText(`${importLine}\nexport {};\n`, { filePath: file });
  return result!.messages.map((m) => m.ruleId ?? m.message);
}

const domain = 'src/modules/patients/domain/patient.ts';
const application = 'src/modules/patients/application/create-patient.use-case.ts';
const presentation = 'src/modules/patients/presentation/patients.controller.ts';
const infrastructure = 'src/modules/patients/infrastructure/prisma-patient.repository.ts';

describe('architecture (layers point inwards)', () => {
  it.each([
    [domain, "import { Injectable } from '@nestjs/common';"],
    [domain, "import { z } from 'zod';"],
    [domain, "import { PrismaClient } from '../../../generated/prisma/client';"],
    [domain, "import { randomBytes } from 'node:crypto';"],
    [domain, "import { CreatePatient } from '../application/create-patient.use-case';"],
    [
      domain,
      "import { PrismaPatientRepository } from '../infrastructure/prisma-patient.repository';",
    ],
    ['src/shared/domain/money.ts', "import { Injectable } from '@nestjs/common';"],
    [application, "import { BadRequestException } from '@nestjs/common';"],
    [application, "import { Test } from '@nestjs/testing';"],
    [application, "import { Prisma } from '../../../generated/prisma/client';"],
    [
      application,
      "import { PrismaPatientRepository } from '../infrastructure/prisma-patient.repository';",
    ],
    [application, "import { PatientsController } from '../presentation/patients.controller';"],
    [
      application,
      "import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';",
    ],
    [application, "import { z } from 'zod';"],
    [
      presentation,
      "import { PrismaPatientRepository } from '../infrastructure/prisma-patient.repository';",
    ],
    [presentation, "import { Prisma } from '../../../generated/prisma/client';"],
    [infrastructure, "import { PatientsController } from '../presentation/patients.controller';"],
    [
      application,
      "import { InvoicesRepository } from '../../invoices/domain/invoices.repository';",
    ],
    [
      presentation,
      "import { PrismaInvoices } from '../../invoices/infrastructure/prisma-invoices';",
    ],
    [
      infrastructure,
      "import { InvoicesController } from '../../invoices/presentation/invoices.controller';",
    ],
  ])('forbids in %s: %s', async (file, line) => {
    expect(await violations(file, line)).toContain('no-restricted-imports');
  });

  it.each([
    [domain, "import { addMonths } from '../../../tax-engine';"],
    [domain, "import { DomainError } from '../../../shared/domain/domain-error';"],
    [application, "import { Inject, Injectable } from '@nestjs/common';"],
    [application, "import { Patient } from '../domain/patient';"],
    [application, "import { CLOCK, type Clock } from '../../../shared/application/clock';"],
    [application, "import { OpenMonth } from '../../invoices/application/open-month.use-case';"],
    [presentation, "import { Controller, Get } from '@nestjs/common';"],
    [presentation, "import { CreatePatient } from '../application/create-patient.use-case';"],
    [presentation, "import { z } from 'zod';"],
    [infrastructure, "import { Injectable } from '@nestjs/common';"],
    [infrastructure, "import type { Prisma } from '../../../generated/prisma/client';"],
    [infrastructure, "import { Patient } from '../domain/patient';"],
  ])('allows in %s: %s', async (file, line) => {
    expect(await violations(file, line)).toEqual([]);
  });
});
