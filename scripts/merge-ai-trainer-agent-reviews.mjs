const LEGACY_MERGE_DISABLED_MESSAGE = [
  'LEGACY_AI_TRAINER_MERGE_DISABLED:',
  '旧 agent-reviews 流水账合并入口已永久停用，不能再覆盖正式题库。',
  '请先完成逐题 content.json 审计，再运行 npm run ai-trainer:compile。',
].join(' ');

process.stderr.write(`${LEGACY_MERGE_DISABLED_MESSAGE}\n`);
process.exitCode = 1;
