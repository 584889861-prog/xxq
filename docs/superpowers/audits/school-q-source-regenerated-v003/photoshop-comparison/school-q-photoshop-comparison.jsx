#target photoshop

app.displayDialogs = DialogModes.NO;
app.preferences.rulerUnits = Units.PIXELS;

var auditRoot = 'D:/IDEA/xqq/docs/superpowers/audits/school-q-source-regenerated-v003/photoshop-comparison';
var sourceRoot = 'D:/IDEA/xqq/apps/web/public/live2d/study-companion/outfits/school-q';
var oldBaseRoot = 'D:/IDEA/xqq/apps/web/public/live2d/study-companion/base-visible/school-q';
var poses = ['idle', 'correct', 'cheer', 'thinking'];
var columnWidth = 500;
var rowHeight = 620;
var marginTop = 72;
var labelOffsetY = 34;
var imageMaxHeight = 500;
var documentWidth = columnWidth * poses.length;
var documentHeight = rowHeight * 2;

var comparisonDocument = app.documents.add(
  documentWidth,
  documentHeight,
  72,
  'school-q regenerated source vs stale base-visible',
  NewDocumentMode.RGB,
  DocumentFill.WHITE
);

function addLabel(text, x, y) {
  var labelLayer = comparisonDocument.artLayers.add();
  labelLayer.kind = LayerKind.TEXT;
  labelLayer.name = 'label - ' + text;
  labelLayer.textItem.contents = text;
  labelLayer.textItem.size = 24;
  labelLayer.textItem.position = [x, y];
  return labelLayer;
}

function copyImageLayer(imagePath, layerName) {
  var imageDocument = app.open(new File(imagePath));
  imageDocument.selection.selectAll();
  imageDocument.selection.copy();
  imageDocument.close(SaveOptions.DONOTSAVECHANGES);
  app.activeDocument = comparisonDocument;
  comparisonDocument.paste();
  comparisonDocument.activeLayer.name = layerName;
  return comparisonDocument.activeLayer;
}

function getLayerBoundsPixels(layer) {
  var bounds = layer.bounds;
  return {
    left: bounds[0].as('px'),
    top: bounds[1].as('px'),
    right: bounds[2].as('px'),
    bottom: bounds[3].as('px')
  };
}

function placeLayer(layer, targetCenterX, targetTopY) {
  var bounds = getLayerBoundsPixels(layer);
  var width = bounds.right - bounds.left;
  var height = bounds.bottom - bounds.top;
  var scalePercent = (imageMaxHeight / height) * 100;
  layer.resize(scalePercent, scalePercent, AnchorPosition.TOPLEFT);
  bounds = getLayerBoundsPixels(layer);
  width = bounds.right - bounds.left;
  var targetLeft = targetCenterX - width / 2;
  layer.translate(targetLeft - bounds.left, targetTopY - bounds.top);
}

for (var poseIndex = 0; poseIndex < poses.length; poseIndex += 1) {
  var pose = poses[poseIndex];
  var columnLeft = poseIndex * columnWidth;
  var centerX = columnLeft + columnWidth / 2;
  addLabel('new source / ' + pose, columnLeft + 24, labelOffsetY);
  addLabel('stale base-visible / ' + pose, columnLeft + 24, rowHeight + labelOffsetY);

  var newLayer = copyImageLayer(sourceRoot + '/q-companion-' + pose + '.png', 'new source - ' + pose);
  placeLayer(newLayer, centerX, marginTop);

  var staleLayer = copyImageLayer(
    oldBaseRoot + '/q-companion-base-visible-' + pose + '.png',
    'stale base-visible - ' + pose
  );
  placeLayer(staleLayer, centerX, rowHeight + marginTop);
}

var psdSaveOptions = new PhotoshopSaveOptions();
comparisonDocument.saveAs(new File(auditRoot + '/school-q-photoshop-comparison.psd'), psdSaveOptions, true, Extension.LOWERCASE);

var pngSaveOptions = new PNGSaveOptions();
comparisonDocument.saveAs(new File(auditRoot + '/school-q-photoshop-comparison.png'), pngSaveOptions, true, Extension.LOWERCASE);
comparisonDocument.close(SaveOptions.DONOTSAVECHANGES);
