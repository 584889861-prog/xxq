var sourceFile = new File("D:/IDEA/xqq/docs/superpowers/audits/source-pixel-extractions/hairAccessory-red-side-bow-v001/contact-sheet.png");
var psdFile = new File("D:/IDEA/xqq/docs/superpowers/audits/source-pixel-extractions/hairAccessory-red-side-bow-v001/red-side-bow-source-pixel-contact-ps.psd");
var pngFile = new File("D:/IDEA/xqq/docs/superpowers/audits/source-pixel-extractions/hairAccessory-red-side-bow-v001/red-side-bow-source-pixel-contact-ps.png");
var traceFile = new File("D:/IDEA/xqq/docs/superpowers/audits/source-pixel-extractions/hairAccessory-red-side-bow-v001/red-side-bow-photoshop-contact-trace.txt");

function writeTrace(message) {
  traceFile.open("a");
  traceFile.writeln(new Date().toUTCString() + " " + message);
  traceFile.close();
}

writeTrace("open " + sourceFile.fsName);
var documentRef = app.open(sourceFile);

writeTrace("save psd " + psdFile.fsName);
var psdOptions = new PhotoshopSaveOptions();
documentRef.saveAs(psdFile, psdOptions, true, Extension.LOWERCASE);

writeTrace("save png " + pngFile.fsName);
var pngOptions = new PNGSaveOptions();
documentRef.saveAs(pngFile, pngOptions, true, Extension.LOWERCASE);

documentRef.close(SaveOptions.DONOTSAVECHANGES);
writeTrace("done");
