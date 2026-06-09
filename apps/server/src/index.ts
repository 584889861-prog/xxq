import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createMySqlRepository } from './db/mysql-repository.js';

const config = loadConfig();
const repository = createMySqlRepository(config.database);
const app = createApp({
  repository,
  sessionSecret: config.sessionSecret,
  questionImagesDir: config.questionImagesDir,
});

app.listen(config.port, config.host, () => {
  console.log(`xqq-study server listening on http://${config.host}:${config.port}`);
});
