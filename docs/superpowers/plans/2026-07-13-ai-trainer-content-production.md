# 人工智能训练师 500 题内容生产实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立可审计的逐题内容生产管线，并为 500 道人工智能训练师题完成双代理复核、权威证据、教学图、答案纠错和结构化编译。

**Architecture:** 每道题使用独立目录保存作者分析、独立作答、复核、裁决、证据和视觉资产；编译器只接受通过哈希、证据、视觉和独立复核门禁的内容。正式运行产物包括 raw 题库、分类、单一结构化解析索引、题图、纠错报告、疑义报告和编译 manifest。

**Tech Stack:** Node.js ESM、JSON Schema、node:test、Vitest、SHA-256、imagegen、官方网页/PDF/课件证据、WebP/PNG

## Global Constraints

- 目标题库固定为 `examId=2026070501`、500 题、300 单选、70 多选、130 判断。
- 每个子代理一次只处理一道题；作者、复核者和裁决者必须是不同代理。
- 当前并发上限为 3 个工作代理，不把多题合并到一个代理任务。
- 原题、全部选项和原答案参与输入哈希；哈希不一致即拒绝合并。
- 资料优先级：原始题源、本地 AI 课件、人社部国家职业标准、人社部公开课程、官方竞赛技术文件、国家标准/官方技术文档、生图。
- 每题至少一张有效教学图；无合适课件图时必须调用 imagegen 生成板书图。
- 板书图必须表达流程、结构、层级、对比或数据关系，纯文字海报不合格。
- 原始证据截图和生成源文件保留在单题审计目录；正式图片统一输出为 `data/raw/images/ai-trainer-qNNN-teaching.webp`。
- 修正答案必须同步 `referenceAnswer`、`options[].isReference`、`answerText`、`answerHtml`、解析结论和分类标签。
- `ambiguous` 或未解决 `answer-error` 的 `gradingAnswer` 必须为 `null`，并从普通计分练习排除。
- 旧 `D:\IDEA\xqq-ai-question-bank\tmp` 产物只能作为未验证草稿线索，不能直接成为正式内容。
- 不使用云效，不推送 Codeup。
- 每个需要调用 imagegen 的作者代理必须先读取 `imagegen` 技能，并在生成后把项目使用资产保存到本工作树。

---

### Task 1: 建立内容目录、Schema、提示词和来源目录

**Files:**
- Create: `data/ai-trainer-content/README.md`
- Create: `data/ai-trainer-content/source-catalog.json`
- Create: `data/ai-trainer-content/pilot-question-numbers.json`
- Create: `data/ai-trainer-content/schemas/analysis.schema.json`
- Create: `data/ai-trainer-content/schemas/reviewer-independent-answer.schema.json`
- Create: `data/ai-trainer-content/schemas/review.schema.json`
- Create: `data/ai-trainer-content/schemas/adjudication.schema.json`
- Create: `data/ai-trainer-content/schemas/content.schema.json`
- Create: `data/ai-trainer-content/prompts/author.md`
- Create: `data/ai-trainer-content/prompts/reviewer-independent-answer.md`
- Create: `data/ai-trainer-content/prompts/reviewer.md`
- Create: `data/ai-trainer-content/prompts/adjudicator.md`
- Create: `scripts/ai-trainer-content/schema.test.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: five versioned JSON Schemas with `$id` and `schemaVersion=1`
- Produces: pilot list `[1,39,98,237,244,310,318,346,353,442,459,468,476,484,489]`
- Produces: source catalog entries with stable `sourceId`

- [ ] **Step 1: 写 Schema 失败测试**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const schemaNames = [
  'analysis',
  'reviewer-independent-answer',
  'review',
  'adjudication',
  'content',
];

test('defines every versioned AI trainer content schema', async () => {
  for (const schemaName of schemaNames) {
    const schema = JSON.parse(await readFile(`data/ai-trainer-content/schemas/${schemaName}.schema.json`, 'utf8'));
    assert.equal(schema.type, 'object');
    assert.equal(schema.additionalProperties, false);
    assert.ok(schema.required.includes('schemaVersion'));
  }
});
```

- [ ] **Step 2: 验证测试先失败**

Run: `node --test scripts/ai-trainer-content/schema.test.mjs`

Expected: FAIL，Schema 文件不存在。

- [ ] **Step 3: 写完整字段契约与代理提示词**

`analysis.schema.json` 必须要求：`questionNumber`、`inputContentHash`、`authorAgent`、`classification`、`answerDecision`、`explanation`、`evidence`、`visualExplanation`。`review.schema.json` 必须要求 `reviewerAgent`、`reviewedContentHash`、逐项门禁和 `verdict`；裁决文件必须要求 `adjudicatorAgent`。术语项必须包含 `term`、`definition`、`mechanism`、`boundary`、`relatedConcepts`；选项分析必须包含 `optionKey`、`conclusion`、`reason`。

复核提示词明确两阶段：先不读取作者结论写独立答案，再读取分析/证据/图片写 review。代理不能提交 HTML，只提交结构化纯文本。

`source-catalog.json` 首批登记原题源、人社部国家职业技能标准、人社部公开课程和深圳 2026 技术文件；任何下载文件记录 SHA-256、来源 URL 和获取日期。

- [ ] **Step 4: 验证 Schema 与脚本入口**

Run: `node --test scripts/ai-trainer-content/schema.test.mjs`

Expected: PASS。

在 `package.json` 新增：

```json
{
  "scripts": {
    "test:ai-trainer-content": "node --test scripts/ai-trainer-content/*.test.mjs",
    "ai-trainer:prepare": "node scripts/prepare-ai-trainer-content-work.mjs",
    "ai-trainer:validate": "node scripts/validate-ai-trainer-content.mjs",
    "ai-trainer:compile": "node scripts/compile-ai-trainer-content.mjs"
  }
}
```

- [ ] **Step 5: 提交内容契约**

```powershell
git add data/ai-trainer-content package.json scripts/ai-trainer-content/schema.test.mjs
git commit -m "feat: define AI trainer content contract"
```

### Task 2: 实现题目哈希、路径和单题验证器

**Files:**
- Create: `scripts/ai-trainer-content/hash.mjs`
- Create: `scripts/ai-trainer-content/hash.test.mjs`
- Create: `scripts/ai-trainer-content/assets.mjs`
- Create: `scripts/ai-trainer-content/assets.test.mjs`
- Create: `scripts/ai-trainer-content/validate.mjs`
- Create: `scripts/ai-trainer-content/validate.test.mjs`
- Create: `scripts/ai-trainer-content/__fixtures__/valid/q001/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/hash-mismatch/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/stale-review/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/same-agent/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/missing-option/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/path-traversal/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/unsafe-url/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/missing-visual/`
- Create: `scripts/ai-trainer-content/__fixtures__/invalid/partial-answer-correction/`

**Interfaces:**
- Produces: `computeInputContentHash({ question, options, sourceAnswer }): string`
- Produces: `computeReviewedContentHash(analysisDocument): string`
- Produces: `validateQuestionContent(input): ValidationIssue[]`
- Produces: `validateQuestionCollection(input): ValidationReport`

- [ ] **Step 1: 写哈希、路径和验证失败测试**

```js
test('changes the input hash when any option or source answer changes', () => {
  const base = { question: '题干', options: [{ key: 'A', text: '甲' }], sourceAnswer: 'A' };
  assert.notEqual(
    computeInputContentHash(base),
    computeInputContentHash({ ...base, options: [{ key: 'A', text: '乙' }] }),
  );
  assert.notEqual(
    computeInputContentHash(base),
    computeInputContentHash({ ...base, sourceAnswer: 'B' }),
  );
});

test('rejects path traversal and unsafe source URLs', async () => {
  const issues = await validateFixture('invalid/path-traversal');
  assert.ok(issues.some((issue) => issue.code === 'UNSAFE_LOCAL_PATH'));
  const unsafeUrlIssues = await validateFixture('invalid/unsafe-url');
  assert.ok(unsafeUrlIssues.some((issue) => issue.code === 'UNSAFE_SOURCE_URL'));
});
```

- [ ] **Step 2: 验证模块不存在而失败**

Run: `node --test scripts/ai-trainer-content/hash.test.mjs scripts/ai-trainer-content/assets.test.mjs scripts/ai-trainer-content/validate.test.mjs`

Expected: FAIL。

- [ ] **Step 3: 实现确定性哈希和全部门禁**

```js
export function computeInputContentHash({ question, options, sourceAnswer }) {
  const payload = JSON.stringify({
    question,
    options: options.map(({ key, text }) => ({ key, text })),
    sourceAnswer,
  });
  return `sha256:${createHash('sha256').update(payload, 'utf8').digest('hex')}`;
}
```

验证器逐项检查：题号、哈希、全部选项键、术语四要素、证据定位、HTTP/HTTPS、本地路径根目录、教学图文件、概念绑定、生成图提示词版本、不同代理、reviewed hash、答案同步、裁决必要性和正式图片单层文件名。

- [ ] **Step 4: 验证所有合法/非法夹具**

Run: `node --test scripts/ai-trainer-content/hash.test.mjs scripts/ai-trainer-content/assets.test.mjs scripts/ai-trainer-content/validate.test.mjs`

Expected: PASS，所有 invalid fixture 返回稳定错误码。

- [ ] **Step 5: 提交验证核心**

```powershell
git add scripts/ai-trainer-content
git commit -m "feat: validate reviewed AI trainer content"
```

### Task 3: 实现准备器和旧解析只读迁移器

**Files:**
- Create: `scripts/prepare-ai-trainer-content-work.mjs`
- Create: `scripts/import-legacy-ai-trainer-reviews.mjs`
- Create: `scripts/ai-trainer-content/prepare.test.mjs`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: `data/raw/ai_trainer_preliminary_500_questions.json`
- Consumes: `data/classified/ai-trainer-question-classification.json`
- Produces: `tmp/ai-trainer-content-work/qNNN/input.json`
- Produces: optional `tmp/ai-trainer-content-work/qNNN/legacy-draft.json` with `status='unverified'`

- [ ] **Step 1: 写准备器失败测试**

```js
test('prepares one immutable input snapshot per question', async () => {
  const result = await prepareAiTrainerContentWork({ projectRoot: fixtureRoot });
  assert.equal(result.preparedCount, 500);
  const input = JSON.parse(await readFile(`${fixtureRoot}/tmp/ai-trainer-content-work/q039/input.json`, 'utf8'));
  assert.equal(input.questionNumber, 39);
  assert.match(input.inputContentHash, /^sha256:[a-f0-9]{64}$/u);
});
```

迁移测试断言旧 review 只能写入 `legacy-draft.json`，不能创建 `analysis.json`、`review.json` 或 approved 状态；绝对路径和不一致题号被拒绝。

- [ ] **Step 2: 验证脚本尚不存在**

Run: `node --test scripts/ai-trainer-content/prepare.test.mjs`

Expected: FAIL。

- [ ] **Step 3: 实现安全准备和迁移**

准备器默认生成 500 个输入，也支持 `--question-numbers 1,39`。`.gitignore` 增加 `/tmp/ai-trainer-content-work/`。迁移器必须显式传 `--legacy-review-root`，只读取 qNNN JSON，不跟随越界符号链接，不写正式内容目录。

- [ ] **Step 4: 验证准备器与 pilot 输入**

Run: `node --test scripts/ai-trainer-content/prepare.test.mjs`

Expected: PASS。

Run: `npm run ai-trainer:prepare -- --question-numbers 1,39,98,237,244,310,318,346,353,442,459,468,476,484,489`

Expected: 输出 `preparedCount: 15` 且无正式内容改动。

- [ ] **Step 5: 提交准备器**

```powershell
git add .gitignore scripts/prepare-ai-trainer-content-work.mjs scripts/import-legacy-ai-trainer-reviews.mjs scripts/ai-trainer-content/prepare.test.mjs
git commit -m "feat: prepare isolated AI question work items"
```

### Task 4: 实现编译器、纠错报告和结构化索引

**Files:**
- Create: `scripts/ai-trainer-content/compile.mjs`
- Create: `scripts/ai-trainer-content/compile.test.mjs`
- Create: `scripts/ai-trainer-content/correction-report.mjs`
- Create: `scripts/ai-trainer-content/correction-report.test.mjs`
- Create: `scripts/compile-ai-trainer-content.mjs`
- Create: `scripts/validate-ai-trainer-content.mjs`
- Modify: `scripts/merge-ai-trainer-agent-reviews.mjs`
- Create: `data/compiled/.gitkeep`

**Interfaces:**
- Produces: `renderStructuredExplanation(contentDocument)`
- Produces: `compileAiTrainerContent(input)`
- Produces: `buildAnswerCorrectionReports(input)`
- Produces: `data/compiled/ai-trainer-structured-explanations.json`
- Produces: `data/ai-trainer-content/reports/compiled-manifest.json`
- Produces: `docs/ai-trainer-answer-corrections.md`

- [ ] **Step 1: 写编译和纠错失败测试**

```js
test('synchronizes every answer representation for an approved correction', () => {
  const compiled = compileQuestion(correctedFixture);
  assert.equal(compiled.referenceAnswer, 'B');
  assert.equal(compiled.answerText, '参考答案：B');
  assert.match(compiled.answerHtml, /参考答案：B/u);
  assert.equal(compiled.options.find((option) => option.key === 'B')?.isReference, true);
  assert.equal(compiled.options.find((option) => option.key === 'D')?.isReference, false);
});

test('renders evidence and teaching image without accepting agent HTML', () => {
  const rendered = renderStructuredExplanation(validContentFixture);
  assert.match(rendered.explanation, /专业名词：/u);
  assert.match(rendered.explanationHtml, /ai-trainer-q001-teaching\.webp/u);
  assert.doesNotMatch(rendered.explanationHtml, /<script|onclick=/iu);
});
```

- [ ] **Step 2: 验证编译模块不存在**

Run: `node --test scripts/ai-trainer-content/compile.test.mjs scripts/ai-trainer-content/correction-report.test.mjs`

Expected: FAIL。

- [ ] **Step 3: 实现纯函数编译与原子写入 CLI**

```js
export function compileAiTrainerContent({ rawQuestionBank, classificationItems, contentDocuments, projectRoot }) {
  const validatedDocuments = validateApprovedDocuments(contentDocuments, rawQuestionBank, classificationItems, projectRoot);
  const questionBank = compileQuestionBank(rawQuestionBank, validatedDocuments);
  const compiledClassificationItems = compileClassification(classificationItems, validatedDocuments);
  const correctionReport = buildAnswerCorrectionReports({
    originalQuestionBank: rawQuestionBank,
    compiledQuestionBank: questionBank,
    contentDocuments: validatedDocuments,
  });
  return buildCompiledArtifacts(questionBank, compiledClassificationItems, validatedDocuments, correctionReport);
}
```

CLI 先写临时文件，全部成功后原子替换 raw、classification、compiled index 和 reports。旧 merge 脚本改成明确报错并引导使用 `npm run ai-trainer:compile`，不得继续直接覆盖正式数据。

- [ ] **Step 4: 验证编译器和 `--check` 模式**

Run: `node --test scripts/ai-trainer-content/compile.test.mjs scripts/ai-trainer-content/correction-report.test.mjs`

Expected: PASS。

Run: `npm run ai-trainer:compile -- --scope pilot --check`

Expected: 在 pilot 内容尚未完成时以明确缺题清单失败，不修改 raw 文件。

- [ ] **Step 5: 提交编译器**

```powershell
git add scripts/ai-trainer-content scripts/compile-ai-trainer-content.mjs scripts/validate-ai-trainer-content.mjs scripts/merge-ai-trainer-agent-reviews.mjs data/compiled docs/ai-trainer-answer-corrections.md
git commit -m "feat: compile audited AI trainer explanations"
```

### Task 5: 给服务端同步加入 manifest 门禁

**Files:**
- Create: `apps/server/src/core/ai-trainer-content-manifest.ts`
- Create: `apps/server/test/ai-trainer-content-manifest.test.ts`
- Modify: `apps/server/src/scripts/paths.ts`
- Modify: `apps/server/src/scripts/sync-ai-trainer-question-bank.ts`
- Modify: `apps/server/src/scripts/import-question-bank.ts`

**Interfaces:**
- Produces: `assertAiTrainerCompiledArtifactsCurrent(input): void`
- Consumes: raw/classification/compiled index/image list hashes from `compiled-manifest.json`

- [ ] **Step 1: 写过期 manifest 失败测试**

```ts
it('rejects stale compiled AI trainer artifacts before database writes', () => {
  expect(() => assertAiTrainerCompiledArtifactsCurrent({
    manifestPath: staleManifestPath,
    rawBankPath,
    classificationPath,
    structuredExplanationPath,
    imageRootPath,
  })).toThrow(/raw bank hash mismatch/u);
});
```

- [ ] **Step 2: 验证门禁不存在**

Run: `npm run test -w apps/server -- ai-trainer-content-manifest.test.ts`

Expected: FAIL。

- [ ] **Step 3: 实现同步前只读校验**

同步脚本在建立数据库连接前核对 500 题覆盖、raw/classification/structured index SHA-256、500 个 content 汇总哈希、正式图片清单和图片 SHA-256。任一不一致立即退出，日志只输出文件类别和题号，不输出敏感路径或凭据。

- [ ] **Step 4: 验证门禁与题库解析**

Run: `npm run test -w apps/server -- ai-trainer-content-manifest.test.ts question-bank.test.ts classification.test.ts`

Expected: PASS。

- [ ] **Step 5: 提交同步门禁**

```powershell
git add apps/server/src/core/ai-trainer-content-manifest.ts apps/server/test/ai-trainer-content-manifest.test.ts apps/server/src/scripts/paths.ts apps/server/src/scripts/sync-ai-trainer-question-bank.ts apps/server/src/scripts/import-question-bank.ts
git commit -m "feat: gate AI trainer database sync on audited content"
```

### Task 6: 完成 15 题 pilot 的作者分析

**Files:**
- Create: `data/ai-trainer-content/questions/q001/analysis.json` and evidence/visual files
- Create: same isolated directory for q039、q098、q237、q244、q310、q318、q346、q353、q442、q459、q468、q476、q484、q489
- Create: `data/raw/images/ai-trainer-qNNN-teaching.webp` for all 15

**Interfaces:**
- Consumes: per-question `tmp/ai-trainer-content-work/qNNN/input.json`
- Consumes: `data/ai-trainer-content/prompts/author.md`
- Produces: one valid `analysis.json`, evidence set and teaching image per question

- [ ] **Step 1: 并发派发 3 个单题作者代理**

每个任务只包含一个题号、输入文件、独占输出目录和以下完成命令：

```powershell
$questionNumber = [int]$env:AI_TRAINER_QUESTION_NUMBER
node scripts/validate-ai-trainer-content.mjs --stage analysis --question-number $questionNumber
```

Expected: PASS。完成后继续派发下一题，直到 15 题全部完成。

- [ ] **Step 2: 对无课件图的题调用 imagegen**

每题使用 `scientific-educational` 用例，提示词必须列出定义、实体、关系、箭头方向、流程步骤、选项差异、禁止纯文字海报和禁止水印。生成后复制到单题 `visuals/teaching-source.png`，转换正式 WebP，并登记 `prompt-v1.txt` 与 `promptVersion='ai-board-v1'`。

- [ ] **Step 3: 校验全部 pilot 作者产物**

Run: `node scripts/validate-ai-trainer-content.mjs --stage analysis --scope pilot`

Expected: PASS 15/15；任何失败只返工对应题目。

- [ ] **Step 4: 人工检查 15 张图的语义**

逐图检查文字、定义、箭头、层级、选项结论和正文一致。只有装饰或文字堆砌的图退回重做。

- [ ] **Step 5: 提交 pilot 作者产物**

```powershell
git add data/ai-trainer-content/questions data/raw/images/ai-trainer-q*-teaching.webp
git commit -m "content: add AI trainer pilot analyses"
```

### Task 7: 完成 pilot 独立作答、复核和裁决

**Files:**
- Create: each pilot `reviewer-independent-answer.json`
- Create: each pilot `review.json`
- Create only when required: `adjudication.json`
- Create: each pilot `content.json`

**Interfaces:**
- Consumes: author output from Task 6
- Produces: approved/corrected/ambiguous pilot content

- [ ] **Step 1: 为每题派发不同的独立复核代理**

第一轮任务只给 input，不给 analysis，输出 `reviewer-independent-answer.json`。文件通过 schema 后，再把 analysis、证据和图片交给同一 reviewer 输出 `review.json`。

- [ ] **Step 2: 校验独立作答和 review**

Run: `node scripts/validate-ai-trainer-content.mjs --stage review --scope pilot`

Expected: 15/15 结构通过；作者和 reviewer 名称均不同。

- [ ] **Step 3: 派发分歧题裁决代理**

第 39、98、459、484、489 先作为冲突候选，无论是否结论一致都检查题干唯一性、选项完整性和权威证据。需要裁决时由第三代理写 `adjudication.json`。

- [ ] **Step 4: 编译并验证 pilot**

Run: `npm run ai-trainer:validate -- --scope pilot --require-approved --require-assets`

Expected: PASS 15/15 或明确列出暂不计分的 ambiguous 题，无未处理分歧。

Run: `npm run ai-trainer:compile -- --scope pilot --check`

Expected: PASS，不修改 full raw。

- [ ] **Step 5: 提交 pilot 复核内容**

```powershell
git add data/ai-trainer-content/questions
git commit -m "content: review AI trainer pilot questions"
```

### Task 8: 冻结 pilot 契约并完成界面验收

**Files:**
- Modify only when a proven contract issue exists: schemas, prompts, validators, compiler, structured UI tests
- Create: `data/ai-trainer-content/reports/pilot-validation.json`

**Interfaces:**
- Consumes: 15 complete content packages
- Produces: frozen schemaVersion 1 and `pilot-validation.json`

- [ ] **Step 1: 运行 pilot 全门禁**

```powershell
npm run test:ai-trainer-content
npm run ai-trainer:validate -- --scope pilot --require-approved --require-assets
npm run ai-trainer:compile -- --scope pilot --check
```

Expected: PASS。

- [ ] **Step 2: 用本地 QA 服务检查正式解析卡**

在真实 15 题数据上检查桌面双栏、移动单栏、图像放大、证据、复核状态、长术语和长选项；禁止用 mock 数据替代。

- [ ] **Step 3: 修复被证据证明的契约问题并重跑 Step 1-2**

任何 schema 修改同步更新五份 Schema、提示词、fixture、validator、compiler 和 server/frontend type，仍保持 `schemaVersion=1`，直到 pilot 冻结。

- [ ] **Step 4: 写入冻结报告**

`pilot-validation.json` 记录 15 题号、内容哈希、图片哈希、验证命令、通过时间和未计分题号。

- [ ] **Step 5: 提交冻结门禁**

```powershell
git add data/ai-trainer-content scripts/ai-trainer-content apps/server/src/content apps/web/src/components/StructuredExplanationCard.tsx apps/web/src/utils/structuredExplanation.ts
git commit -m "test: freeze AI trainer content contract"
```

### Task 9: 逐题完成剩余 485 题作者分析

**Files:**
- Create: `data/ai-trainer-content/questions/qNNN/analysis.json`、evidence、visuals for all remaining questions
- Create: `data/raw/images/ai-trainer-qNNN-teaching.webp` for all remaining questions

**Interfaces:**
- Consumes: frozen schemaVersion 1
- Produces: 500/500 valid author analyses and formal teaching images

- [ ] **Step 1: 生成剩余题目工作队列**

Run: `npm run ai-trainer:prepare -- --scope remaining`

Expected: 485 个 input，跳过已通过 pilot。

- [ ] **Step 2: 按每轮 3 个单题作者代理持续派发**

每个代理只拥有一个 qNNN 目录，完成后立即运行：

```powershell
$questionNumber = [int]$env:AI_TRAINER_QUESTION_NUMBER
node scripts/validate-ai-trainer-content.mjs --stage analysis --question-number $questionNumber
```

失败题返给原作者一次；第二次仍失败时换新作者。任何题不得与其他题共享结论文本。

- [ ] **Step 3: 对每张正式图做自动与语义检查**

自动检查文件存在、尺寸、格式、非空、概念绑定和 promptVersion；人工或独立视觉代理检查文字、箭头和正文一致。无课件时必须有 imagegen 调用记录。

- [ ] **Step 4: 每 5 题更新进度并每 50 题提交一次**

```powershell
node scripts/validate-ai-trainer-content.mjs --stage analysis --scope completed
git add data/ai-trainer-content/questions data/raw/images
git commit -m "content: add next validated AI trainer analysis batch"
```

提交前 validator 必须确认暂存目录只包含已通过题目。

- [ ] **Step 5: 验证作者覆盖**

Run: `node scripts/validate-ai-trainer-content.mjs --stage analysis --scope full --expected-count 500 --require-assets`

Expected: PASS 500/500。

### Task 10: 逐题完成 500 题独立复核和裁决

**Files:**
- Create: all remaining `reviewer-independent-answer.json`
- Create: all remaining `review.json`
- Create when required: `adjudication.json`
- Create: all 500 `content.json`

**Interfaces:**
- Produces: 500/500 resolved content packages

- [ ] **Step 1: 按每轮 3 个单题 reviewer 派发独立作答**

Reviewer 首阶段只读取 input。通过后才能读取 analysis、证据和视觉，作者不能复核自己的题。

- [ ] **Step 2: 每题立即校验 review**

Run: `$questionNumber = [int]$env:AI_TRAINER_QUESTION_NUMBER; node scripts/validate-ai-trainer-content.mjs --stage review --question-number $questionNumber`

Expected: PASS 或 `NEEDS_ADJUDICATION`，不得静默接受分歧。

- [ ] **Step 3: 按单题派发第三代理裁决**

裁决者读取 input、作者分析、独立答案、review 和全部证据；输出唯一结论、是否修正、是否暂不计分及证据理由。

- [ ] **Step 4: 每 50 题提交已完成复核**

```powershell
git add data/ai-trainer-content/questions
git commit -m "content: review next validated AI trainer batch"
```

未裁决分歧不得进入提交。

- [ ] **Step 5: 验证复核覆盖**

Run: `node scripts/validate-ai-trainer-content.mjs --stage review --scope full --expected-count 500`

Expected: 500/500 有不同 reviewer，所有分歧都有第三方裁决。

### Task 11: 全量编译、纠错报告与内容验收

**Files:**
- Modify generated: `data/raw/ai_trainer_preliminary_500_questions.json`
- Modify generated: `data/classified/ai-trainer-question-classification.json`
- Create generated: `data/compiled/ai-trainer-structured-explanations.json`
- Create generated: `data/ai-trainer-content/reports/compiled-manifest.json`
- Create generated: `data/ai-trainer-content/reports/content-validation.json`
- Create generated: `data/ai-trainer-content/reports/answer-corrections.json`
- Create generated: `data/ai-trainer-content/reports/ambiguous-questions.json`
- Create generated: `data/ai-trainer-content/reports/ambiguous-questions.md`
- Create generated: `docs/ai-trainer-answer-corrections.md`

**Interfaces:**
- Produces: final artifacts consumed by product and deployment plans

- [ ] **Step 1: 运行全量强校验**

Run: `npm run ai-trainer:validate -- --scope full --expected-count 500 --require-approved --require-assets`

Expected: PASS，500/500 结构化、证据和教学图完整；疑义题有已裁决的暂不计分状态。

- [ ] **Step 2: 编译正式数据**

Run: `npm run ai-trainer:compile -- --scope full`

Expected: 原子生成 raw、classification、compiled index 和 reports。

- [ ] **Step 3: 再运行 `--check` 防止非确定性或漂移**

Run: `npm run ai-trainer:compile -- --scope full --check`

Expected: PASS，生成结果与磁盘完全一致。

- [ ] **Step 4: 验证题量、图量、模板句和纠错同步**

```powershell
npm run test:ai-trainer-content
npm run test -w apps/server -- ai-trainer-content-manifest.test.ts question-bank.test.ts classification.test.ts
rg -n "与题干关键词最匹配|与人工智能训练师相关基础知识一致|与人工智能训练师相关基础知识不一致" data/raw/ai_trainer_preliminary_500_questions.json
```

Expected: 测试 PASS；模板句搜索无命中；正式图片清单覆盖 500 题；每个 corrected 项的答案表现完全同步。

- [ ] **Step 5: 提交正式内容**

```powershell
git add data/raw/ai_trainer_preliminary_500_questions.json data/raw/images data/classified/ai-trainer-question-classification.json data/compiled data/ai-trainer-content/reports docs/ai-trainer-answer-corrections.md
git commit -m "content: publish reviewed AI trainer question bank"
```
