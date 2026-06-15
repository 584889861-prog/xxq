import request from 'supertest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createLocalQaApp } from '../src/local-qa-server.js';

const TEST_QUESTION_IMAGE_FILE_NAME = 'local-qa-question.png';
const TEST_QUESTION_IMAGE_CONTENT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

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
    const temporaryQuestionImagesDir = await mkdtemp(path.join(os.tmpdir(), 'xqq-local-qa-images-'));

    await writeFile(path.join(temporaryQuestionImagesDir, TEST_QUESTION_IMAGE_FILE_NAME), TEST_QUESTION_IMAGE_CONTENT);

    const app = await createLocalQaApp({ questionImagesDir: temporaryQuestionImagesDir });

    try {
      await request(app)
        .get(`/question-images/${TEST_QUESTION_IMAGE_FILE_NAME}`)
        .expect('Content-Type', /^image\/png/u)
        .expect(200);
    } finally {
      await rm(temporaryQuestionImagesDir, { force: true, recursive: true });
    }
  });
});
