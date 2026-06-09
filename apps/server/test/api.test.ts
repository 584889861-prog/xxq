import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createMemoryRepository } from '../src/db/memory-repository.js';
import type { Question } from '../src/core/types.js';

const TEST_QUESTIONS: Question[] = [
  {
    questionNumber: 1,
    type: '单选',
    question: '以下关于 IPSec 的描述，正确的是哪项?',
    questionHtml: '以下关于 IPSec 的描述，正确的是哪项?',
    options: [
      { key: 'A', text: '错误选项', html: '错误选项', isReference: false },
      { key: 'B', text: '正确选项', html: '正确选项', isReference: true }
    ],
    referenceAnswer: 'B',
    answerText: '参考答案：B',
    answerHtml: '',
    explanation: 'IPSec 提供加密隧道能力。',
    explanationHtml: '',
    answerConstraint: null,
    images: []
  },
  {
    questionNumber: 2,
    type: '多选',
    question: '以下哪些属于认证协议?',
    questionHtml: '以下哪些属于认证协议?',
    options: [
      { key: 'A', text: 'RADIUS', html: 'RADIUS', isReference: true },
      { key: 'B', text: 'LDAP', html: 'LDAP', isReference: true },
      { key: 'C', text: 'HTTP Flood', html: 'HTTP Flood', isReference: false }
    ],
    referenceAnswer: 'A，B',
    answerText: '参考答案：A，B',
    answerHtml: '',
    explanation: 'RADIUS 和 LDAP 可用于身份认证。',
    explanationHtml: '',
    answerConstraint: null,
    images: []
  }
];

describe('api', () => {
  let repository: Awaited<ReturnType<typeof createMemoryRepository>>;

  beforeEach(async () => {
    repository = await createMemoryRepository({
      username: 'admin',
      password: 'secret-pass',
      questions: TEST_QUESTIONS
    });
  });

  it('requires login before accessing protected resources', async () => {
    const app = createApp({ repository, sessionSecret: 'test-session-secret' });

    await request(app).get('/api/auth/me').expect(401);

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'secret-pass' }).expect(200);
    const response = await agent.get('/api/auth/me').expect(200);

    expect(response.body.user.username).toBe('admin');
  });

  it('creates a practice session, judges answers, and updates wrong question stats', async () => {
    const app = createApp({ repository, sessionSecret: 'test-session-secret' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'secret-pass' }).expect(200);

    const sessionResponse = await agent.post('/api/practice/sessions').send({ mode: 'sequential', limit: 2 }).expect(200);
    const sessionId = sessionResponse.body.session.id;
    const questionsResponse = await agent.get(`/api/practice/sessions/${sessionId}/questions`).expect(200);
    const firstQuestionId = questionsResponse.body.questions[0].id;

    const answerResponse = await agent
      .post(`/api/practice/sessions/${sessionId}/answers`)
      .send({ questionId: firstQuestionId, answers: ['A'], elapsedSeconds: 8 })
      .expect(200);

    expect(answerResponse.body.result.isCorrect).toBe(false);

    const wrongSessionResponse = await agent.post('/api/practice/sessions').send({ mode: 'wrong', limit: 10 }).expect(200);
    const wrongQuestions = await agent.get(`/api/practice/sessions/${wrongSessionResponse.body.session.id}/questions`).expect(200);

    expect(wrongQuestions.body.questions).toHaveLength(1);
    expect(wrongQuestions.body.questions[0].id).toBe(firstQuestionId);
  });

  it('toggles favorite state and creates favorite-only practice sessions', async () => {
    const app = createApp({ repository, sessionSecret: 'test-session-secret' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'secret-pass' }).expect(200);

    await agent.patch('/api/questions/1/state').send({ isFavorite: true, mastery: '模糊' }).expect(200);
    const favoriteSessionResponse = await agent.post('/api/practice/sessions').send({ mode: 'favorite' }).expect(200);
    const favoriteQuestions = await agent.get(`/api/practice/sessions/${favoriteSessionResponse.body.session.id}/questions`).expect(200);

    expect(favoriteQuestions.body.questions.map((question: { id: number }) => question.id)).toEqual([1]);
  });

  it('scores simulated exams and prevents duplicate submissions', async () => {
    const app = createApp({ repository, sessionSecret: 'test-session-secret' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'secret-pass' }).expect(200);

    const examResponse = await agent.post('/api/exams').send({ questionCount: 2, durationMinutes: 90 }).expect(200);
    const examId = examResponse.body.exam.id;
    const submitPayload = {
      answers: [
        { questionId: 1, answers: ['B'], elapsedSeconds: 10 },
        { questionId: 2, answers: ['A'], elapsedSeconds: 12 }
      ]
    };

    const submitResponse = await agent.post(`/api/exams/${examId}/submit`).send(submitPayload).expect(200);
    await agent.post(`/api/exams/${examId}/submit`).send(submitPayload).expect(409);

    expect(submitResponse.body.report.totalQuestions).toBe(2);
    expect(submitResponse.body.report.correctCount).toBe(1);
    expect(submitResponse.body.report.score).toBe(50);
  });

  it('returns overview stats after answering questions', async () => {
    const app = createApp({ repository, sessionSecret: 'test-session-secret' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'admin', password: 'secret-pass' }).expect(200);
    const sessionResponse = await agent.post('/api/practice/sessions').send({ mode: 'sequential', limit: 1 }).expect(200);

    await agent
      .post(`/api/practice/sessions/${sessionResponse.body.session.id}/answers`)
      .send({ questionId: 1, answers: ['B'], elapsedSeconds: 5 })
      .expect(200);

    const statsResponse = await agent.get('/api/stats/overview').expect(200);

    expect(statsResponse.body.totalAnswered).toBe(1);
    expect(statsResponse.body.correctRate).toBe(100);
    expect(statsResponse.body.wrongCount).toBe(0);
  });
});
