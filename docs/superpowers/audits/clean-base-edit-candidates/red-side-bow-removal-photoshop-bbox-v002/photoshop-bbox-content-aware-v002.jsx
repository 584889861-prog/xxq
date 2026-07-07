#target photoshop
var tasks = [
  {
    "pose": "idle",
    "bbox": [560, 146, 666, 272],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-idle.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-bbox-v002/q-companion-base-idle.png"
  },
  {
    "pose": "correct",
    "bbox": [552, 131, 659, 262],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-correct.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-bbox-v002/q-companion-base-correct.png"
  },
  {
    "pose": "cheer",
    "bbox": [575, 118, 682, 247],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-cheer.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-bbox-v002/q-companion-base-cheer.png"
  },
  {
    "pose": "thinking",
    "bbox": [564, 157, 670, 282],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-thinking.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-bbox-v002/q-companion-base-thinking.png"
  }
];
var resultJsonPath = "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-bbox-v002/photoshop-bbox-content-aware-v002-result.json";
var traceLogPath = "D:/IDEA/xqq/docs/superpowers/audits/clean-base-edit-candidates/red-side-bow-removal-photoshop-bbox-v002/photoshop-bbox-content-aware-v002-trace.txt";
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

try {
  writeTextFile(traceLogPath, "");
  for (var index = 0; index < tasks.length; index += 1) {
    var task = tasks[index];
    var document = app.open(File(task.basePath));
    var left = task.bbox[0];
    var top = task.bbox[1];
    var right = task.bbox[2];
    var bottom = task.bbox[3];
    document.selection.select([[left, top], [right, top], [right, bottom], [left, bottom]]);
    contentAwareFillSelection();
    document.selection.deselect();
    savePng(document, task.outputPath);
    document.close(SaveOptions.DONOTSAVECHANGES);
  }
  writeTextFile(resultJsonPath, "{\"status\":\"pass\",\"processedTaskCount\":4}");
} catch (error) {
  writeTextFile(resultJsonPath, "{\"status\":\"fail\",\"message\":\"" + String(error) + "\"}");
  throw error;
} finally {
  app.preferences.rulerUnits = originalUnits;
}
