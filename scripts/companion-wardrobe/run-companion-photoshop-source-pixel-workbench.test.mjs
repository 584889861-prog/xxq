import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createPhotoshopComCommand,
  runCompanionPhotoshopSourcePixelWorkbench,
} from './run-companion-photoshop-source-pixel-workbench.mjs';

test('creates a PowerShell COM command that runs a Photoshop JSX file without shell interpolation', () => {
  const command = createPhotoshopComCommand({
    jsxPath: 'D:\\IDEA\\xqq\\docs\\superpowers\\audits\\photoshop-source-pixel-workbench\\item\\photoshop-source-pixel-workbench.jsx',
  });

  assert.equal(command.command, 'powershell.exe');
  assert.deepEqual(command.args.slice(0, 4), [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
  ]);
  assert.equal(command.args[4], '-Command');
  assert.match(command.args[5], /New-Object -ComObject Photoshop\.Application/u);
  assert.match(command.args[5], /DoJavaScriptFile/u);
  assert.match(command.args[5], /photoshop-source-pixel-workbench\.jsx/u);
});

test('creates a PowerShell COM command that can prelaunch a specific Photoshop executable', () => {
  const command = createPhotoshopComCommand({
    jsxPath: 'D:\\IDEA\\xqq\\docs\\superpowers\\audits\\photoshop-source-pixel-workbench\\item\\photoshop-source-pixel-workbench.jsx',
    photoshopExecutablePath: 'D:\\Program Files\\Adobe Photoshop 2026\\Photoshop.exe',
  });

  assert.equal(command.command, 'powershell.exe');
  assert.match(command.args[5], /Test-Path -LiteralPath 'D:\\Program Files\\Adobe Photoshop 2026\\Photoshop\.exe'/u);
  assert.match(command.args[5], /Start-Process -FilePath 'D:\\Program Files\\Adobe Photoshop 2026\\Photoshop\.exe' -WindowStyle Hidden/u);
  assert.match(command.args[5], /New-Object -ComObject Photoshop\.Application/u);
  assert.match(command.args[5], /DoJavaScriptFile/u);
});

test('runs Photoshop first and then validates the source-pixel workbench', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-runner-'));
  const jsxPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-workbench.jsx');
  const inputPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-input.json');
  const resultPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-result.json');
  const outputPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-validation.json');
  const executedCommands = [];
  const validationCalls = [];

  const report = await runCompanionPhotoshopSourcePixelWorkbench({
    executeCommand: async (command, args, options) => {
      executedCommands.push({ command, args, options });
      return { stdout: 'photoshop-com=pass', stderr: '' };
    },
    inputPath,
    jsxPath,
    outputPath,
    projectRoot,
    resultPath,
    validateWorkbench: async (options) => {
      validationCalls.push(options);
      return {
        status: 'pass',
        taskCount: 4,
        errors: [],
      };
    },
  });

  assert.equal(report.status, 'pass');
  assert.equal(executedCommands.length, 1);
  assert.equal(executedCommands[0].command, 'powershell.exe');
  assert.equal(executedCommands[0].options.windowsHide, true);
  assert.equal(validationCalls.length, 1);
  assert.equal(validationCalls[0].inputPath, inputPath);
  assert.equal(validationCalls[0].resultPath, resultPath);
  assert.equal(validationCalls[0].outputPath, outputPath);
});

test('runs Photoshop with a user-provided Photoshop root directory', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-runner-'));
  const jsxPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-workbench.jsx');
  const inputPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-input.json');
  const resultPath = path.join(projectRoot, 'workbench', 'photoshop-source-pixel-result.json');
  const photoshopRootPath = 'D:\\Program Files\\Adobe Photoshop 2026';
  const executedCommands = [];

  await runCompanionPhotoshopSourcePixelWorkbench({
    executeCommand: async (command, args, options) => {
      executedCommands.push({ command, args, options });
      return { stdout: 'photoshop-com=pass', stderr: '' };
    },
    inputPath,
    jsxPath,
    photoshopRootPath,
    projectRoot,
    resultPath,
    validateWorkbench: async () => ({
      status: 'pass',
      taskCount: 4,
      errors: [],
    }),
  });

  assert.equal(executedCommands.length, 1);
  assert.match(executedCommands[0].args[5], /Start-Process -FilePath 'D:\\Program Files\\Adobe Photoshop 2026\\Photoshop\.exe' -WindowStyle Hidden/u);
});

test('rejects runner paths outside the project root before launching Photoshop', async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), 'companion-photoshop-runner-'));
  let launched = false;

  await assert.rejects(
    runCompanionPhotoshopSourcePixelWorkbench({
      executeCommand: async () => {
        launched = true;
        return { stdout: '', stderr: '' };
      },
      inputPath: path.join(projectRoot, 'input.json'),
      jsxPath: path.resolve(projectRoot, '..', 'outside.jsx'),
      projectRoot,
      resultPath: path.join(projectRoot, 'result.json'),
      validateWorkbench: async () => ({ status: 'pass', taskCount: 0, errors: [] }),
    }),
    /jsxPath resolves outside project root/u,
  );

  assert.equal(launched, false);
});
