app.displayDialogs = DialogModes.NO;
app.preferences.rulerUnits = Units.PIXELS;

var canvasSize = 1024;
var labelHeight = 56;
var gutter = 24;
var poses = ["idle", "correct", "cheer", "thinking"];
var layerBatches = ["top-school-q", "bottom-sport-buruma", "legwear-white-sport-socks", "shoes-uwabaki"];
var documentWidth = canvasSize * 4 + gutter * 5;
var documentHeight = poses.length * (canvasSize + labelHeight + gutter) + gutter;

var auditRoot = "D:/IDEA/xqq/docs/superpowers/audits/source-pixel-extractions/school-q-current-allposes-visible-base-v001/";
var importRoot = auditRoot + "ps-import/";
var psdPath = auditRoot + "school-q-current-allposes-visible-base-v001-photoshop-comparison.psd";
var pngPath = auditRoot + "school-q-current-allposes-visible-base-v001-photoshop-comparison.png";

function addLabel(targetDocument, labelText, x, y) {
  app.activeDocument = targetDocument;
  var labelLayer = targetDocument.artLayers.add();
  labelLayer.kind = LayerKind.TEXT;
  labelLayer.name = "label - " + labelText;
  labelLayer.textItem.contents = labelText;
  labelLayer.textItem.size = 18;
  labelLayer.textItem.position = [x, y];
}

function copyWholeImage(filePath) {
  var sourceDocument = app.open(new File(filePath));
  sourceDocument.selection.selectAll();
  sourceDocument.selection.copy(true);
  sourceDocument.close(SaveOptions.DONOTSAVECHANGES);
}

function pasteImageAt(targetDocument, filePath, layerName, x, y, opacity) {
  copyWholeImage(filePath);
  app.activeDocument = targetDocument;
  targetDocument.paste();
  var pastedLayer = targetDocument.activeLayer;
  pastedLayer.name = layerName;
  pastedLayer.opacity = opacity;
  var layerBounds = pastedLayer.bounds;
  var currentLeft = layerBounds[0].as("px");
  var currentTop = layerBounds[1].as("px");
  pastedLayer.translate(x - currentLeft, y - currentTop);
}

var comparisonDocument = app.documents.add(
  documentWidth,
  documentHeight,
  72,
  "school-q all poses visible-base layer stack comparison",
  NewDocumentMode.RGB,
  DocumentFill.WHITE
);

for (var poseIndex = 0; poseIndex < poses.length; poseIndex += 1) {
  var pose = poses[poseIndex];
  var rowY = gutter + poseIndex * (canvasSize + labelHeight + gutter);
  var imageY = rowY + labelHeight;
  var sourceX = gutter;
  var baseX = canvasSize + gutter * 2;
  var stackX = canvasSize * 2 + gutter * 3;
  var reconstructedX = canvasSize * 3 + gutter * 4;

  addLabel(comparisonDocument, pose + " source", sourceX + 16, rowY + 32);
  addLabel(comparisonDocument, pose + " base-visible", baseX + 16, rowY + 32);
  addLabel(comparisonDocument, pose + " PSD layer stack", stackX + 16, rowY + 32);
  addLabel(comparisonDocument, pose + " reconstructed + diff", reconstructedX + 16, rowY + 32);

  pasteImageAt(comparisonDocument, importRoot + pose + "-source.png", pose + " source", sourceX, imageY, 100);
  pasteImageAt(comparisonDocument, importRoot + pose + "-base-visible.png", pose + " base-visible", baseX, imageY, 100);

  pasteImageAt(comparisonDocument, importRoot + pose + "-base-visible.png", pose + " stack/base-visible", stackX, imageY, 100);
  for (var layerIndex = 0; layerIndex < layerBatches.length; layerIndex += 1) {
    var batchId = layerBatches[layerIndex];
    pasteImageAt(
      comparisonDocument,
      importRoot + pose + "-" + batchId + ".png",
      pose + " stack/" + batchId,
      stackX,
      imageY,
      100
    );
  }

  pasteImageAt(comparisonDocument, importRoot + pose + "-reconstructed.png", pose + " reconstructed", reconstructedX, imageY, 100);
  pasteImageAt(comparisonDocument, importRoot + pose + "-diff.png", pose + " diff overlay", reconstructedX, imageY, 100);
}

comparisonDocument.saveAs(new File(psdPath), new PhotoshopSaveOptions(), true, Extension.LOWERCASE);
comparisonDocument.saveAs(new File(pngPath), new PNGSaveOptions(), true, Extension.LOWERCASE);
comparisonDocument.close(SaveOptions.DONOTSAVECHANGES);
