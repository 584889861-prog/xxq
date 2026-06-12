import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const INDEX_HTML_CANDIDATES = [
  resolve(process.cwd(), 'dist/index.html'),
  resolve(process.cwd(), 'apps/web/dist/index.html'),
];
const EMPTY_ROOT_MARKUP = '<div id="root"></div>';
const BOOT_LOADING_MARKUP = [
  '<div class="appBootLoading" role="status" aria-live="polite">',
  '<div class="appBootLoadingMark">HCIP</div>',
  '<div class="appBootLoadingText">正在加载题库</div>',
  '<div class="appBootLoadingBar"><span></span></div>',
  '</div>',
].join('');

const indexHtmlPath = INDEX_HTML_CANDIDATES.find((candidatePath) => existsSync(candidatePath));

if (!indexHtmlPath) {
  throw new Error(`Cannot find web dist index.html from ${process.cwd()}`);
}

const indexHtml = readFileSync(indexHtmlPath, 'utf8');

if (indexHtml.includes(BOOT_LOADING_MARKUP)) {
  process.stdout.write(`Boot loading placeholder already exists in ${indexHtmlPath}\n`);
  process.exit(0);
}

if (!indexHtml.includes(EMPTY_ROOT_MARKUP)) {
  throw new Error(`Cannot find empty root marker in ${indexHtmlPath}`);
}

writeFileSync(
  indexHtmlPath,
  indexHtml.replace(EMPTY_ROOT_MARKUP, `<div id="root">${BOOT_LOADING_MARKUP}</div>`),
);

process.stdout.write(`Injected boot loading placeholder into ${indexHtmlPath}\n`);
