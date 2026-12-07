import { Controller, Get, Param } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Public } from '../src/shared/presentation/auth/auth.decorators';
import { DomainError, type DomainErrorKind } from '../src/shared/domain/domain-error';
import { createTestApp, type TestApp } from './helpers/app';

@Public()
@Controller('test-domain-errors')
class ThrowingController {
  @Get(':kind')
  throw(@Param('kind') kind: DomainErrorKind): never {
    throw new DomainError(kind, 'something_wrong', { month: '2026-12' });
  }
}

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp([ThrowingController]);
});

afterAll(async () => {
  await t.app.close();
});

describe('domain errors become HTTP answers with the same body shape', () => {
  it.each([
    ['invalid', 400],
    ['unauthorized', 401],
    ['forbidden', 403],
    ['not_found', 404],
    ['conflict', 409],
    ['unprocessable', 422],
  ] as const)('%s → %i', async (kind, status) => {
    const res = await request(t.server).get(`/v1/test-domain-errors/${kind}`).expect(status);
    expect(res.body).toEqual({ statusCode: status, code: 'something_wrong', month: '2026-12' });
  });
});
