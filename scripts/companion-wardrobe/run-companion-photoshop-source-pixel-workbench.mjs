import assert from 'node:assert/strict';
import { execFile as execFileCallback } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { validateCompanionPhotoshopSourcePixelWorkbench } from './validate-companion-photoshop-source-pixel-workbench.mjs';

const execFile = promisify(execFileCallback);

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_POWERSHELL_EXECUTABLE = 'powershell.exe';
const DEFAULT_TIMEOUT_MS = 240000;
const PHOTOSHOP_EXECUTABLE_FILE_NAME = 'Photoshop.exe';
const PHOTOSHOP_STARTUP_WAIT_SECONDS = 3;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const CLI_OPTION_NAMES = new Set([
  '--input',
  '--jsx',
  '--out',
  '--photoshop-exe',
  '--photoshop-root',
  '--powershell',
  '--project-root',
  '--result',
  '--timeout-ms',
]);

function createPhotoshopComCommand({
  jsxPath,
  photoshopExecutablePath = null,
  powershellExecutable = DEFAULT_POWERSHELL_EXECUTABLE,
}) {
  const escapedJsxPath = escapePowerShellSingleQuotedString(jsxPath);
  const photoshopPrelaunchLines = photoshopExecutablePath
    ? createPhotoshopPrelaunchLines({ photoshopExecutablePath })
    : [];
  const commandScript = [
    "$ErrorActionPreference = 'Stop'",
    ...photoshopPrelaunchLines,
    '$photoshop = New-Object -ComObject Photoshop.Application',
    '$photoshop.DisplayDialogs = 3',
    `$photoshop.DoJavaScriptFile('${escapedJsxPath}')`,
    "Write-Output 'photoshop-com=pass'",
  ].join('\n');

  return {
    command: powershellExecutable,
    args: [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      commandScript,
    ],
  };
}

async function runCompanionPhotoshopSourcePixelWorkbench({
  executeCommand = execFile,
  inputPath,
  jsxPath,
  outputPath = null,
  photoshopExecutablePath = null,
  photoshopRootPath = null,
  powershellExecutable = DEFAULT_POWERSHELL_EXECUTABLE,
  projectRoot = PROJECT_ROOT,
  resultPath,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  validateWorkbench = validateCompanionPhotoshopSourcePixelWorkbench,
} = {}) {
  const resolvedProjectRoot = resolveProjectRoot(projectRoot);
  const resolvedJsxPath = resolveProjectPath({
    fieldName: 'jsxPath',
    inputPath: jsxPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedInputPath = resolveProjectPath({
    fieldName: 'inputPath',
    inputPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedResultPath = resolveProjectPath({
    fieldName: 'resultPath',
    inputPath: resultPath,
    projectRoot: resolvedProjectRoot,
  });
  const resolvedOutputPath = outputPath
    ? resolveProjectPath({
        fieldName: 'outputPath',
        inputPath: outputPath,
        projectRoot: resolvedProjectRoot,
      })
    : null;
  const command = createPhotoshopComCommand({
    jsxPath: resolvedJsxPath,
    photoshopExecutablePath: resolvePhotoshopExecutablePath({
      photoshopExecutablePath,
      photoshopRootPath,
    }),
    powershellExecutable,
  });
  const photoshopProcess = await executeCommand(command.command, command.args, {
    timeout: timeoutMs,
    windowsHide: true,
  });
  const validationReport = await validateWorkbench({
    inputPath: resolvedInputPath,
    outputPath: resolvedOutputPath,
    projectRoot: resolvedProjectRoot,
    resultPath: resolvedResultPath,
  });

  return {
    status: validationReport.status,
    photoshopStderr: photoshopProcess.stderr ?? '',
    photoshopStdout: photoshopProcess.stdout ?? '',
    validationReport,
  };
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];
    if (!CLI_OPTION_NAMES.has(argumentName)) {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    const argumentValue = args[index + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--input') {
      options.inputPath = argumentValue;
    } else if (argumentName === '--jsx') {
      options.jsxPath = argumentValue;
    } else if (argumentName === '--out') {
      options.outputPath = argumentValue;
    } else if (argumentName === '--photoshop-exe') {
      options.photoshopExecutablePath = argumentValue;
    } else if (argumentName === '--photoshop-root') {
      options.photoshopRootPath = argumentValue;
    } else if (argumentName === '--powershell') {
      options.powershellExecutable = argumentValue;
    } else if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    } else if (argumentName === '--result') {
      options.resultPath = argumentValue;
    } else if (argumentName === '--timeout-ms') {
      options.timeoutMs = parsePositiveInteger(argumentValue, '--timeout-ms');
    }

    index += 1;
  }

  if (!options.jsxPath) {
    throw new Error('--jsx is required');
  }
  if (!options.inputPath) {
    throw new Error('--input is required');
  }
  if (!options.resultPath) {
    throw new Error('--result is required');
  }

  return options;
}

async function runCli() {
  const report = await runCompanionPhotoshopSourcePixelWorkbench(parseCliOptions(process.argv.slice(2)));
  const validationErrors = report.validationReport.errors ?? [];

  console.log(JSON.stringify({
    status: report.status,
    photoshopStdout: report.photoshopStdout.trim(),
    validationStatus: report.validationReport.status,
    taskCount: report.validationReport.taskCount,
    errorCodes: validationErrors.map((error) => error.code),
  }, null, 2));
  process.exitCode = report.status === 'pass' ? SUCCESS_EXIT_CODE : FAILURE_EXIT_CODE;
}

function escapePowerShellSingleQuotedString(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('PowerShell path must be a non-empty path');
  }
  if (/[\r\n]/u.test(value)) {
    throw new Error('PowerShell path must not contain line breaks');
  }

  return value.replaceAll("'", "''");
}

function createPhotoshopPrelaunchLines({ photoshopExecutablePath }) {
  const resolvedPhotoshopExecutablePath = normalizePhotoshopExecutablePath({
    fieldName: 'photoshopExecutablePath',
    inputPath: photoshopExecutablePath,
  });
  const escapedPhotoshopExecutablePath = escapePowerShellSingleQuotedString(resolvedPhotoshopExecutablePath);

  return [
    `if (-not (Test-Path -LiteralPath '${escapedPhotoshopExecutablePath}' -PathType Leaf)) { throw 'photoshopExecutablePath not found' }`,
    `$photoshopProcess = Start-Process -FilePath '${escapedPhotoshopExecutablePath}' -WindowStyle Hidden -PassThru`,
    `Start-Sleep -Seconds ${PHOTOSHOP_STARTUP_WAIT_SECONDS}`,
  ];
}

function resolvePhotoshopExecutablePath({
  photoshopExecutablePath = null,
  photoshopRootPath = null,
} = {}) {
  if (photoshopExecutablePath && photoshopRootPath) {
    throw new Error('use either photoshopExecutablePath or photoshopRootPath, not both');
  }

  if (photoshopRootPath) {
    const resolvedPhotoshopRootPath = normalizeAbsoluteLocalPath({
      fieldName: 'photoshopRootPath',
      inputPath: photoshopRootPath,
    });

    return path.join(resolvedPhotoshopRootPath, PHOTOSHOP_EXECUTABLE_FILE_NAME);
  }

  if (photoshopExecutablePath) {
    return normalizePhotoshopExecutablePath({
      fieldName: 'photoshopExecutablePath',
      inputPath: photoshopExecutablePath,
    });
  }

  return null;
}

function normalizePhotoshopExecutablePath({ fieldName, inputPath }) {
  const resolvedPath = normalizeAbsoluteLocalPath({ fieldName, inputPath });

  if (path.basename(resolvedPath).toLowerCase() !== PHOTOSHOP_EXECUTABLE_FILE_NAME.toLowerCase()) {
    throw new Error(`${fieldName} must point to ${PHOTOSHOP_EXECUTABLE_FILE_NAME}`);
  }

  return resolvedPath;
}

function normalizeAbsoluteLocalPath({ fieldName, inputPath }) {
  if (typeof inputPath !== 'string' || inputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }
  if (/[\r\n]/u.test(inputPath)) {
    throw new Error(`${fieldName} must not contain line breaks`);
  }
  if (!path.isAbsolute(inputPath)) {
    throw new Error(`${fieldName} must be an absolute path`);
  }

  return path.resolve(inputPath);
}

function parsePositiveInteger(value, fieldName) {
  const parsedValue = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsedValue) || parsedValue <= 0 || String(parsedValue) !== value) {
    throw new Error(`${fieldName} must be a positive integer`);
  }

  return parsedValue;
}

function resolveProjectRoot(projectRoot) {
  if (typeof projectRoot !== 'string' || projectRoot.length === 0) {
    throw new Error('projectRoot must be a non-empty path');
  }

  return path.resolve(projectRoot);
}

function resolveProjectPath({ fieldName, inputPath, projectRoot }) {
  if (typeof inputPath !== 'string' || inputPath.length === 0) {
    throw new Error(`${fieldName} must be a non-empty path`);
  }

  const resolvedPath = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(projectRoot, inputPath);

  if (!isPathInsideDirectory(resolvedPath, projectRoot)) {
    throw new Error(`${fieldName} resolves outside project root`);
  }

  return resolvedPath;
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}

export {
  createPhotoshopComCommand,
  runCompanionPhotoshopSourcePixelWorkbench,
  parseCliOptions,
  SUCCESS_EXIT_CODE,
  FAILURE_EXIT_CODE,
};
