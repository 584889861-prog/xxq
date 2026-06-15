import request from 'supertest';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROJECT_ROOT_PATH } from '../src/core/project-root.js';
import { createLocalQaApp } from '../src/local-qa-server.js';

const TEST_QUESTION_IMAGE_DIRECTORY_NAME = 'images';
const TEST_QUESTION_IMAGE_FILE_NAME = 'local-qa-question.png';
const TEST_QUESTION_IMAGE_CONTENT = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const TEST_LOCAL_QA_USERNAME = 'admin';
const TEST_LOCAL_QA_PASSWORD = 'local-qa-test-pass';
const TEST_LOCAL_QA_SESSION_SECRET = 'local-qa-test-session-secret';

describe('local QA server', () => {
  it('serves authenticated workflows without database environment variables', async () => {
    const app = await createLocalQaApp({
      password: TEST_LOCAL_QA_PASSWORD,
      sessionSecret: TEST_LOCAL_QA_SESSION_SECRET,
      username: TEST_LOCAL_QA_USERNAME,
    });
    const agent = request.agent(app);

    await agent.post('/api/auth/login')
      .send({ username: TEST_LOCAL_QA_USERNAME, password: TEST_LOCAL_QA_PASSWORD })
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
    const testQuestionImagesDir = path.join(PROJECT_ROOT_PATH, TEST_QUESTION_IMAGE_DIRECTORY_NAME);
    const testQuestionImagePath = path.join(testQuestionImagesDir, TEST_QUESTION_IMAGE_FILE_NAME);

    await mkdir(testQuestionImagesDir, { recursive: true });
    await writeFile(testQuestionImagePath, TEST_QUESTION_IMAGE_CONTENT);

    const app = await createLocalQaApp({
      password: TEST_LOCAL_QA_PASSWORD,
      sessionSecret: TEST_LOCAL_QA_SESSION_SECRET,
      username: TEST_LOCAL_QA_USERNAME,
    });

    try {
      await request(app)
        .get(`/question-images/${TEST_QUESTION_IMAGE_FILE_NAME}`)
        .expect('Content-Type', /^image\/png/u)
        .expect(200);
    } finally {
      await rm(testQuestionImagePath, { force: true });
    }
  });
});
