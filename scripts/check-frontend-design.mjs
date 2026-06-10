import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB_SOURCE_DIR = path.join(PROJECT_ROOT, 'apps', 'web', 'src');
const APP_FILE = path.join(WEB_SOURCE_DIR, 'App.tsx');
const STYLE_FILE = path.join(WEB_SOURCE_DIR, 'styles.css');
const MOTION_FILE = path.join(WEB_SOURCE_DIR, 'motion.tsx');
const RESPONSIVE_FILE = path.join(WEB_SOURCE_DIR, 'responsive.ts');
const SPEC_FILE = path.join(PROJECT_ROOT, 'docs', 'frontend-design-spec.md');
const SOURCE_FILE_EXTENSIONS = new Set(['.ts', '.tsx']);
const FORBIDDEN_SOURCE_EXCLUDED_FILES = new Set([
  MOTION_FILE,
]);

const REQUIRED_APP_IMPORTS = [
  'ahooks',
  '@ant-design/pro-components',
  'antd-mobile',
  '@ant-design/charts',
  './motion',
  './responsive',
];

const REQUIRED_APP_PATTERNS = [
  { name: 'PC 端 ProLayout', pattern: /\bProLayout\b/u },
  { name: 'PC 端 PageContainer', pattern: /\bPageContainer\b/u },
  { name: '移动端 NavBar', pattern: /\bNavBar\b/u },
  { name: '移动端 TabBar', pattern: /\bTabBar\b/u },
  { name: 'Ant Design Charts 图表', pattern: /\b(Column|Gauge|Line)\b/u },
  { name: 'Ant Motion 页面动效', pattern: /\bMotionPage\b/u },
  { name: 'Ant Motion 列表动效', pattern: /\bMotionList\b/u },
];

const REQUIRED_MOTION_PATTERNS = [
  { name: 'QueueAnim 队列动效', pattern: /from 'rc-queue-anim'/u },
  { name: 'TweenOne 补间动效', pattern: /from 'rc-tween-one'/u },
  { name: 'ahooks 事件监听', pattern: /\buseEventListener\b/u },
  { name: '减少动态效果兼容', pattern: /prefers-reduced-motion/u },
];

const REQUIRED_RESPONSIVE_PATTERNS = [
  { name: 'ahooks 响应式封装', pattern: /from 'ahooks'/u },
  { name: '响应式配置', pattern: /\bconfigResponsive\b/u },
  { name: '移动端断点常量', pattern: /\bMOBILE_BREAKPOINT_PX\b/u },
  { name: '移动端判断 Hook', pattern: /\buseIsMobile\b/u },
];

const FORBIDDEN_APP_PATTERNS = [
  { name: '原生 button', pattern: /<button\b/u },
  { name: '原生 input', pattern: /<input\b/u },
  { name: '原生 select', pattern: /<select\b/u },
  { name: '原生 textarea', pattern: /<textarea\b/u },
  { name: '旧 shell class', pattern: /className=["'`{][^"'`}]*\bshell\b/u },
  { name: '旧 sidebar class', pattern: /className=["'`{][^"'`}]*\bsidebar\b/u },
  { name: '旧 brand class', pattern: /className=["'`{][^"'`}]*\bbrand\b/u },
  { name: '旧 mobileMorePanel class', pattern: /mobileMorePanel/u },
  { name: '旧手写图表 class', pattern: /dashboardTrend|dashboardBar|dashboardChartPanel|barRow|barList/u },
  { name: '业务手写 matchMedia', pattern: /\bmatchMedia\b/u },
  { name: '业务自研媒体查询 Hook', pattern: /\buseMediaQuery\b/u },
  { name: '业务手写事件订阅', pattern: /\b(?:addEventListener|removeEventListener)\b/u },
];

const FORBIDDEN_STYLE_PATTERNS = [
  { name: '旧 shell 样式', pattern: /\.shell\b/u },
  { name: '旧 sidebar 样式', pattern: /\.sidebar\b/u },
  { name: '旧 main 样式', pattern: /\.main\b/u },
  { name: '旧 brand 样式', pattern: /\.brand\b/u },
  { name: '旧 mobileMorePanel 样式', pattern: /\.mobileMorePanel\b/u },
  { name: '旧 dashboardChartGrid 样式', pattern: /\.dashboardChartGrid(?!Pro)\b/u },
  { name: '旧手写图表样式', pattern: /dashboardTrend|dashboardBar|dashboardChartPanel|barRow|barList/u },
];

const REQUIRED_SPEC_PATTERNS = [
  { name: 'Ant Design Pro 约束', pattern: /Ant Design Pro/u },
  { name: 'Ant Design Mobile 约束', pattern: /Ant Design Mobile/u },
  { name: 'Ant Design Charts 约束', pattern: /Ant Design Charts/u },
  { name: 'Ant Motion 约束', pattern: /Ant Motion/u },
  { name: 'ahooks 约束', pattern: /ahooks/u },
  { name: '设计原则', pattern: /亲密性|直截了当|足不出户|简化交互/u },
];

const failures = [];

function readRequiredText(filePath) {
  if (!fs.existsSync(filePath)) {
    failures.push(`缺少文件：${path.relative(PROJECT_ROOT, filePath)}`);
    return '';
  }

  return fs.readFileSync(filePath, 'utf8');
}

function readSourceTreeText(directoryPath, excludedFiles = new Set()) {
  return collectSourceFiles(directoryPath)
    .filter((filePath) => !excludedFiles.has(filePath))
    .map((filePath) => fs.readFileSync(filePath, 'utf8'))
    .join('\n');
}

function collectSourceFiles(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    failures.push(`缺少目录：${path.relative(PROJECT_ROOT, directoryPath)}`);
    return [];
  }

  const files = [];
  const entries = fs.readdirSync(directoryPath, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(entryPath));
      continue;
    }

    if (SOURCE_FILE_EXTENSIONS.has(path.extname(entry.name))) {
      files.push(entryPath);
    }
  }
  return files;
}

function assertIncludesEvery(sourceText, sourceName, requiredValues) {
  for (const requiredValue of requiredValues) {
    if (!sourceText.includes(requiredValue)) {
      failures.push(`${sourceName} 缺少依赖约束：${requiredValue}`);
    }
  }
}

function assertMatchesEvery(sourceText, sourceName, requiredPatterns) {
  for (const item of requiredPatterns) {
    if (!item.pattern.test(sourceText)) {
      failures.push(`${sourceName} 缺少：${item.name}`);
    }
  }
}

function assertMatchesNone(sourceText, sourceName, forbiddenPatterns) {
  for (const item of forbiddenPatterns) {
    if (item.pattern.test(sourceText)) {
      failures.push(`${sourceName} 命中禁用项：${item.name}`);
    }
  }
}

readRequiredText(APP_FILE);
const sourceText = readSourceTreeText(WEB_SOURCE_DIR);
const businessSourceText = readSourceTreeText(WEB_SOURCE_DIR, FORBIDDEN_SOURCE_EXCLUDED_FILES);
const styleText = readRequiredText(STYLE_FILE);
const specText = readRequiredText(SPEC_FILE);
const motionText = readRequiredText(MOTION_FILE);
const responsiveText = readRequiredText(RESPONSIVE_FILE);

assertIncludesEvery(sourceText, 'web/src', REQUIRED_APP_IMPORTS);
assertMatchesEvery(sourceText, 'web/src', REQUIRED_APP_PATTERNS);
assertMatchesNone(businessSourceText, 'web/src', FORBIDDEN_APP_PATTERNS);
assertMatchesNone(styleText, 'styles.css', FORBIDDEN_STYLE_PATTERNS);
assertMatchesEvery(specText, 'frontend-design-spec.md', REQUIRED_SPEC_PATTERNS);
assertMatchesEvery(motionText, 'motion.tsx', REQUIRED_MOTION_PATTERNS);
assertMatchesEvery(responsiveText, 'responsive.ts', REQUIRED_RESPONSIVE_PATTERNS);

if (failures.length > 0) {
  console.error('前端设计规范检查失败：');
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log('前端设计规范检查通过');
