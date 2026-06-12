import { describe, expect, it } from 'vitest';
import { openAiCompatibleTestInternals } from '../src/ai/openai-compatible-client.js';

describe('openai-compatible-client', () => {
  const baseConfig = {
    baseUrl: 'https://example.test/v1',
    apiKey: 'test-key',
    model: 'gpt-5.5',
    reasoningEffort: 'low' as const,
    timeoutMs: 1_000,
    maxOutputTokens: 512,
    store: false,
  };

  it('uses low reasoning effort for GPT-5 chat completion requests', () => {
    const requestBody = openAiCompatibleTestInternals.createChatCompletionBody(baseConfig, [
      { role: 'user', content: '讲解这道题' },
    ], {});

    expect(requestBody).toMatchObject({
      model: 'gpt-5.5',
      reasoning_effort: 'low',
      max_completion_tokens: 512,
    });
    expect(requestBody).not.toHaveProperty('max_tokens');
  });

  it('keeps legacy token fields for non-reasoning models', () => {
    const requestBody = openAiCompatibleTestInternals.createChatCompletionBody({
      ...baseConfig,
      model: 'legacy-chat-model',
    }, [
      { role: 'user', content: '讲解这道题' },
    ], {});

    expect(requestBody).toMatchObject({
      model: 'legacy-chat-model',
      max_tokens: 512,
    });
    expect(requestBody).not.toHaveProperty('reasoning_effort');
    expect(requestBody).not.toHaveProperty('max_completion_tokens');
  });

  it('extracts compact upstream error messages from JSON responses', () => {
    const preview = openAiCompatibleTestInternals.normalizeAiErrorPreview(JSON.stringify({
      error: 'Service temporarily unavailable',
    }));

    expect(preview).toBe('Service temporarily unavailable');
  });

  it('compacts HTML upstream errors for diagnostics', () => {
    const preview = openAiCompatibleTestInternals.normalizeAiErrorPreview(`
      <!DOCTYPE html>
      <title>185101.xyz | 502: Bad gateway</title>
      <body>Bad gateway</body>
    `);

    expect(preview).toContain('502: Bad gateway');
    expect(preview).not.toContain('\n');
  });
});
