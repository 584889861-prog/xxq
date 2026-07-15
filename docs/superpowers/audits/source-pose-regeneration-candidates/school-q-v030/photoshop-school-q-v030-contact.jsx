#target photoshop

app.displayDialogs = DialogModes.NO;
app.preferences.rulerUnits = Units.PIXELS;

var projectRoot = "D:/IDEA/xqq";
var evidenceRoot = projectRoot + "/docs/superpowers/audits/source-pose-regeneration-candidates/school-q-v030";
var runtimeRoot = projectRoot + "/apps/web/public/live2d/study-companion/outfits/school-q";
var outputPath = evidenceRoot + "/school-q-v030-photoshop-contact.png";
var resultPath = evidenceRoot + "/school-q-v030-photoshop-contact-result.json";

var poses = [
  { id: "idle", x: 0, y: 0, visibleLeft: 361, visibleTop: 112 },
  { id: "correct", x: 1024, y: 0, visibleLeft: 376, visibleTop: 112 },
  { id: "cheer", x: 0, y: 1024, visibleLeft: 302, visibleTop: 112 },
  { id: "thinking", x: 1024, y: 1024, visibleLeft: 408, visibleTop: 112 }
];

function ensureParentFolder(filePath) {
  var file = File(filePath);
  var folder = file.parent;
  if (!folder.exists) {
    folder.create();
  }
}

function writeTextFile(filePath, content) {
  ensureParentFolder(filePath);
  var file = File(filePath);
  file.encoding = "UTF-8";
  file.open("w");
  file.write(content);
  file.close();
}

function escapeJson(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, "\\\"")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
}

function savePng(document, filePath) {
  ensureParentFolder(filePath);
  var pngOptions = new PNGSaveOptions();
  document.saveAs(File(filePath), pngOptions, true, Extension.LOWERCASE);
}

function placeFileAsLayer(targetDocument, filePath, layerName, x, y, visibleLeft, visibleTop) {
  app.activeDocument = targetDocument;
  var descriptor = new ActionDescriptor();
  descriptor.putPath(charIDToTypeID("null"), File(filePath));
  descriptor.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
  var offsetDescriptor = new ActionDescriptor();
  offsetDescriptor.putUnitDouble(charIDToTypeID("Hrzn"), charIDToTypeID("#Pxl"), 0);
  offsetDescriptor.putUnitDouble(charIDToTypeID("Vrtc"), charIDToTypeID("#Pxl"), 0);
  descriptor.putObject(charIDToTypeID("Ofst"), charIDToTypeID("Ofst"), offsetDescriptor);
  executeAction(charIDToTypeID("Plc "), descriptor, DialogModes.NO);
  var layer = targetDocument.activeLayer;
  layer.name = layerName;
  var bounds = layer.bounds;
  var left = bounds[0].as("px");
  var top = bounds[1].as("px");
  layer.translate((x + visibleLeft) - left, (y + visibleTop) - top);
  return layer;
}

function boundsToJson(layer) {
  var bounds = layer.bounds;
  return "[" +
    Math.round(bounds[0].as("px")) + "," +
    Math.round(bounds[1].as("px")) + "," +
    Math.round(bounds[2].as("px")) + "," +
    Math.round(bounds[3].as("px")) +
  "]";
}

var contactDocument = null;
var resultItems = [];

try {
  contactDocument = app.documents.add(
    2048,
    2048,
    72,
    "school-q-v030-photoshop-contact",
    NewDocumentMode.RGB,
    DocumentFill.WHITE
  );

  for (var index = 0; index < poses.length; index += 1) {
    var pose = poses[index];
    var sourcePath = runtimeRoot + "/q-companion-" + pose.id + ".png";
    var layer = placeFileAsLayer(
      contactDocument,
      sourcePath,
      pose.id,
      pose.x,
      pose.y,
      pose.visibleLeft,
      pose.visibleTop
    );
    resultItems.push(
      "{\"pose\":\"" + escapeJson(pose.id) + "\",\"sourcePath\":\"" +
      escapeJson(sourcePath) + "\",\"layerBounds\":" + boundsToJson(layer) + "}"
    );
  }

  savePng(contactDocument, outputPath);
  writeTextFile(
    resultPath,
    "{\"status\":\"pass\",\"tool\":\"Adobe Photoshop 2026 COM\",\"outputPath\":\"" +
      escapeJson(outputPath) + "\",\"items\":[" + resultItems.join(",") + "]}"
  );
  contactDocument.close(SaveOptions.DONOTSAVECHANGES);
} catch (error) {
  if (contactDocument) {
    try {
      contactDocument.close(SaveOptions.DONOTSAVECHANGES);
    } catch (closeError) {
    }
  }
  writeTextFile(
    resultPath,
    "{\"status\":\"fail\",\"error\":\"" + escapeJson(error.message || error) + "\"}"
  );
  throw error;
}
