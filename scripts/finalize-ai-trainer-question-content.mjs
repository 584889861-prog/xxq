import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatSafeFinalizeQuestionCliError,
  parseFinalizeQuestionCommandArguments,
} from './ai-trainer-content/finalize-cli-contract.mjs';
import {
  finalizeQuestionContent,
} from './ai-trainer-content/finalize-cli.mjs';

async function runCli() {
  const commandOptions = parseFinalizeQuestionCommandArguments(process.argv.slice(2));
  const result = await finalizeQuestionContent(commandOptions);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${formatSafeFinalizeQuestionCliError(error)}\n`);
    process.exitCode = 1;
  });
}
