import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

describe('health and OpenAPI', () => {
  let app: INestApplication;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health answers without touching the database', async () => {
    const res = await request(server).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /health/db queries the database', async () => {
    const res = await request(server).get('/health/db').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('publishes the OpenAPI contract at /v1/openapi.json', async () => {
    const res = await request(server).get('/v1/openapi.json').expect(200);
    const contract = res.body as { info: { title: string }; paths: Record<string, unknown> };
    expect(contract.info.title).toBe('PSIEnquadre API');
    expect(Object.keys(contract.paths)).toEqual(expect.arrayContaining(['/health', '/health/db']));
  });
});
