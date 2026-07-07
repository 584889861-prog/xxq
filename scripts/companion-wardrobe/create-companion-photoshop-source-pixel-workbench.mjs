import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const DEFAULT_OUTPUT_ROOT = path.join(
  PROJECT_ROOT,
  'docs',
  'superpowers',
  'audits',
  'photoshop-source-pixel-workbench',
);
const COMPANION_PUBLIC_DIRECTORY = path.join(
  PROJECT_ROOT,
  'apps',
  'web',
  'public',
  'live2d',
  'study-companion',
);
const REQUIRED_POSES = ['idle', 'correct', 'cheer', 'thinking'];
const CANONICAL_CANVAS_SIZE = 1024;
const INPUT_FILE_NAME = 'photoshop-source-pixel-input.json';
const JSX_FILE_NAME = 'photoshop-source-pixel-workbench.jsx';
const RESULT_FILE_NAME = 'photoshop-source-pixel-result.json';
const TRACE_FILE_NAME = 'photoshop-source-pixel-trace.txt';
const PROCESSED_LAYER_DIRECTORY_NAME = 'processed-layers';
const REVIEW_DIRECTORY_NAME = 'review';
const SOURCE_PIXEL_MATCH_REPORT_DIRECTORY_NAME = 'source-pixel-match-reports';
const PSD_DIRECTORY_NAME = 'psd';
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;

function createPhotoshopSourcePixelBatch({
  batchDirectoryPath,
  projectRoot = PROJECT_ROOT,
  requestedOutputRoot = null,
  savePsd = false,
  sourcePixelBatch,
  sourcePixelRecipe,
}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedBatchDirectoryPath = resolveProjectPath({
    fieldName: 'batchDirectoryPath',
    inputPath: batchDirectoryPath,
    projectRoot: resolvedProjectRoot,
  });
  const outputDirectory = resolvePhotoshopSourcePixelOutputDirectory({
    batchDirectoryPath: resolvedBatchDirectoryPath,
    projectRoot: resolvedProjectRoot,
    requestedOutputRoot,
  });
  const reviewDirectory = path.join(resolvedBatchDirectoryPath, REVIEW_DIRECTORY_NAME);
  const matchReportDirectory = path.join(resolvedBatchDirectoryPath, SOURCE_PIXEL_MATCH_REPORT_DIRECTORY_NAME);
  const psdDirectory = path.join(resolvedBatchDirectoryPath, PSD_DIRECTORY_NAME);
  const tasks = createPhotoshopSourcePixelTasks({
    matchReportDirectory,
    outputDirectory,
    projectRoot: resolvedProjectRoot,
    psdDirectory,
    reviewDirectory,
    savePsd,
    sourcePixelBatch,
    sourcePixelRecipe,
  });

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    projectRoot: resolvedProjectRoot,
    batchId: readNonEmptyString(sourcePixelBatch.batchId, 'sourcePixelBatch.batchId'),
    itemId: readNonEmptyString(sourcePixelBatch.itemId, 'sourcePixelBatch.itemId'),
    slot: readNonEmptyString(sourcePixelBatch.slot, 'sourcePixelBatch.slot'),
    canvas: {
      width: CANONICAL_CANVAS_SIZE,
      height: CANONICAL_CANVAS_SIZE,
    },
    resultJsonPath: path.join(resolvedBatchDirectoryPath, RESULT_FILE_NAME),
    traceLogPath: path.join(resolvedBatchDirectoryPath, TRACE_FILE_NAME),
    sourcePixelPolicy: {
      operation: 'delete-non-mask-pixels-only',
      repaintAllowed: false,
      resizeAllowed: false,
      coordinateShiftAllowed: false,
      cssRepairAllowed: false,
    },
    tasks,
  };
}

function createPhotoshopSourcePixelTasks({
  outputDirectory,
  matchReportDirectory,
  projectRoot,
  psdDirectory,
  reviewDirectory,
  savePsd,
  sourcePixelBatch,
  sourcePixelRecipe,
}) {
  if (!isPlainObject(sourcePixelBatch.outputLayers)) {
    throw new Error('sourcePixelBatch.outputLayers must be an object');
  }

  const sourcePattern = readNonEmptyString(sourcePixelRecipe.sourcePattern, 'sourcePixelRecipe.sourcePattern');

  return REQUIRED_POSES.map((pose) => {
    const sourceImagePath = resolveProjectPath({
      fieldName: `sourceImagePath:${pose}`,
      inputPath: expandPosePattern(sourcePattern, pose),
      projectRoot,
    });
    const maskImagePath = resolveProjectPath({
      fieldName: `maskImagePath:${pose}`,
      inputPath: sourcePixelBatch.outputLayers[pose],
      projectRoot,
    });

    return {
      pose,
      operation: 'source-pixel-mask-delete',
      sourceImagePath,
      maskImagePath,
      layerOutputPath: path.join(outputDirectory, `q-companion-${pose}.png`),
      reviewOutputPath: path.join(reviewDirectory, `q-companion-${pose}-source-mask-review.png`),
      matchReportPath: path.join(matchReportDirectory, `q-companion-${pose}.json`),
      psdOutputPath: savePsd ? path.join(psdDirectory, `q-companion-${pose}.psd`) : null,
      transform: {
        mode: 'none',
        scaleXPercent: 100,
        scaleYPercent: 100,
        offsetX: 0,
        offsetY: 0,
      },
    };
  });
}

function resolvePhotoshopSourcePixelOutputDirectory({
  batchDirectoryPath,
  projectRoot = PROJECT_ROOT,
  requestedOutputRoot = null,
}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedOutputDirectory = requestedOutputRoot
    ? resolveProjectPath({
        fieldName: 'requestedOutputRoot',
        inputPath: requestedOutputRoot,
        projectRoot: resolvedProjectRoot,
      })
    : path.join(batchDirectoryPath, PROCESSED_LAYER_DIRECTORY_NAME);

  const companionPublicDirectory = path.join(
    resolvedProjectRoot,
    'apps',
    'web',
    'public',
    'live2d',
    'study-companion',
  );
  if (isPathInsideDirectory(resolvedOutputDirectory, companionPublicDirectory)) {
    throw new Error('Photoshop source-pixel output must stay outside runtime public assets');
  }

  return resolvedOutputDirectory;
}

function createPhotoshopSourcePixelJsx({ batch }) {
  const photoshopBatch = normalizePhotoshopBatch(batch);

  return `#target photoshop
// source-pixel deletion workbench
// source-pixel review workbench: use prevalidated source-pixel layer; Photoshop must not resave layer output
var photoshopBatch = ${JSON.stringify(photoshopBatch, null, 2)};
var ORIGINAL_RULER_UNITS = app.preferences.rulerUnits;
var openedDocuments = [];
app.preferences.rulerUnits = Units.PIXELS;

function ensureParentFolder(filePath) {
  var parentFolder = File(filePath).parent;
  if (!parentFolder.exists) {
    parentFolder.create();
  }
}

function writeTextFile(filePath, text) {
  ensureParentFolder(filePath);
  var outputFile = File(filePath);
  outputFile.encoding = "UTF8";
  outputFile.open("w");
  outputFile.write(text);
  outputFile.close();
}

function appendTrace(message) {
  var traceFile = File(photoshopBatch.traceLogPath);
  ensureParentFolder(photoshopBatch.traceLogPath);
  traceFile.encoding = "UTF8";
  traceFile.open("a");
  traceFile.writeln(createIsoTimestamp() + " " + message);
  traceFile.close();
}

function resetTrace() {
  writeTextFile(photoshopBatch.traceLogPath, "");
}

function padTwoDigits(value) {
  var text = String(value);
  return text.length < 2 ? "0" + text : text;
}

function padThreeDigits(value) {
  var text = String(value);
  while (text.length < 3) {
    text = "0" + text;
  }
  return text;
}

function createIsoTimestamp() {
  var date = new Date();
  return date.getUTCFullYear()
    + "-" + padTwoDigits(date.getUTCMonth() + 1)
    + "-" + padTwoDigits(date.getUTCDate())
    + "T" + padTwoDigits(date.getUTCHours())
    + ":" + padTwoDigits(date.getUTCMinutes())
    + ":" + padTwoDigits(date.getUTCSeconds())
    + "." + padThreeDigits(date.getUTCMilliseconds())
    + "Z";
}

function stringifyJson(value) {
  if (typeof JSON !== "undefined" && JSON.stringify) {
    return JSON.stringify(value, null, 2);
  }

  return stringifyJsonFallback(value, 0);
}

function repeatSpaces(count) {
  var output = "";
  for (var index = 0; index < count; index += 1) {
    output += " ";
  }
  return output;
}

function quoteJsonString(value) {
  var backslash = String.fromCharCode(92);
  var quote = String.fromCharCode(34);
  var carriageReturn = String.fromCharCode(13);
  var lineFeed = String.fromCharCode(10);
  var tab = String.fromCharCode(9);
  var text = String(value);
  text = text.split(backslash).join(backslash + backslash);
  text = text.split(quote).join(backslash + quote);
  text = text.split(carriageReturn).join(backslash + "r");
  text = text.split(lineFeed).join(backslash + "n");
  text = text.split(tab).join(backslash + "t");
  return quote + text + quote;
}

function stringifyJsonFallback(value, indentLevel) {
  if (value === null) {
    return "null";
  }

  var valueType = typeof value;
  if (valueType === "string") {
    return quoteJsonString(value);
  }

  if (valueType === "number" || valueType === "boolean") {
    return String(value);
  }

  if (value instanceof Array) {
    if (value.length === 0) {
      return "[]";
    }

    var arrayItems = [];
    for (var arrayIndex = 0; arrayIndex < value.length; arrayIndex += 1) {
      arrayItems.push(repeatSpaces(indentLevel + 2) + stringifyJsonFallback(value[arrayIndex], indentLevel + 2));
    }
    return "[\\n" + arrayItems.join(",\\n") + "\\n" + repeatSpaces(indentLevel) + "]";
  }

  if (valueType === "object") {
    var objectItems = [];
    for (var key in value) {
      if (value.hasOwnProperty(key)) {
        objectItems.push(
          repeatSpaces(indentLevel + 2)
            + quoteJsonString(key)
            + ": "
            + stringifyJsonFallback(value[key], indentLevel + 2)
        );
      }
    }

    if (objectItems.length === 0) {
      return "{}";
    }

    return "{\\n" + objectItems.join(",\\n") + "\\n" + repeatSpaces(indentLevel) + "}";
  }

  return quoteJsonString(String(value));
}

function rememberDocument(document) {
  openedDocuments.push(document);
  return document;
}

function safeCloseDocument(document) {
  try {
    if (document) {
      document.close(SaveOptions.DONOTSAVECHANGES);
    }
  } catch (error) {
  }
}

function closeOpenedDocumentsAfterFailure() {
  for (var documentIndex = openedDocuments.length - 1; documentIndex >= 0; documentIndex -= 1) {
    safeCloseDocument(openedDocuments[documentIndex]);
  }
  openedDocuments = [];
}

function createDocument(name) {
  appendTrace("create document " + name);
  return rememberDocument(app.documents.add(
    photoshopBatch.canvas.width,
    photoshopBatch.canvas.height,
    72,
    name,
    NewDocumentMode.RGB,
    DocumentFill.TRANSPARENT
  ));
}

function openDocument(filePath) {
  appendTrace("open " + filePath);
  return rememberDocument(app.open(File(filePath)));
}

function savePng(document, outputPath) {
  appendTrace("save png " + outputPath);
  ensureParentFolder(outputPath);
  var pngOptions = new PNGSaveOptions();
  document.saveAs(File(outputPath), pngOptions, true, Extension.LOWERCASE);
}

function savePsd(document, outputPath) {
  appendTrace("save psd " + outputPath);
  ensureParentFolder(outputPath);
  var psdOptions = new PhotoshopSaveOptions();
  psdOptions.layers = true;
  document.saveAs(File(outputPath), psdOptions, true, Extension.LOWERCASE);
}

function placeFileAsLayer(targetDocument, filePath, layerName, pose) {
  appendTrace("place full-canvas file " + layerName + " " + pose);
  app.activeDocument = targetDocument;
  var descriptor = new ActionDescriptor();
  descriptor.putPath(charIDToTypeID("null"), File(filePath));
  descriptor.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
  var offsetDescriptor = new ActionDescriptor();
  offsetDescriptor.putUnitDouble(charIDToTypeID("Hrzn"), charIDToTypeID("#Pxl"), 0);
  offsetDescriptor.putUnitDouble(charIDToTypeID("Vrtc"), charIDToTypeID("#Pxl"), 0);
  descriptor.putObject(charIDToTypeID("Ofst"), charIDToTypeID("Ofst"), offsetDescriptor);
  executeAction(charIDToTypeID("Plc "), descriptor, DialogModes.NO);
  var placedLayer = targetDocument.activeLayer;
  placedLayer.name = layerName;
  return placedLayer;
}

function createReviewDocument(task) {
  var reviewDocument = createDocument("review-" + task.pose);
  var sourceLayer = placeFileAsLayer(reviewDocument, task.sourceImagePath, "source", task.pose);
  sourceLayer.opacity = 32;
  var maskLayer = placeFileAsLayer(reviewDocument, task.maskImagePath, "mask", task.pose);
  maskLayer.opacity = 64;
  var outputLayer = placeFileAsLayer(reviewDocument, task.layerOutputPath, "source-pixel-output", task.pose);
  outputLayer.opacity = 100;
  return reviewDocument;
}

function processTask(task) {
  appendTrace("start task " + task.pose);
  appendTrace("use prevalidated source-pixel layer " + task.pose);
  var reviewDocument = createReviewDocument(task);
  savePng(reviewDocument, task.reviewOutputPath);
  if (task.psdOutputPath) {
    savePsd(reviewDocument, task.psdOutputPath);
  }
  safeCloseDocument(reviewDocument);
  appendTrace("finish task " + task.pose);
  return {
    pose: task.pose,
    layerOutputPath: task.layerOutputPath,
    reviewOutputPath: task.reviewOutputPath,
    matchReportPath: task.matchReportPath,
    psdOutputPath: task.psdOutputPath,
    operation: task.operation,
    sourceImagePath: task.sourceImagePath,
    maskImagePath: task.maskImagePath
  };
}

var processedTasks = [];
resetTrace();
try {
  appendTrace("start embedded batch " + photoshopBatch.slot + "/" + photoshopBatch.itemId + " tasks=" + photoshopBatch.tasks.length);
  for (var taskIndex = 0; taskIndex < photoshopBatch.tasks.length; taskIndex += 1) {
    processedTasks.push(processTask(photoshopBatch.tasks[taskIndex]));
  }
  writeTextFile(photoshopBatch.resultJsonPath, stringifyJson({
    status: "pass",
    generatedAt: createIsoTimestamp(),
    itemId: photoshopBatch.itemId,
    slot: photoshopBatch.slot,
    processedTaskCount: processedTasks.length,
    sourcePixelPolicy: photoshopBatch.sourcePixelPolicy,
    tasks: processedTasks
  }));
} catch (error) {
  try {
    appendTrace("failed " + String(error));
  } catch (traceError) {
  }
  closeOpenedDocumentsAfterFailure();
  writeTextFile(photoshopBatch.resultJsonPath, stringifyJson({
    status: "fail",
    generatedAt: createIsoTimestamp(),
    itemId: photoshopBatch.itemId,
    slot: photoshopBatch.slot,
    message: String(error),
    processedTaskCount: processedTasks.length,
    tasks: processedTasks
  }));
  throw error;
} finally {
  app.preferences.rulerUnits = ORIGINAL_RULER_UNITS;
}
`;
}

async function writePhotoshopSourcePixelWorkbench({
  batchDirectoryPath,
  projectRoot = PROJECT_ROOT,
  requestedOutputRoot = null,
  savePsd = false,
  sourcePixelBatch,
  sourcePixelRecipe,
}) {
  const batch = createPhotoshopSourcePixelBatch({
    batchDirectoryPath,
    projectRoot,
    requestedOutputRoot,
    savePsd,
    sourcePixelBatch,
    sourcePixelRecipe,
  });
  const batchJsonPath = path.join(batchDirectoryPath, INPUT_FILE_NAME);
  const jsxPath = path.join(batchDirectoryPath, JSX_FILE_NAME);

  await mkdir(batchDirectoryPath, { recursive: true });
  await mkdir(path.join(batchDirectoryPath, PROCESSED_LAYER_DIRECTORY_NAME), { recursive: true });
  await mkdir(path.join(batchDirectoryPath, REVIEW_DIRECTORY_NAME), { recursive: true });
  await mkdir(path.join(batchDirectoryPath, SOURCE_PIXEL_MATCH_REPORT_DIRECTORY_NAME), { recursive: true });
  if (savePsd) {
    await mkdir(path.join(batchDirectoryPath, PSD_DIRECTORY_NAME), { recursive: true });
  }
  await copyPrevalidatedSourcePixelLayers({ tasks: batch.tasks });
  await writeFile(batchJsonPath, `${JSON.stringify(batch, null, 2)}\n`, 'utf8');
  await writeFile(jsxPath, createPhotoshopSourcePixelJsx({ batch }), 'utf8');

  return {
    batch,
    batchJsonPath,
    jsxPath,
  };
}

async function copyPrevalidatedSourcePixelLayers({ tasks }) {
  for (const task of tasks) {
    if (path.resolve(task.maskImagePath) === path.resolve(task.layerOutputPath)) {
      continue;
    }

    await copyFile(task.maskImagePath, task.layerOutputPath);
  }
}

function parseCliOptions(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const argumentName = args[index];

    if (argumentName === '--save-psd') {
      options.savePsd = true;
      continue;
    }

    const argumentValue = args[index + 1];
    if (typeof argumentValue !== 'string' || argumentValue.length === 0 || argumentValue.startsWith('--')) {
      throw new Error(`${argumentName} requires a value`);
    }

    if (argumentName === '--batch') {
      options.batchPath = argumentValue;
    } else if (argumentName === '--recipe') {
      options.recipePath = argumentValue;
    } else if (argumentName === '--out-dir') {
      options.outputRoot = argumentValue;
    } else if (argumentName === '--output-root') {
      options.requestedOutputRoot = argumentValue;
    } else if (argumentName === '--project-root') {
      options.projectRoot = argumentValue;
    } else {
      throw new Error(`unknown argument: ${argumentName}`);
    }

    index += 1;
  }

  if (!options.batchPath) {
    throw new Error('--batch is required');
  }

  if (!options.recipePath) {
    throw new Error('--recipe is required');
  }

  return options;
}

async function runCli() {
  const options = parseCliOptions(process.argv.slice(2));
  const projectRoot = path.resolve(options.projectRoot ?? PROJECT_ROOT);
  const sourcePixelBatch = await readJsonFile(resolveProjectPath({
    fieldName: 'batch',
    inputPath: options.batchPath,
    projectRoot,
  }));
  const sourcePixelRecipe = await readJsonFile(resolveProjectPath({
    fieldName: 'recipe',
    inputPath: options.recipePath,
    projectRoot,
  }));
  const outputRoot = options.outputRoot
    ? resolveProjectPath({
        fieldName: 'out-dir',
        inputPath: options.outputRoot,
        projectRoot,
      })
    : DEFAULT_OUTPUT_ROOT;
  const batchDirectoryPath = path.join(outputRoot, createSafePathSegment(sourcePixelBatch.batchId));
  const { batch, batchJsonPath, jsxPath } = await writePhotoshopSourcePixelWorkbench({
    batchDirectoryPath,
    projectRoot,
    requestedOutputRoot: options.requestedOutputRoot,
    savePsd: options.savePsd,
    sourcePixelBatch,
    sourcePixelRecipe,
  });

  console.log(JSON.stringify({
    status: 'ready',
    batchId: batch.batchId,
    itemId: batch.itemId,
    slot: batch.slot,
    taskCount: batch.tasks.length,
    batchJsonPath: normalizeProjectRelativePath({
      filePath: batchJsonPath,
      projectRoot,
    }),
    photoshopScriptPath: normalizeProjectRelativePath({
      filePath: jsxPath,
      projectRoot,
    }),
  }, null, 2));
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function normalizePhotoshopBatch(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => normalizePhotoshopBatch(entry));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => {
        if (typeof entryValue === 'string' && key.endsWith('Path')) {
          return [key, toPhotoshopPath(entryValue)];
        }

        return [key, normalizePhotoshopBatch(entryValue)];
      }),
    );
  }

  return value;
}

function toPhotoshopPath(filePath) {
  return path.resolve(filePath).split(path.sep).join('/');
}

function normalizeProjectRelativePath({ filePath, projectRoot = PROJECT_ROOT }) {
  return path.relative(projectRoot, filePath).split(path.sep).join('/');
}

function resolveProjectPath({
  fieldName,
  inputPath,
  projectRoot,
}) {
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

function createSafePathSegment(value) {
  return readNonEmptyString(value, 'path segment').replaceAll(/[^a-zA-Z0-9._-]/gu, '-');
}

function expandPosePattern(pattern, pose) {
  return pattern.replaceAll('{pose}', pose);
}

function readNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }

  return value;
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relativePath = path.relative(directoryPath, filePath);

  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    assert(error instanceof Error);
    console.error(error.stack ?? error.message);
    process.exitCode = FAILURE_EXIT_CODE;
  });
}

export {
  createPhotoshopSourcePixelBatch,
  createPhotoshopSourcePixelJsx,
  resolvePhotoshopSourcePixelOutputDirectory,
  writePhotoshopSourcePixelWorkbench,
  parseCliOptions,
  SUCCESS_EXIT_CODE,
  FAILURE_EXIT_CODE,
};
