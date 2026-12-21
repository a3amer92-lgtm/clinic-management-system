import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Controller, Get, Post, Body, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';

class EchoDto { @IsString() name!: string; }

@Controller('probe')
class ProbeController {
  @Get('boom') boom() { throw new Error('postgresql://user:pw@host/db failed: SELECT 1'); }
  @Post('echo') echo(@Body() dto: EchoDto) { return { name: dto.name }; }
}
@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('app (e2e, real pipeline)', () => {
  let app: INestApplication;
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'silent';
    process.env.CORS_ORIGINS = 'https://app.example';
    // Import after env is set: ConfigModule.forRoot reads process.env when AppModule is evaluated.
    const { AppModule } = await import('../src/app.module.js');
    const { setupApp } = await import('../src/setup-app.js');
    const mod = await Test.createTestingModule({ imports: [AppModule, ProbeModule] }).compile();
    app = mod.createNestApplication();
    setupApp(app);
    await app.init();
  });
  after(async () => { await app.close(); });

  it('GET /health -> 200 ok and sets a request id and security headers', async () => {
    const r = await request(app.getHttpServer()).get('/health').expect(200);
    assert.equal(r.body.status, 'ok');
    assert.ok(r.headers['x-request-id']);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['x-powered-by'], undefined);
  });

  it('serves Swagger UI and the OpenAPI document outside production', async () => {
    await request(app.getHttpServer()).get('/docs').redirects(1).expect(200);
    const j = await request(app.getHttpServer()).get('/docs-json').expect(200);
    assert.ok(j.body.paths['/health']);
  });

  it('rejects unknown and invalid body fields (whitelist + forbid)', async () => {
    const r = await request(app.getHttpServer()).post('/probe/echo').send({ name: 'a', extra: 1 }).expect(400);
    assert.equal(r.statusCode, 400);
    await request(app.getHttpServer()).post('/probe/echo').send({ name: 5 }).expect(400);
    await request(app.getHttpServer()).post('/probe/echo').send({ name: 'ok' }).expect(201);
  });

  it('never leaks internals of an unexpected error', async () => {
    const r = await request(app.getHttpServer()).get('/probe/boom').expect(500);
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes('postgresql://'));
    assert.ok(!text.includes('SELECT'));
    assert.equal(r.body.message, 'Internal server error');
  });

  it('allows only the configured CORS origin', async () => {
    const ok = await request(app.getHttpServer()).get('/health').set('Origin', 'https://app.example');
    assert.equal(ok.headers['access-control-allow-origin'], 'https://app.example');
    const bad = await request(app.getHttpServer()).get('/health').set('Origin', 'https://evil.example');
    assert.equal(bad.headers['access-control-allow-origin'], undefined);
  });
});
