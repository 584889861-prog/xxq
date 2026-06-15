import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLocalQaApp } from '../src/local-qa-server.js';

describe('local QA server', () => {
  it('serves authenticated workflows without database environment variables', async () => {
    const app = await createLocalQaApp();
    const agent = request.agent(app);

    await agent.post('/api/auth/login')
      .send({ username: 'admin', password: 'secret-pass' })
      .expect(200);

    const currentUserResponse = await agent.get('/api/auth/me').expect(200);
    expect(currentUserResponse.body.user.username).toBe('admin');

    const configResponse = await agent.get('/api/config').expect(200);
    expect(configResponse.body.practice.totalQuestions).toBe(910);

    const healthResponse = await agent.get('/health').expect(200);
    expect(healthResponse.body.status).toBe('ok');
    expect(JSON.stringify(healthResponse.body)).not.toContain('password');
  });

  it('serves local question images from the project image directory', async () => {
    const app = await createLocalQaApp();

    await request(app)
      .get('/question-images/1677465233-b7975a58c730.png')
      .expect('Content-Type', /^image\/png/u)
      .expect(200);
  });
});
