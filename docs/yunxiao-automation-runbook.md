# 云效 AI 评审自动化运行手册

## 目标链路

自动化主线使用一个任务分支和一个合并请求承载多轮修复：Codex 推送 `auto/<task-id>` 分支，云效创建合并请求并触发 AI 评审，Codex 读取未解决评论后继续修复并推送同一分支。评审没有阻断意见后合并到 `master`，云效流水线完成构建、打包、部署，最后由 Codex 执行线上浏览器验证。

## 已可自动执行的部分

- 通过云效 MCP 获取当前组织、用户、仓库、流水线、合并请求、评论和流水线日志。
- 通过云效 MCP 创建合并请求，并在创建时设置 `triggerAIReviewRun: true`。
- 通过云效 MCP 读取 AI 评审评论，按未解决评论驱动 Codex 修改代码。
- 通过云效 MCP 启动流水线、查询运行详情、读取任务日志、重试或停止任务。
- 通过本仓库 `npm run ci:package` 生成发布制品 staging 目录。
- 通过本仓库 `npm run ci:verify:production` 检查线上 SPA 入口、构建信息和公开配置安全性。

## 当前探测到的云效状态

- 组织 ID：`6a21551a0528ac04c961e54a`
- 当前用户：`584889861@qq.com`
- 仓库：`xxq`
- 仓库 ID：`6978160`
- Codeup 服务连接：`584889861@qq.com的云效Codeup服务连接`
- Packages 服务连接：`584889861@qq.com的云效Packages服务连接`
- 已有流水线：`流水线 2026-06-12`
- 流水线 ID：`5040786`
- 最近运行：`47`，状态 `SUCCESS`
- 流水线阶段：`测试`、`构建`、`部署`
- 代码源触发事件：`push`、`tag_push`、`merge_request/opened+merge_request/reopened`、`merge_request/merged`
- 构建产物：Packages 仓库 `flow_generic_repo`，制品名 `Artifacts_5040786`
- 主机部署：机器组 ID `347913`，部署包下载到 `/tmp/xqq-study-package.tgz`，解压到 `/tmp/xqq-study-release` 后执行 `deploy/deploy-host.sh`

## 需要手动配置的部分

### 代码库 AI 助手

在云效代码库 `xxq` 的设置中打开 AI 助手：

1. 进入代码库设置。
2. 打开 AI 助手设置。
3. AI 评审默认设置选择指定目标分支。
4. 目标分支填写 `master`，如后续使用发布分支，再加 `release/**`。
5. 保存后，新建目标分支为 `master` 的合并请求会自动触发 AI 评审。

本仓库已经提供 `.aliyun/code/code_review.yaml`，云效会按源分支中的该文件读取评审规则。

### 分支保护

在 Codeup 中给 `master` 开启保护：

1. 禁止直接推送。
2. 要求通过合并请求合并。
3. 要求流水线通过后才允许合并。
4. 允许自动化账号推送 `auto/*` 分支。
5. 合并后自动删除源分支。

### 分支标签评审模式

分支标签评审模式用于评审分支或标签的创建、删除、重置行为，不等同于代码内容 AI 评审。启用该模式时不要把自动化任务分支纳入强制评审范围，否则 Codex 创建 `auto/<task-id>` 分支时会被分支评审卡住。

推荐配置：

1. 分支评审范围选择指定命名。
2. 分支范围填写 `master`、`release/**`，不要填写 `auto/**`。
3. 标签范围填写 `v*`，用于管控发布标签。
4. 评审通过最小人数设置为 `1`。
5. 默认评审人设置为仓库管理员或发布负责人。
6. 允许执行评审的人设置为仓库管理员或 Maintainer。

如果必须管控 `auto/**` 分支创建，就无法做到完全无人值守；需要有人通过并执行分支标签评审后，Codex 才能继续创建任务分支。

### 流水线

现有流水线已经能自动完成测试、构建、制品上传和主机部署。建议在云效后台对 `流水线 2026-06-12` 增加两个小增强：

1. 在 `Node.js 单元测试` 的命令中保留服务端 Vitest，并追加根脚本检查。正确命令为：

```bash
npm ci
npm run test -w apps/server -- --reporter=default --reporter=junit --outputFile=reports/vitest-junit.xml
npm run test:ci-scripts
```

不要写成 `npm run test:ci-scripts -w apps/server`，因为 `test:ci-scripts` 是根包脚本。

2. 在 `部署` 阶段的 `主机部署` 任务后，新建一个自动阶段 `线上验证`，添加普通命令任务。命令为：

```bash
XQQ_STUDY_PRODUCTION_BASE_URL="https://yvzhu.cn" XQQ_STUDY_VERIFY_VERSION="${BUILD_NUMBER}" node scripts/ci/verify-production.mjs
```

该任务建议运行在流水线构建容器中，不放到部署主机脚本里。它只做部署后的线上冒烟验证：访问 `https://yvzhu.cn/dashboard?v=<BUILD_NUMBER>`、读取 `/version.json`、读取 `/api/config`，并检查 SPA 入口、构建信息和公开配置安全性。失败时让流水线失败，由 Codex 读取流水线日志继续修复。

### 自动合并

当前云效 MCP 没有暴露直接合并合并请求的工具。自动合并需要额外调用云效 Codeup OpenAPI `MergeChangeRequest`，并且只允许自动化账号在以下条件同时满足时执行：

- AI 评审没有未解决的 Blocker/Critical 评论。
- 云效预检流水线通过。
- 没有冲突。
- 变更不包含 `.env`、密钥、生产连接串或数据库破坏性脚本。
- 自动修复轮数不超过 3 轮。

### 通知 Codex 与浏览器验证

如果云效可以向外部 webhook 推送流水线状态，推荐让 webhook 触发 Codex 自动化；如果没有 webhook，就用 Codex 定时自动化轮询云效流水线状态。线上验证命令统一使用：

```bash
XQQ_STUDY_PRODUCTION_BASE_URL=https://yvzhu.cn XQQ_STUDY_VERIFY_VERSION=<部署版本> npm run ci:verify:production
```

Codex 轮询自动化建议：

- 名称：`xqq 云效部署后验证`
- 工作目录：`D:\IDEA\xqq`
- 频率：每 1 小时一次
- 任务：查询云效组织 `6a21551a0528ac04c961e54a` 下流水线 `5040786` 的最新运行；如果最近 90 分钟内成功结束，运行线上验证命令；如果失败，读取失败任务日志并报告关键错误；如果仍在运行，报告当前阶段和已运行时长。
- 输出限制：不要输出密钥、签名 URL、Cookie 或完整内部凭据。

浏览器级验收仍建议覆盖：

- `1920x1080` 的 `/dashboard`、`/practice`、`/plan`。
- `390x844` 的 `/dashboard`、`/practice`。
- 控制台 error/warn。
- `/api/config` 不暴露模型名、密钥或内部上游地址。

## 熔断规则

出现以下情况时自动化停止并通知人工处理：

- AI 评审意见互相矛盾。
- 同一问题修复超过 3 轮。
- 合并冲突。
- 流水线同一阶段连续失败 2 次。
- 改动涉及认证、Cookie、CORS、数据库迁移、生产部署脚本或运行时密钥。
- 线上浏览器验证出现白屏、ChunkLoadError、登录态异常或公开配置泄露。
