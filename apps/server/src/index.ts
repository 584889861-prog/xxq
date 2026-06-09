import { createApp } from './app.js';
import { createOpenAiCompatibleAssistant } from './ai/openai-compatible-client.js';
import { loadConfig } from './config.js';
import { createMySqlRepository } from './db/mysql-repository.js';

const config = loadConfig();
const repository = createMySqlRepository(config.database);
const aiAssistant = config.ai ? createOpenAiCompatibleAssistant(config.ai) : undefined;
const app = createApp({
  repository,
  sessionSecret: config.sessionSecret,
  questionImagesDir: config.questionImagesDir,
  aiAssistant,
});

app.listen(config.port, config.host, () => {
  console.log(`xqq-study server listening on http://${config.host}:${config.port}`);
});
