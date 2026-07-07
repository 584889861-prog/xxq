app.displayDialogs = DialogModes.NO;
app.preferences.rulerUnits = Units.PIXELS;

var canvasSize = 1024;
var labelHeight = 56;
var gutter = 24;
var documentWidth = canvasSize * 4 + gutter * 5;
var documentHeight = canvasSize + labelHeight + gutter * 2;

var auditRoot = "D:/IDEA/xqq/docs/superpowers/audits/source-pixel-extractions/school-q-idle-v003-visible-base-v001/";
var importRoot = auditRoot + "ps-import/";
var sourcePath = importRoot + "source.png";
var baseVisiblePath = importRoot + "base-visible.png";
var topPath = importRoot + "top-school-q.png";
var bottomPath = importRoot + "bottom-sport-buruma.png";
var legwearPath = importRoot + "legwear-white-sport-socks.png";
var shoesPath = importRoot + "shoes-uwabaki.png";
var reconstructedPath = importRoot + "reconstructed.png";
var diffPath = importRoot + "diff.png";
var psdPath = auditRoot + "school-q-idle-v003-visible-base-v001-photoshop-comparison.psd";
var pngPath = auditRoot + "school-q-idle-v003-visible-base-v001-photoshop-comparison.png";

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
  "school-q idle visible base source-layer comparison",
  NewDocumentMode.RGB,
  DocumentFill.WHITE
);

var rowY = gutter;
var imageY = rowY + labelHeight;
var sourceX = gutter;
var baseX = canvasSize + gutter * 2;
var stackX = canvasSize * 2 + gutter * 3;
var reconstructedX = canvasSize * 3 + gutter * 4;

addLabel(comparisonDocument, "source outfit v003", sourceX + 16, rowY + 32);
addLabel(comparisonDocument, "base-visible source minus clothes", baseX + 16, rowY + 32);
addLabel(comparisonDocument, "PSD layer stack", stackX + 16, rowY + 32);
addLabel(comparisonDocument, "reconstructed plus diff", reconstructedX + 16, rowY + 32);

pasteImageAt(comparisonDocument, sourcePath, "source outfit v003", sourceX, imageY, 100);
pasteImageAt(comparisonDocument, baseVisiblePath, "base-visible", baseX, imageY, 100);

pasteImageAt(comparisonDocument, baseVisiblePath, "stack/base-visible", stackX, imageY, 100);
pasteImageAt(comparisonDocument, topPath, "stack/top-school-q", stackX, imageY, 100);
pasteImageAt(comparisonDocument, bottomPath, "stack/bottom-sport-buruma", stackX, imageY, 100);
pasteImageAt(comparisonDocument, legwearPath, "stack/legwear-white-sport-socks", stackX, imageY, 100);
pasteImageAt(comparisonDocument, shoesPath, "stack/shoes-uwabaki", stackX, imageY, 100);

pasteImageAt(comparisonDocument, reconstructedPath, "reconstructed", reconstructedX, imageY, 100);
pasteImageAt(comparisonDocument, diffPath, "diff overlay", reconstructedX, imageY, 100);

comparisonDocument.saveAs(new File(psdPath), new PhotoshopSaveOptions(), true, Extension.LOWERCASE);
comparisonDocument.saveAs(new File(pngPath), new PNGSaveOptions(), true, Extension.LOWERCASE);
comparisonDocument.close(SaveOptions.DONOTSAVECHANGES);
