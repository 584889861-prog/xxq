# 境外服务器构建部署与双视口验收实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 不使用 Codeup 或云效，提交已验证代码、构建版本一致的发布包、安全部署到 `overseas-server`，并完成生产接口、500 题图片和两个指定视口的浏览器验收。

**Architecture:** 发布包显式携带结构化 AI 内容和全部题图；部署脚本在交换前备份代码、raw 数据和两套图片目录，失败时恢复并重新同步旧 AI 题库。同一个 `$releaseVersion` 同时驱动前端构建信息和归档名，远端使用版本化 archive、staging 和 backup 目录。

**Tech Stack:** PowerShell、Node.js 24、npm、tar、SSH MCP `overseas-server`、Bash、systemd、Nginx、MySQL、生产浏览器工具

## Global Constraints

- 只提交本地分支 `auto/ai-practice-refactor`；禁止 `git push`、Codeup 和云效。
- 构建前必须完成产品测试、500 题内容门禁和纠错报告。
- `XQQ_STUDY_BUILD_VERSION` 与 `XQQ_STUDY_RELEASE_VERSION` 必须使用同一值。
- 远端目标必须通过 SSH MCP `list_servers` 实时确认别名 `overseas-server`。
- 远端应用目录 `/opt/xqq-study`，服务 `xqq-study`，Nginx 题图目录 `/opt/xqq-study/images`。
- 发布包必须包含 `data/raw/images`、编译索引和内容 reports。
- 远端 `.env` 不得输出；不改生产密钥、Cookie、CORS 或认证配置。
- 数据同步、图片发布、服务健康或 Nginx 任一失败立即熔断，不重复覆盖备份。
- 生产浏览器只验收 `1920x1080` PC 和 `414x896` 手机端。

---

### Task 1: 扩展发布包以携带 AI 结构化内容和题图

**Files:**
- Modify: `scripts/ci/package-release.mjs`
- Modify: `scripts/ci/package-release.test.mjs`

**Interfaces:**
- Consumes: content plan final artifacts
- Produces: archive containing raw images, compiled index, manifest and reports

- [ ] **Step 1: 写发布包失败测试**

```js
assert.deepEqual(manifest.requiredPaths.sort(), [
  'apps/server/dist',
  'apps/server/package.json',
  'apps/web/dist',
  'apps/web/package.json',
  'data/ai-trainer-content/reports',
  'data/classified/ai-trainer-question-classification.json',
  'data/classified/question-classification.json',
  'data/compiled/ai-trainer-structured-explanations.json',
  'data/raw/ai_trainer_preliminary_500_questions.json',
  'data/raw/images',
  'deploy',
  'package-lock.json',
  'package.json',
  'packages/shared/dist',
  'packages/shared/package.json',
].sort());
```

测试夹具创建代表图片并断言 staging 文件哈希一致。

- [ ] **Step 2: 验证当前发布包漏掉内容和图片**

Run: `npm run test:ci-scripts`

Expected: FAIL，required paths 不含新目录。

- [ ] **Step 3: 扩展 required paths 和测试夹具**

```js
const REQUIRED_RELEASE_PATHS = [
  'package.json',
  'package-lock.json',
  'apps/server/package.json',
  'apps/server/dist',
  'apps/web/package.json',
  'apps/web/dist',
  'data/ai-trainer-content/reports',
  'data/classified/question-classification.json',
  'data/classified/ai-trainer-question-classification.json',
  'data/compiled/ai-trainer-structured-explanations.json',
  'data/raw/ai_trainer_preliminary_500_questions.json',
  'data/raw/images',
  'packages/shared/package.json',
  'packages/shared/dist',
  'deploy',
];
```

继续用 `fs.cp` 复制，归档前核对 manifest/image hash；正式图片缺失即拒绝打包。

- [ ] **Step 4: 验证 CI 脚本测试**

Run: `npm run test:ci-scripts`

Expected: PASS。

- [ ] **Step 5: 提交发布包修复**

```powershell
git add scripts/ci/package-release.mjs scripts/ci/package-release.test.mjs
git commit -m "build: package AI explanations and images"
```

### Task 2: 扩展远端图片备份、发布和数据库回滚

**Files:**
- Modify: `deploy/deploy-host.sh`
- Modify: `scripts/ci/deploy-host.test.mjs`
- Modify: `deploy/.env.example`

**Interfaces:**
- Consumes: staging `data/raw/images`
- Publishes: `${APP_DIR}/data/raw/images` and `/opt/xqq-study/images`
- Restores: old images and old AI raw data on failure

- [ ] **Step 1: 写部署脚本契约失败测试**

```js
assert.match(script, /require_path "data\/raw\/images"/u);
assert.match(script, /backup_path "\$\{APP_DIR\}\/data\/raw\/images" "data-raw-images"/u);
assert.match(script, /backup_path "\$\{PUBLIC_QUESTION_IMAGES_DIR\}" "public-question-images"/u);
assert.match(script, /restore_path "\$\{BACKUP_DIR\}\/public-question-images" "\$\{PUBLIC_QUESTION_IMAGES_DIR\}"/u);
assert.match(script, /sync_ai_trainer_question_bank/u);
```

- [ ] **Step 2: 验证当前回滚不覆盖图片和数据库**

Run: `npm run test:ci-scripts`

Expected: FAIL。

- [ ] **Step 3: 实现双目录发布和可恢复同步**

```bash
PUBLIC_QUESTION_IMAGES_DIR="${PUBLIC_QUESTION_IMAGES_DIR:-/opt/xqq-study/images}"
DATA_QUESTION_IMAGES_DIR="${APP_DIR}/data/raw/images"

publish_question_images() {
  rm -rf "${DATA_QUESTION_IMAGES_DIR}.new" "${PUBLIC_QUESTION_IMAGES_DIR}.new"
  cp -a "${STAGING_DIR}/data/raw/images" "${DATA_QUESTION_IMAGES_DIR}.new"
  cp -a "${STAGING_DIR}/data/raw/images" "${PUBLIC_QUESTION_IMAGES_DIR}.new"
  rm -rf "${DATA_QUESTION_IMAGES_DIR}" "${PUBLIC_QUESTION_IMAGES_DIR}"
  mv "${DATA_QUESTION_IMAGES_DIR}.new" "${DATA_QUESTION_IMAGES_DIR}"
  mv "${PUBLIC_QUESTION_IMAGES_DIR}.new" "${PUBLIC_QUESTION_IMAGES_DIR}"
}
```

交换前备份两个目录；rollback 恢复旧 dist、raw/classification、compiled data 和图片，再运行已恢复的 `sync-ai-trainer-question-bank.js` 将数据库回到旧题库。`deploy/.env.example` 统一为 `/opt/xqq-study/data/raw/images`，生产 `.env` 不自动改动。

- [ ] **Step 4: 验证部署契约和 shell 换行**

Run: `npm run test:ci-scripts`

Expected: PASS。

Run: `git diff --check`

Expected: PASS。

- [ ] **Step 5: 提交部署回滚增强**

```powershell
git add deploy/deploy-host.sh deploy/.env.example scripts/ci/deploy-host.test.mjs
git commit -m "fix: make AI image deployment reversible"
```

### Task 3: 强化生产版本和 500 题图片验证

**Files:**
- Modify: `scripts/ci/verify-production.mjs`
- Modify: `scripts/ci/verify-production.test.mjs`
- Create: `scripts/ci/verify-ai-trainer-images.mjs`
- Create: `scripts/ci/verify-ai-trainer-images.test.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: exact `/version.json` assertion
- Produces: 500-question image manifest HTTP verifier

- [ ] **Step 1: 写版本和图片失败测试**

```js
test('fails when production version differs from the requested release', async () => {
  const result = await runVerifier({ expectedVersion: '20260713-120000', servedVersion: 'old-version' });
  assert.notEqual(result.exitCode, 0);
  assert.match(result.stderr, /version mismatch/u);
});

test('checks every formal teaching image status and content type', async () => {
  const result = await verifyImageManifest(imageManifestFixture, fakeFetch);
  assert.equal(result.checkedQuestionCount, 500);
  assert.equal(result.failureCount, 0);
});
```

- [ ] **Step 2: 验证现有 verifier 不能发现漂移和批量缺图**

Run: `npm run test:ci-scripts`

Expected: FAIL。

- [ ] **Step 3: 实现严格版本和图片清单校验**

图片校验从 `compiled-manifest.json` 读取 500 题正式图片路径，限制并发请求；要求 HTTP 200、`Content-Type` 以 `image/` 开头、响应体非空。日志只输出失败题号和公共路径。

在 `package.json` 增加：

```json
{
  "scripts": {
    "ci:verify:ai-images": "node scripts/ci/verify-ai-trainer-images.mjs"
  }
}
```

- [ ] **Step 4: 验证 CI 脚本**

Run: `npm run test:ci-scripts`

Expected: PASS。

- [ ] **Step 5: 提交生产验证增强**

```powershell
git add scripts/ci/verify-production.mjs scripts/ci/verify-production.test.mjs scripts/ci/verify-ai-trainer-images.mjs scripts/ci/verify-ai-trainer-images.test.mjs package.json
git commit -m "test: verify production AI question assets"
```

### Task 4: 最终本地验证、直接提交和版本化构建

**Files:**
- Modify only when a failing verification proves a defect in product/content/deploy owned files.

**Interfaces:**
- Produces: clean commit SHA and `deploy/xqq-study-deploy-$releaseVersion.tgz`

- [ ] **Step 1: 运行全部自动门禁**

```powershell
npm run build -w @xqq-study/shared
npm run test -w apps/server
npm run test:ai-trainer-content
npm run ai-trainer:validate -- --scope full --expected-count 500 --require-approved --require-assets
npm run ai-trainer:compile -- --scope full --check
npx vitest run apps/web/src/RootApp.test.ts apps/web/src/components/navigation.test.ts apps/web/src/components/AppShell.test.ts apps/web/src/components/LoginScreen.test.ts apps/web/src/pages/PracticePanel.test.ts apps/web/src/components/QuestionViewer.test.ts apps/web/src/components/StructuredExplanationCard.test.tsx apps/web/src/utils/practiceSettings.test.ts apps/web/src/utils/practiceFlow.test.ts apps/web/src/styles.test.ts
npm run design:check -w apps/web
npm run test:ci-scripts
git diff --check
```

Expected: 全部 PASS。

- [ ] **Step 2: 提交仍未提交的已验证文件**

```powershell
git add apps packages scripts data deploy docs package.json package-lock.json .gitignore
git commit -m "feat: deliver AI trainer practice system"
git status --short --branch
git rev-parse HEAD
```

Expected: 工作树干净；记录本地 commit SHA；不执行 `git push`。

- [ ] **Step 3: 固定同一发布版本**

```powershell
$releaseVersion = Get-Date -Format 'yyyyMMdd-HHmmss'
$env:XQQ_STUDY_BUILD_VERSION = $releaseVersion
$env:XQQ_STUDY_RELEASE_VERSION = $releaseVersion
$releaseVersion
```

- [ ] **Step 4: 构建并打包**

```powershell
npm run build
npm run ci:package
$archivePath = Join-Path $PWD "deploy\xqq-study-deploy-$releaseVersion.tgz"
Test-Path -LiteralPath $archivePath
tar -tzf $archivePath
```

Expected: 归档包含三套 dist、AI raw/classification、compiled index、reports 和 `data/raw/images`。

- [ ] **Step 5: 保存发布元数据**

记录 `$releaseVersion`、commit SHA、归档绝对路径、归档 SHA-256 和 `release-manifest.json`。若 build 后出现意外跟踪文件，立即熔断。

### Task 5: SSH 预检、远端备份与上传

**Files:**
- No repository modification.

**Interfaces:**
- Consumes: SSH MCP server `overseas-server`
- Produces: versioned remote archive and staging directory

- [ ] **Step 1: 实时确认 SSH 目标**

调用 SSH MCP `list_servers`，确认别名 `overseas-server` 与配置目标匹配。不得输出密码、私钥或完整认证字段。

- [ ] **Step 2: 远端只读预检**

```bash
set -Eeuo pipefail
test -d /opt/xqq-study
test -f /opt/xqq-study/.env
systemctl is-active xqq-study
nginx -t
df -Pk /opt/xqq-study /tmp
du -sk /opt/xqq-study/images /opt/xqq-study/data/raw/images 2>/dev/null || true
curl -fsS http://127.0.0.1:3001/health
```

Expected: 服务 active、Nginx 通过、健康检查通过、磁盘可容纳归档、staging、两份新图片和备份。

- [ ] **Step 3: 确认回滚能力**

记录当前 `/version.json`、服务状态和 AI 题库计数；不输出 `.env`。确认 `mariadb-dump`/`mysqldump` 可用，或确认旧 raw 重新同步回滚路径已经通过自动测试，否则熔断。

- [ ] **Step 4: 上传并核对归档哈希**

SSH MCP upload：本地归档上传到 `/tmp/xqq-study-deploy-$releaseVersion.tgz`；远端 SHA-256 必须与本地一致。

- [ ] **Step 5: 解包并检查 staging**

```bash
set -Eeuo pipefail
release_version="${RELEASE_VERSION:?RELEASE_VERSION is required}"
archive="/tmp/xqq-study-deploy-${release_version}.tgz"
staging="/tmp/xqq-study-release-${release_version}"
rm -rf "$staging"
mkdir -p "$staging"
tar -tzf "$archive" >"/tmp/xqq-study-release-${release_version}.list"
tar -xzf "$archive" -C "$staging"
test -f "$staging/apps/server/dist/index.js"
test -f "$staging/apps/web/dist/index.html"
test -f "$staging/data/compiled/ai-trainer-structured-explanations.json"
test -f "$staging/data/ai-trainer-content/reports/compiled-manifest.json"
test -d "$staging/data/raw/images"
```

SSH 调用在命令前缀中把本地 `$releaseVersion` 作为经过 shell 转义的 `RELEASE_VERSION` 环境变量传入。

### Task 6: 执行远端部署和服务验证

**Files:**
- No repository modification.

**Interfaces:**
- Consumes: versioned staging directory
- Produces: active production release or verified rollback

- [ ] **Step 1: 执行 deploy-host**

```bash
APP_DIR=/opt/xqq-study \
SERVICE_NAME=xqq-study \
STAGING_DIR="/tmp/xqq-study-release-${RELEASE_VERSION:?}" \
BACKUP_ROOT=/opt/xqq-study/backups \
PUBLIC_QUESTION_IMAGES_DIR=/opt/xqq-study/images \
bash "/tmp/xqq-study-release-${RELEASE_VERSION:?}/deploy/deploy-host.sh"
```

SSH 调用显式传入本地发布版本。任何非零退出都视为部署失败，不重复运行。

- [ ] **Step 2: 验证服务、Nginx 和版本**

```bash
set -Eeuo pipefail
systemctl is-active xqq-study
curl -fsS http://127.0.0.1:3001/health
nginx -t
curl -fsS https://yvzhu.cn/version.json
```

Expected: `version.json.version` 等于实际发布版本。

- [ ] **Step 3: 验证数据库题量和修正结果**

通过安全的现有数据库工具按 `question_banks.exam_id=2026070501` 核对 500 题、正式图片记录数、疑义题排除标签和纠错报告中的全部修正答案。禁止按 `slug` 查询，禁止输出凭据。

- [ ] **Step 4: 运行生产 HTTP 门禁**

```powershell
$env:XQQ_STUDY_PRODUCTION_BASE_URL = 'https://yvzhu.cn'
$env:XQQ_STUDY_VERIFY_VERSION = $releaseVersion
npm run ci:verify:production
npm run ci:verify:ai-images
```

Expected: 入口、bundle、版本、公开配置和 500 题正式图片全部通过。

- [ ] **Step 5: 失败处理**

任一失败立即停止浏览器验收。若 deploy-host 已回滚，验证旧版本恢复；若未自动回滚但新版本不可用，使用记录的 backup dir 恢复并重新同步旧 AI raw 数据。保留 archive、staging、backup、journalctl、Nginx 和 verifier 输出。

### Task 7: 完成生产浏览器双视口验收

**Files:**
- Create: `docs/superpowers/audits/2026-07-13-ai-practice-production-browser-acceptance.md`
- Create: screenshots under `docs/superpowers/audits/ai-practice-production-browser/`

**Interfaces:**
- Consumes: deployed version and real production session
- Produces: P0/P1/P2/P3 acceptance report

- [ ] **Step 1: 加载浏览器控制技能并打开生产入口**

打开 `https://yvzhu.cn/dashboard?v=$releaseVersion`，使用现有登录态或真实账号；不记录密码和 Cookie。

- [ ] **Step 2: 验收 `1920x1080` PC**

覆盖登录/首页、AI 默认进度、直接练习、作答、自动下一题、上下键、提交锁、答题卡、正式解析双栏、教学图、术语/选项/证据/复核、AI 补充讲解隔离、学习计划和模拟考试。记录 console error/warn、失败请求和截图；确认无 Live2D/衣柜请求和看板娘本地存储写入。

- [ ] **Step 3: 验收 `414x896` 手机端**

覆盖移动练习入口、题面、选项、底部操作栏、答题卡抽屉、解析顺序“结论→图→考点术语→选项→推理关联→易错记忆→证据复核”、长选项、图片放大和无横向溢出。

- [ ] **Step 4: 写浏览器验收报告**

报告按 P0/P1/P2/P3、页面、视口、复现步骤、实际结果、期望标准、证据截图和网络/控制台结果记录。P0/P1 未解决时不宣布完成。

- [ ] **Step 5: 最终生产复核**

再次运行 `npm run ci:verify:production` 和代表题图请求，记录最终版本、commit SHA、服务状态和两个视口结论。
