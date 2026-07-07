#target photoshop
var tasks = [
  {
    "pose": "idle",
    "bbox": [
      581,
      160,
      648,
      242
    ],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-idle.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/base-neutrality-red-side-bow-photoshop-content-aware-v001/q-companion-base-idle.png"
  },
  {
    "pose": "correct",
    "bbox": [
      570,
      152,
      645,
      249
    ],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-correct.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/base-neutrality-red-side-bow-photoshop-content-aware-v001/q-companion-base-correct.png"
  },
  {
    "pose": "cheer",
    "bbox": [
      589,
      134,
      666,
      234
    ],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-cheer.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/base-neutrality-red-side-bow-photoshop-content-aware-v001/q-companion-base-cheer.png"
  },
  {
    "pose": "thinking",
    "bbox": [
      585,
      173,
      654,
      267
    ],
    "basePath": "D:/IDEA/xqq/apps/web/public/live2d/study-companion/base/q-companion-base-thinking.png",
    "outputPath": "D:/IDEA/xqq/docs/superpowers/audits/base-neutrality-red-side-bow-photoshop-content-aware-v001/q-companion-base-thinking.png"
  }
];
var originalUnits = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;
function ensureParentFolder(filePath) {
  var parentFolder = File(filePath).parent;
  if (!parentFolder.exists) parentFolder.create();
}
function savePng(document, outputPath) {
  ensureParentFolder(outputPath);
  var options = new PNGSaveOptions();
  document.saveAs(File(outputPath), options, true, Extension.LOWERCASE);
}
function contentAwareFillSelection() {
  var descriptor = new ActionDescriptor();
  descriptor.putEnumerated(charIDToTypeID('Usng'), charIDToTypeID('FlCn'), stringIDToTypeID('contentAware'));
  descriptor.putUnitDouble(charIDToTypeID('Opct'), charIDToTypeID('#Prc'), 100.0);
  descriptor.putEnumerated(charIDToTypeID('Md  '), charIDToTypeID('BlnM'), charIDToTypeID('Nrml'));
  executeAction(charIDToTypeID('Fl  '), descriptor, DialogModes.NO);
}
try {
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
} finally {
  app.preferences.rulerUnits = originalUnits;
}
