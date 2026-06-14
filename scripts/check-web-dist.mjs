import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import process from 'node:process';

const INDEX_HTML_CANDIDATES = [
  resolve(process.cwd(), 'dist/index.html'),
  resolve(process.cwd(), 'apps/web/dist/index.html'),
];
const STYLESHEET_LINK_PATTERN = /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+\.css)["'][^>]*>/giu;
const REQUIRED_GLOBAL_STYLE_MARKERS = [
  '.loginShell',
  '.desktopLoginPage',
  '.proAppShell',
];

const indexHtmlPath = INDEX_HTML_CANDIDATES.find((candidatePath) => existsSync(candidatePath));

if (!indexHtmlPath) {
  fail(`Cannot find web dist index.html from ${process.cwd()}`);
}

const indexHtml = readFileSync(indexHtmlPath, 'utf8');
const stylesheetPaths = Array.from(
  indexHtml.matchAll(STYLESHEET_LINK_PATTERN),
  (match) => match[1],
);

if (stylesheetPaths.length === 0) {
  fail('Web dist index.html does not reference any stylesheet. Check apps/web/src/app.tsx casing and styles.css import.');
}

const distDirectory = resolve(indexHtmlPath, '..');
const stylesheetFiles = stylesheetPaths.map((stylesheetPath) => {
  const fileName = basename(stylesheetPath.split('?')[0]);
  return resolve(distDirectory, fileName);
});

for (const stylesheetFile of stylesheetFiles) {
  if (!existsSync(stylesheetFile)) {
    fail(`Web dist stylesheet is missing: ${stylesheetFile}`);
  }
}

const hasGlobalStyles = stylesheetFiles.some((stylesheetFile) => {
  const stylesheetText = readFileSync(stylesheetFile, 'utf8');
  return REQUIRED_GLOBAL_STYLE_MARKERS.every((marker) => stylesheetText.includes(marker));
});

if (!hasGlobalStyles) {
  fail(`Web dist stylesheet does not contain required global styles: ${REQUIRED_GLOBAL_STYLE_MARKERS.join(', ')}`);
}

process.stdout.write('Web dist stylesheet check passed\n');

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
