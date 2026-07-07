#target photoshop
var tasks = [
  {
    "pose": "idle",
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-idle.png",
    "maskPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-idle-red-side-bow-mask.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-alpha-v001/q-companion-base-idle.png"
  },
  {
    "pose": "correct",
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-correct.png",
    "maskPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-correct-red-side-bow-mask.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-alpha-v001/q-companion-base-correct.png"
  },
  {
    "pose": "cheer",
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-cheer.png",
    "maskPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-cheer-red-side-bow-mask.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-alpha-v001/q-companion-base-cheer.png"
  },
  {
    "pose": "thinking",
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-thinking.png",
    "maskPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-request-packages/2026-07-06-clean-base-red-side-bow-removal-v001/masks/q-companion-base-thinking-red-side-bow-mask.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-alpha-v001/q-companion-base-thinking.png"
  }
];
var resultJsonPath = "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-alpha-v001/photoshop-alpha-mask-content-aware-result.json";
var traceLogPath = "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-alpha-v001/photoshop-alpha-mask-content-aware-trace.txt";
var originalUnits = app.preferences.rulerUnits;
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
  ensureParentFolder(traceLogPath);
  var traceFile = File(traceLogPath);
  traceFile.encoding = "UTF8";
  traceFile.open("a");
  traceFile.writeln(new Date().toUTCString() + " " + message);
  traceFile.close();
}

function quoteJsonString(value) {
  return "\"" + String(value).split("\\").join("\\\\").split("\"").join("\\\"") + "\"";
}

function stringifyJson(value) {
  if (typeof JSON !== "undefined" && JSON.stringify) {
    return JSON.stringify(value, null, 2);
  }
  var parts = [];
  for (var key in value) {
    if (value.hasOwnProperty(key)) {
      parts.push(quoteJsonString(key) + ": " + quoteJsonString(value[key]));
    }
  }
  return "{" + parts.join(",") + "}";
}

function savePng(document, outputPath) {
  ensureParentFolder(outputPath);
  var options = new PNGSaveOptions();
  document.saveAs(File(outputPath), options, true, Extension.LOWERCASE);
}

function contentAwareFillSelection() {
  var descriptor = new ActionDescriptor();
  descriptor.putEnumerated(charIDToTypeID("Usng"), charIDToTypeID("FlCn"), stringIDToTypeID("contentAware"));
  descriptor.putUnitDouble(charIDToTypeID("Opct"), charIDToTypeID("#Prc"), 100.0);
  descriptor.putEnumerated(charIDToTypeID("Md  "), charIDToTypeID("BlnM"), charIDToTypeID("Nrml"));
  executeAction(charIDToTypeID("Fl  "), descriptor, DialogModes.NO);
}

function loadSelectionFromMask(document, maskPath) {
  var maskDocument = app.open(File(maskPath));
  maskDocument.selection.selectAll();
  maskDocument.selection.copy(true);
  maskDocument.close(SaveOptions.DONOTSAVECHANGES);

  app.activeDocument = document;
  var maskChannel = document.channels.add();
  maskChannel.name = "clean-base-red-side-bow-mask";
  document.activeChannels = [maskChannel];
  document.paste();
  document.selection.load(maskChannel, SelectionType.REPLACE);
  document.activeChannels = [document.channels[0], document.channels[1], document.channels[2]];
  maskChannel.remove();
}

var processedTasks = [];
try {
  writeTextFile(traceLogPath, "");
  for (var index = 0; index < tasks.length; index += 1) {
    var task = tasks[index];
    appendTrace("start " + task.pose);
    var document = app.open(File(task.basePath));
    loadSelectionFromMask(document, task.maskPath);
    contentAwareFillSelection();
    document.selection.deselect();
    savePng(document, task.outputPath);
    document.close(SaveOptions.DONOTSAVECHANGES);
    processedTasks.push({
      pose: task.pose,
      basePath: task.basePath,
      maskPath: task.maskPath,
      outputPath: task.outputPath,
      status: "written"
    });
    appendTrace("finish " + task.pose);
  }
  writeTextFile(resultJsonPath, stringifyJson({
    status: "pass",
    processedTaskCount: processedTasks.length
  }));
} catch (error) {
  writeTextFile(resultJsonPath, stringifyJson({
    status: "fail",
    message: String(error),
    processedTaskCount: processedTasks.length
  }));
  throw error;
} finally {
  app.preferences.rulerUnits = originalUnits;
}
