import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_LOG_DIRECTORY = 'logs';
const LOG_DIRECTORY_ENVIRONMENT_KEY = 'LOG_DIR';
const INVALID_SERVICE_NAME_PATTERN = /[^a-zA-Z0-9._-]+/g;
const FALLBACK_SERVICE_NAME = 'service';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const WINDOWS_NODE_TOOL_CLI_FILES = new Map([
  ['npm', 'npm-cli.js'],
  ['npx', 'npx-cli.js'],
]);

const [, , rawServiceName, command, ...commandArguments] = process.argv;

if (!rawServiceName || !command) {
  process.stderr.write(
    'Usage: node scripts/run-with-log.mjs <service-name> <command> [...args]\n',
  );
  process.exit(FAILURE_EXIT_CODE);
}

const serviceName = sanitizeServiceName(rawServiceName);
const configuredLogDirectory = process.env[LOG_DIRECTORY_ENVIRONMENT_KEY]?.trim();
const logDirectory = path.resolve(configuredLogDirectory || DEFAULT_LOG_DIRECTORY);
const stdoutLogFilePath = path.join(logDirectory, `${serviceName}.out.log`);
const stderrLogFilePath = path.join(logDirectory, `${serviceName}.err.log`);

mkdirSync(logDirectory, { recursive: true });

const stdoutLogStream = createWriteStream(stdoutLogFilePath, { flags: 'a' });
const stderrLogStream = createWriteStream(stderrLogFilePath, { flags: 'a' });
const spawnConfiguration = createSpawnConfiguration(command, commandArguments);
const childProcess = spawn(spawnConfiguration.commandFileName, spawnConfiguration.commandArguments, {
  env: process.env,
  stdio: ['inherit', 'pipe', 'pipe'],
});

childProcess.stdout.pipe(process.stdout);
childProcess.stdout.pipe(stdoutLogStream);
childProcess.stderr.pipe(process.stderr);
childProcess.stderr.pipe(stderrLogStream);

childProcess.on('error', (error) => {
  process.stderr.write(`Failed to start ${serviceName}: ${error.stack ?? error.message}\n`);
  process.exitCode = FAILURE_EXIT_CODE;
});

childProcess.on('close', (exitCode, signal) => {
  stdoutLogStream.end();
  stderrLogStream.end();

  if (signal) {
    process.exitCode = FAILURE_EXIT_CODE;
    return;
  }

  process.exitCode = exitCode ?? SUCCESS_EXIT_CODE;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    childProcess.kill(signal);
  });
}

function sanitizeServiceName(serviceNameInput) {
  const sanitizedServiceName = serviceNameInput
    .trim()
    .replace(INVALID_SERVICE_NAME_PATTERN, '-')
    .replaceAll('..', '.');

  return sanitizedServiceName || FALLBACK_SERVICE_NAME;
}

function resolveCommandFileName(commandName) {
  if (process.platform !== 'win32') {
    return commandName;
  }

  if (path.extname(commandName)) {
    return commandName;
  }

  if (commandName === 'npm' || commandName === 'npx') {
    return `${commandName}.cmd`;
  }

  return commandName;
}

function createSpawnConfiguration(commandName, commandArgumentsInput) {
  const windowsNodeToolConfiguration = resolveWindowsNodeToolCommand(
    commandName,
    commandArgumentsInput,
  );

  if (windowsNodeToolConfiguration) {
    return windowsNodeToolConfiguration;
  }

  return {
    commandFileName: resolveCommandFileName(commandName),
    commandArguments: commandArgumentsInput,
  };
}

function resolveWindowsNodeToolCommand(commandName, commandArgumentsInput) {
  if (process.platform !== 'win32') {
    return null;
  }

  const nodeToolName = normalizeWindowsNodeToolName(commandName);
  const cliFileName = WINDOWS_NODE_TOOL_CLI_FILES.get(nodeToolName);

  if (!cliFileName) {
    return null;
  }

  const cliFilePath = path.join(
    path.dirname(process.execPath),
    'node_modules',
    'npm',
    'bin',
    cliFileName,
  );

  if (!existsSync(cliFilePath)) {
    return null;
  }

  return {
    commandFileName: process.execPath,
    commandArguments: [cliFilePath, ...commandArgumentsInput],
  };
}

function normalizeWindowsNodeToolName(commandName) {
  const commandFileName = path.basename(commandName).toLowerCase();

  if (commandFileName === 'npm' || commandFileName === 'npm.cmd') {
    return 'npm';
  }

  if (commandFileName === 'npx' || commandFileName === 'npx.cmd') {
    return 'npx';
  }

  return commandFileName;
}
