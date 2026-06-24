import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const INDEX_HTML_CANDIDATES = [
  resolve(process.cwd(), 'dist/index.html'),
  resolve(process.cwd(), 'apps/web/dist/index.html'),
];
const EMPTY_ROOT_MARKUP = '<div id="root"></div>';
const INITIAL_BOOT_LOADING_PROGRESS = 12;
const BOOT_LOADING_PROGRESS_SCRIPT = [
  '<script>',
  '(function(){',
  'var progress=12;',
  'var progressElement=document.querySelector(".appBootLoadingProgress");',
  'var barElement=document.querySelector(".appBootLoadingBar");',
  'var fillElement=document.querySelector(".appBootLoadingBar span");',
  'function setProgress(nextProgress){',
  'progress=Math.max(progress,Math.min(99,Math.round(nextProgress)));',
  'if(progressElement){progressElement.textContent=progress+"%";}',
  'if(barElement){barElement.setAttribute("aria-valuenow",String(progress));}',
  'if(fillElement){fillElement.style.width=progress+"%";}',
  '}',
  'window.__xqqStudyBootLoadingProgress__=setProgress;',
  'var timerId=window.setInterval(function(){',
  'if(progress>=88){window.clearInterval(timerId);return;}',
  'setProgress(progress+(progress<54?7:3));',
  '},600);',
  'window.addEventListener("DOMContentLoaded",function(){setProgress(58);},{once:true});',
  'window.addEventListener("load",function(){setProgress(76);},{once:true});',
  '}());',
  '</script>',
].join('');
const BOOT_LOADING_MARKUP = [
  '<div class="appBootLoading" role="status" aria-live="polite">',
  '<div class="appBootLoadingMark">HCIP</div>',
  '<div class="appBootLoadingText">正在加载题库</div>',
  `<div class="appBootLoadingBar" role="progressbar" aria-label="加载进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${INITIAL_BOOT_LOADING_PROGRESS}"><span style="width:${INITIAL_BOOT_LOADING_PROGRESS}%"></span></div>`,
  `<div class="appBootLoadingProgress">${INITIAL_BOOT_LOADING_PROGRESS}%</div>`,
  '</div>',
].join('');
const LEGACY_BOOT_LOADING_MARKUP = [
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

if (indexHtml.includes(LEGACY_BOOT_LOADING_MARKUP)) {
  writeFileSync(
    indexHtmlPath,
    indexHtml.replace(LEGACY_BOOT_LOADING_MARKUP, `${BOOT_LOADING_MARKUP}${BOOT_LOADING_PROGRESS_SCRIPT}`),
  );
  process.stdout.write(`Updated boot loading placeholder in ${indexHtmlPath}\n`);
  process.exit(0);
}

if (!indexHtml.includes(EMPTY_ROOT_MARKUP)) {
  throw new Error(`Cannot find empty root marker in ${indexHtmlPath}`);
}

writeFileSync(
  indexHtmlPath,
  indexHtml.replace(EMPTY_ROOT_MARKUP, `<div id="root">${BOOT_LOADING_MARKUP}</div>${BOOT_LOADING_PROGRESS_SCRIPT}`),
);

process.stdout.write(`Injected boot loading placeholder into ${indexHtmlPath}\n`);
