# AGENTS.md

## 项目概览

- 本仓库是 `xqq-study`，采用 npm workspaces，要求 Node.js `>=20.0.0`。
- 工作区包括 `apps/web`、`apps/server`、`packages/shared`。
- 前端：Umi 4、React 19、Ant Design 5、Ant Design Pro、Ant Design Mobile、Ant Design Charts。
- 服务端：TypeScript、NestJS/Express、Vitest、MySQL、Pino。
- 共享包：`@xqq-study/shared`，前端和服务端改动涉及共享类型时必须先确认共享包契约。

## 代理工作约定

- 始终使用中文回复。
- 除非用户明确要求，不要执行 `git commit`、`maven build` 或 Maven 相关命令。
- 不使用道歉式表达。
- 不建议单纯空白符调整。
- 不输出改动摘要；最终回复只说明结果、验证和必要风险。
- 不询问上下文中已经提供的信息。
- 没有实际需要修改的内容时，不建议改文件。
- 未被要求时，不展开或讨论当前实现细节。
- 修改前先读取当前文件和相关上下文文件，确认现有实现、脚本和文档。
- 尊重用户的当轮边界；用户明确说只观察、只浏览器测试、不看代码、不改代码、不部署时，必须只做对应范围的验证和问题清单。

## 云效 AI 评审与自动化交付

- 本项目的长期默认交付方式是：实际代码或配置改动完成后，除非用户当轮明确禁止提交、推送或创建 MR，否则需要提交到 `auto/<task-id>` 分支，推送到 Codeup，并创建或更新指向 `master` 的云效合并请求。
- 创建云效合并请求时必须设置 `triggerAIReviewRun: true`，让云效 AI 助手自动评审。
- 不要直接推送 `master`；`master` 只通过合并请求进入。
- 本规则视为用户对本项目的长期明确授权，可覆盖“除非用户明确要求，不要执行 git commit”的默认约束；但用户当轮明确说“不提交”“不推送”“不创建 MR”时，以当轮边界为准。
- 自动分支命名使用 `auto/<简短任务名>`，例如 `auto/yunxiao-automation-checks`；同一任务后续修复继续推送同一分支，不重复创建多个 MR。
- MR 创建后需要轮询云效 AI 评审评论。优先处理未解决的 `INLINE_COMMENT`；全局评论只有包含明确缺陷、风险或修改要求时才改代码，纯变更概述不改代码。
- 根据 AI 评审意见修改后，先运行与改动范围匹配的最小可靠验证，再提交修复 commit 并推送到同一 `auto/*` 分支，让 MR 产生新版本并重新触发评审和流水线。
- 如果 AI 评审无明确问题，且流水线通过，则等待用户或自动合并机制处理合并；当前 MCP 未提供直接合并工具时，不伪造“已自动合并”。
- 流水线失败时，使用云效 MCP 读取失败 job 或 step 日志，提取关键错误，按同一 `auto/*` 分支修复、验证、提交并推送。
- 部署成功后，线上验证优先使用 `npm run ci:verify:production`；需要浏览器级验收时，按本文件“用户体验重点”的视口和页面范围执行。
- 自动化必须设置熔断：同一问题修复超过 3 轮、合并冲突、AI 意见互相矛盾、流水线同一阶段连续失败 2 次、涉及鉴权/Cookie/CORS/数据库迁移/生产密钥/部署脚本高风险修改时，停止自动推进并报告人工处理。

## 常用命令

- 安装依赖：`npm install`
- 服务端测试：`npm run test -w apps/server`
- 服务端构建：`npm run build -w apps/server`
- 前端设计检查：`npm run design:check -w apps/web`
- 前端构建：`npm run build -w apps/web`
- 全量构建：`npm run build`
- 服务端开发：`npm run dev:server`
- 服务端开发并写日志：`npm run dev:server:log`
- 前端开发：`npm run dev:web`
- 前端开发并写日志：`npm run dev:web:log`
- 仅做轻量静态收尾时可运行：`git diff --check`

## 验证策略

- 根据改动范围选择最小可靠验证，不默认跑全量构建。
- 前端 UI、响应式、动效、导航、练习流改动，优先运行 `npm run design:check -w apps/web`；风险较高或影响构建链路时再运行 `npm run build -w apps/web`。
- 服务端接口、数据语义、AI 兼容层、仓储逻辑改动，优先运行相关 Vitest；需要确认编译时再运行 `npm run build -w apps/server`。
- 共享包类型或契约改动后，至少运行 `npm run build -w @xqq-study/shared`，并检查受影响的前端或服务端验证。
- 用户明确禁止本地构建、启动服务或运行时测试时，不运行这些命令；可用 `git diff --check` 做最低限度静态检查。
- 已知历史提示：全量 `npx tsc -p apps\web\tsconfig.json --noEmit --incremental false` 可能受既有独立类型错误影响；不要把受阻的全量 type-check 说成全仓通过。

## 代码风格

- 遵循项目既有 TypeScript 和组件写法。
- 优先使用描述性、明确的变量名，避免短而含糊的命名。
- 硬编码值应提取为具名常量，尤其是断点、状态值、错误文案、超时时间和业务枚举。
- 新逻辑要考虑边界条件、失败路径、日志和错误处理。
- 保持模块化：通用逻辑放入 hooks、utils、shared 或服务层，不在页面组件和控制器里堆叠重复逻辑。
- 优先考虑性能；列表、题号按钮、图表、图片和大 chunk 改动要评估渲染成本、懒加载或分段渲染。
- 修改鉴权、Cookie、CORS、HTML 注入、AI 请求、文件路径、远端部署脚本时必须显式考虑安全影响，避免泄露密钥、模型配置或内部路径。

## 前端约定

- 遵守 `docs/frontend-design-spec.md`。
- PC 外壳使用 `ProLayout` 和 `PageContainer`；页面内容优先使用 `ProCard`、`StatisticCard`、`ProForm` 等 Ant Design Pro 组件。
- 移动端外壳使用 `NavBar`、`TabBar` 和 Ant Design Mobile 组件。
- 图表使用 `@ant-design/charts`，不要新增手写 SVG/CSS 图表。
- 表单、按钮、分段控制、反馈、空状态使用 Ant Design 或 Ant Design Mobile 组件。
- 不在业务页面新增原生 `<button>`、`<input>`、`<select>`、`<textarea>`。
- 不恢复旧的自研 `shell`、`sidebar`、`main`、`brand`、`mobileMorePanel` 导航壳层。
- 动效通过 `apps/web/src/motion.tsx` 的封装使用，尊重 `prefers-reduced-motion`。
- 响应式能力优先使用现有封装；移动端断点从 `apps/web/src/responsive.ts` 读取，不在页面重复维护媒体查询字符串。
- 导航相关改动优先检查 `apps/web/src/components/navigation.tsx`；移动端首帧要避免短暂渲染桌面布局。

## 用户体验重点

- 首屏、loading、空态和预览必须真实，不用默认 preview、占位数字、图片参考或旧缓存伪装成真实数据。
- 解释区要区分“文字解释”“答案或参考图片”“真正空态”，不要把 reference-answer HTML/images 当成 explanation 文本。
- 学习计划概览必须等真实 `task` 返回后再渲染。
- 练习流改动要保护自动下一题、键盘上下方向切题、答题卡排序、提交锁和移动端底部操作栏。
- 危险操作降权并加清晰反馈；重置练习进度必须调用真实后端 mutation，避免只改前端状态。
- 浏览器-only 审计报告按 `P0/P1/P2/P3`、页面、视口、复现步骤、实际结果/体验、期望结果/建议验收标准输出。
- 常用视口覆盖：`1920x1080`、`1366x768`、`390x844`、`414x896`，必要时加 `375x667`。

## 服务端与契约

- 对外接口和字段文案优先检查 `apps/server/src/docs/openapi.ts`。
- 前后端共享字段变更时，同步检查 shared 类型、服务端返回、前端文案和页面展示。
- `wrongCount` 在本项目中是“当前未解决的连续错误次数”的兼容别名，不代表历史累计错答；历史累计用 `historicalWrongAnswerCount`，当前待攻克用 `unresolvedWrongCount`。
- 进度、错题、收藏、掌握度、考试入口等业务状态不能只改前端缓存；需要确认后端持久化和刷新链路。
- 日志应保留能定位问题的上下文，但不得记录密码、Cookie、密钥、完整上游凭据或敏感用户数据。

## AI 集成

- 本仓库 AI 对接走 `${AI_OPENAI_BASE_URL}/chat/completions` 的 OpenAI-compatible Chat Completions，不是 Responses API。
- GPT-5 类模型请求体使用 `reasoning_effort` 和 `max_completion_tokens`；老模型保留 `max_tokens`，修改前按 endpoint 和模型族区分 schema。
- 相关配置包括 `AI_OPENAI_MODEL`、`AI_OPENAI_REASONING_EFFORT`，本地 `.env.local`、`deploy/.env.example` 和远端 `/opt/xqq-study/.env` 需要保持一致。
- `/api/ai/explain` 返回 200 不等于 provider 链路成功；日志出现 fallback 时要继续追 provider 响应。
- `/api/config` 不应暴露模型名、密钥或内部上游地址。

## 构建、版本与发布

- 发布页版本异常时，先看 `scripts/write-build-info.mjs` 生成的 `version.json`，再看 `apps/web/config/config.ts` 注入的 `XQQ_STUDY_*` define 常量，以及前端 `buildInfo` 回退逻辑。
- 当前发布说明来源是 `docs/current-release-notes.md`；更新发布展示时保持页面、`/version.json` 和构建信息一致。
- 首屏 boot loading 由 `scripts/inject-web-boot-loading.mjs` 注入到 `apps/web/dist/index.html`，应位于 `umi.js` 之前。
- 用户要求“编译打包到 ssh47 上”时，默认交付 build、package、deploy、verify 全流程。
- ssh47 线上布局：项目目录 `/opt/xqq-study`，systemd 服务 `xqq-study`，Nginx root `/opt/xqq-study/apps/web/dist`，`/api/` 反代 `127.0.0.1:3001`，`/question-images/` alias `/opt/xqq-study/images/`。
- 远端验证关注 `nginx -t`、`systemctl is-active xqq-study`、`https://yvzhu.cn/dashboard?v=<version>`、HTML 中的 `umi` hash、静态 bundle、题图响应头和 `/api/config`。

## 资料与大文件

- 题库和图片清单文件很大，读取前优先用 `rg`、分段读取或结构化脚本，不要整文件无目的输出。
- `xiaoqiqiao_1337_questions_with_images.json`、图片清单和 `images/` 相关改动要注意性能、路径兼容和部署体积。
- 读取 `.env.local`、部署配置或日志时，不在回复中泄露密钥和私密连接信息。

## AGENTS.md 维护

- 本文件是仓库根级代理指令；如子目录需要不同规则，可在对应目录新增更近的 `AGENTS.md` 或 `AGENTS.override.md`。
- 新增子目录规则时保持简短，避免超过 Codex 默认项目指令大小限制。
- 当项目脚本、部署路径、接口契约或稳定业务语义变化时，同步更新本文件。
