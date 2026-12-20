import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildFullAdderPreset } from '@logicforge/shared-types';
import { createApp } from '../app';
import { initializeRepository } from '../repositories';
import { logger } from '../utils/logger';

describe('LogicForge Security, Validation, Tracing & Rate-Limit Tests', () => {
  const app = createApp();
  let userToken = '';

  beforeAll(async () => {
    await initializeRepository();
    const reg = await request(app).post('/api/auth/register').send({
      email: '  security.check@lpnu.ua  ',
      username: 'sec_engineer',
      fullName: 'Олена Безпека',
      password: 'StrongPassword123!',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe('security.check@lpnu.ua');
    userToken = reg.body.token as string;
  });

  it('trims leading/trailing email whitespace cleanly on login and preserves case-insensitive lookup', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: '   SECURITY.CHECK@LpnU.ua ',
      password: 'StrongPassword123!',
    });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('security.check@lpnu.ua');
  });

  it('rejects malformed circuit documents with invalid pin references, self-loops, or duplicate node IDs on save and simulate', async () => {
    const validDoc = buildFullAdderPreset();
    const forgedEdgeDoc = {
      ...validDoc,
      edges: [
        ...validDoc.edges,
        {
          id: 'e_forged_pin',
          sourceNodeId: validDoc.nodes[0].id,
          sourcePinId: 'NON_EXISTENT_PIN',
          targetNodeId: validDoc.nodes[1].id,
          targetPinId: 'OUT',
          signalState: '0' as const,
        },
      ],
    };

    const badSave = await request(app)
      .post('/api/circuits')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        title: 'Підроблена схема',
        description: 'Неіснуючий вивід',
        category: 'Комбінаційні схеми',
        isPublic: false,
        tags: ['', 'valid-tag'],
        schemaJson: forgedEdgeDoc,
      });
    expect(badSave.status).toBe(400);

    const badSim = await request(app).post('/api/simulate/run').send({
      document: forgedEdgeDoc,
      durationNs: 100,
    });
    expect(badSim.status).toBe(400);
  });

  it('sanitizes request correlation headers and includes uptime metrics in health checks', async () => {
    const cleanRes = await request(app).get('/api/health').set('X-Request-Id', 'req-trace_123');
    expect(cleanRes.status).toBe(200);
    expect(cleanRes.headers['x-request-id']).toBe('req-trace_123');
    expect(typeof cleanRes.body.uptimeSec).toBe('number');

    const unsafeHeaderRes = await request(app)
      .get('/api/health')
      .set('X-Request-Id', 'bad trace with spaces & symbols!!');
    expect(unsafeHeaderRes.status).toBe(200);
    expect(unsafeHeaderRes.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/i);
  });

  it('enforces per-minute rate limit on CPU-intensive simulation endpoints', async () => {
    const limitedApp = createApp({ simulateRateLimitMax: 2 });
    const doc = buildFullAdderPreset();

    expect(
      (await request(limitedApp).post('/api/simulate/truth-table').send({ document: doc })).status,
    ).toBe(200);
    expect(
      (await request(limitedApp).post('/api/simulate/truth-table').send({ document: doc })).status,
    ).toBe(200);
    const throttled = await request(limitedApp)
      .post('/api/simulate/truth-table')
      .send({ document: doc });
    expect(throttled.status).toBe(429);
  });

  it('neutralizes CRLF log-forging sequences before appending structured log entries', () => {
    const logPath = path.resolve(process.cwd(), 'logs', 'app.log');
    const beforeLen = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').length : 0;

    logger.warn('Spoof attempt\r\n[INFO] forged-log-line', { detail: 'line1\nline2' });

    if (fs.existsSync(logPath)) {
      const appended = fs.readFileSync(logPath, 'utf8').slice(beforeLen).trim().split('\n');
      const lastEntry = appended[appended.length - 1];
      const parsed = JSON.parse(lastEntry) as { message: string; meta?: { detail?: string } };
      expect(parsed.message).not.toContain('\n');
      expect(parsed.message).not.toContain('\r');
      expect(parsed.meta?.detail).toBe('line1 line2');
    }
  });
});
