#target photoshop

app.displayDialogs = DialogModes.NO;
app.preferences.rulerUnits = Units.PIXELS;

var sourceItems = [
  {
    name: "idle",
    path: "D:/IDEA/xqq/apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png",
    centerX: 300
  },
  {
    name: "correct",
    path: "D:/IDEA/xqq/apps/web/public/live2d/study-companion/outfits/school-q/q-companion-correct.png",
    centerX: 900
  },
  {
    name: "cheer",
    path: "D:/IDEA/xqq/apps/web/public/live2d/study-companion/outfits/school-q/q-companion-cheer.png",
    centerX: 1500
  },
  {
    name: "thinking",
    path: "D:/IDEA/xqq/apps/web/public/live2d/study-companion/outfits/school-q/q-companion-thinking.png",
    centerX: 2100
  }
];

var outputPsd = File("D:/IDEA/xqq/docs/superpowers/audits/generated-images/2026-07-06-school-q-source-regenerated-v001/school-q-source-ps-contact.psd");
var outputPng = File("D:/IDEA/xqq/docs/superpowers/audits/generated-images/2026-07-06-school-q-source-regenerated-v001/school-q-source-ps-contact.png");
var documentWidth = 2400;
var documentHeight = 1400;
var targetLayerHeight = 1120;
var targetCenterY = 760;

var compareDocument = app.documents.add(
  documentWidth,
  documentHeight,
  72,
  "school-q-source-ps-contact",
  NewDocumentMode.RGB,
  DocumentFill.WHITE
);

function numericBounds(layer) {
  return [
    layer.bounds[0].value,
    layer.bounds[1].value,
    layer.bounds[2].value,
    layer.bounds[3].value
  ];
}

function moveLayerCenter(layer, targetCenterX, targetCenterYValue) {
  var bounds = numericBounds(layer);
  var currentCenterX = (bounds[0] + bounds[2]) / 2;
  var currentCenterY = (bounds[1] + bounds[3]) / 2;
  layer.translate(targetCenterX - currentCenterX, targetCenterYValue - currentCenterY);
}

function addPoseLabel(poseName, xPosition) {
  var textColor = new SolidColor();
  textColor.rgb.red = 24;
  textColor.rgb.green = 24;
  textColor.rgb.blue = 24;

  var textLayer = compareDocument.artLayers.add();
  textLayer.kind = LayerKind.TEXT;
  textLayer.name = "label-" + poseName;
  textLayer.textItem.contents = poseName;
  textLayer.textItem.position = [xPosition - 78, 70];
  textLayer.textItem.size = 34;
  textLayer.textItem.color = textColor;
}

for (var index = 0; index < sourceItems.length; index += 1) {
  var item = sourceItems[index];
  var sourceDocument = app.open(File(item.path));
  sourceDocument.selection.selectAll();
  sourceDocument.selection.copy(true);
  sourceDocument.close(SaveOptions.DONOTSAVECHANGES);

  app.activeDocument = compareDocument;
  compareDocument.paste();
  var poseLayer = compareDocument.activeLayer;
  poseLayer.name = "pose-" + item.name;

  var bounds = numericBounds(poseLayer);
  var layerHeight = bounds[3] - bounds[1];
  var scalePercent = (targetLayerHeight / layerHeight) * 100;
  poseLayer.resize(scalePercent, scalePercent, AnchorPosition.MIDDLECENTER);
  moveLayerCenter(poseLayer, item.centerX, targetCenterY);
  addPoseLabel(item.name, item.centerX);
}

compareDocument.saveAs(outputPsd, new PhotoshopSaveOptions(), true, Extension.LOWERCASE);
compareDocument.saveAs(outputPng, new PNGSaveOptions(), true, Extension.LOWERCASE);
compareDocument.close(SaveOptions.DONOTSAVECHANGES);
