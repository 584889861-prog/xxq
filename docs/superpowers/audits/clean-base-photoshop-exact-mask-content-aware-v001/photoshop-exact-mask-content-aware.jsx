#target photoshop

var taskJsonPath = 'D:/IDEA/xqq/docs/superpowers/audits/clean-base-photoshop-exact-mask-content-aware-v001/photoshop-tasks.json';

function readTasks(jsonPath) {
  var jsonFile = File(jsonPath);
  if (!jsonFile.exists) {
    throw new Error('missing task json: ' + jsonPath);
  }

  jsonFile.open('r');
  var jsonText = jsonFile.read();
  jsonFile.close();
  return eval('(' + jsonText + ')');
}

function ensureParentFolder(filePath) {
  var parentFolder = File(filePath).parent;
  if (!parentFolder.exists) {
    parentFolder.create();
  }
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

function copyMaskToSelection(document, maskPath) {
  var maskDocument = app.open(File(maskPath));
  maskDocument.selection.selectAll();
  maskDocument.selection.copy();
  maskDocument.close(SaveOptions.DONOTSAVECHANGES);

  app.activeDocument = document;
  var maskChannel = document.channels.add();
  maskChannel.name = 'tight-red-side-bow-mask';
  document.activeChannels = [maskChannel];
  document.paste();
  document.selection.load(maskChannel, SelectionType.REPLACE);
  document.activeChannels = [document.channels[0], document.channels[1], document.channels[2]];
  return maskChannel;
}

var originalUnits = app.preferences.rulerUnits;
app.preferences.rulerUnits = Units.PIXELS;

try {
  var tasks = readTasks(taskJsonPath);
  for (var taskIndex = 0; taskIndex < tasks.length; taskIndex += 1) {
    var task = tasks[taskIndex];
    var document = app.open(File(task.basePath));
    var maskChannel = copyMaskToSelection(document, task.maskPath);
    contentAwareFillSelection();
    document.selection.deselect();
    maskChannel.remove();
    savePng(document, task.outputPath);
    document.close(SaveOptions.DONOTSAVECHANGES);
  }
} finally {
  app.preferences.rulerUnits = originalUnits;
}
