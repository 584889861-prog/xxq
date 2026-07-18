# 人工智能训练师逐题内容审计目录

本目录保存 500 道题从输入快照到正式解析的可审计内容。原始题库仍由 `data/raw/ai_trainer_preliminary_500_questions.json` 管理；这里不复制历史 HCIP 数据，也不把旧解析草稿直接提升为正式内容。

## 目录

```text
data/ai-trainer-content/
├── schemas/                         五个 schemaVersion 1 契约
├── prompts/                         单题作者、盲审、复核、裁决提示词
├── questions/qNNN/
│   ├── input.json                   只读输入快照
│   ├── analysis.json                作者解析
│   ├── reviewer-independent-answer.json
│   ├── review.json
│   ├── adjudication.json            仅分歧题需要
│   ├── content.json                 最终可编译内容
│   ├── evidence/                    证据审计文件
│   └── visuals/                     原图、提示词和视觉审计记录
├── reports/                         校验、纠错、疑义和编译清单
├── pilot-question-numbers.json      固定 15 题 pilot
└── source-catalog.json              官方资料与原题来源状态
```

正式教学图只发布到 `data/raw/images/ai-trainer-qNNN-teaching.webp`。单题证据文件只能位于 `data/ai-trainer-content/questions/qNNN/evidence/`，不得写盘符路径、绝对路径、父目录跳转或仓库外路径。

## 状态机与代理隔离

固定状态机是：`prepared → authored → blind-answered → reviewed → adjudicated → compiled`。

- prepared：准备器从原题、全部选项和原答案生成不可变输入快照。
- authored：作者只处理一题，生成考点、术语、选项区别、证据和教学图。
- blind-answered：复核代理在看不到作者身份、答案、analysis、证据和图片时独立作答。
- reviewed：同一复核代理第二阶段读取作者产物，逐项完成质量门禁并记录 `reviewedContentHash`。
- adjudicated：只有存在答案分歧、证据冲突、题干不唯一或纠错时，由第三代理裁决。
- compiled：编译器只接收身份、哈希、证据、视觉、答案和门禁全部一致的 `content.json`。

每道题使用不同代理：作者、复核者和裁决者必须是不同的真实代理实例；作者不能复核自己。一次代理任务只允许一个题号和一个独占输出目录，禁止批量生成共享解析模板。

盲审者不得直接读取原始题库或带 `sourceAnswer`的 `input.json`。准备器完成后，只能通过受限命令取得题干、题型和选项：

```powershell
npm run ai-trainer:blind-input -- --question-number 5
```

该命令不输出原答案、`isReference`、旧解析、分类或可用于穷举答案的输入哈希。复核者将不含 `inputContentHash` 的草稿写入固定临时路径后，使用封存命令从封存输入内部注入承诺哈希：

```powershell
npm run ai-trainer:seal-blind -- --question-number 5
```

封存命令只读取固定的 `tmp/ai-trainer-content-work/qNNN/reviewer-independent-answer.draft.json`，只写入固定的正式盲答路径，并拒绝哈希已被手工填入的草稿、题号不一致、非法选项和未授权覆盖。盲答文件封存后，同一复核者才能进入第二阶段读取作者产物。

## 哈希规则

- `inputContentHash`：原始题干、题型、按键排序的全部选项和原答案的确定性 SHA-256；任一输入变化都会使旧产物失效。
- `analysisContentHash`、`independentAnswerContentHash`、`reviewContentHash`、`adjudicationContentHash`：对应 JSON 的规范化内容哈希。
- `reviewedContentHash`：复核者实际读取的作者内容哈希，必须与待编译分析一致。
- `excerptSha256`：证据短摘录的哈希；`sourceArtifactSha256` 只在真实取得二进制并计算后填写。
- 原图与正式 WebP 分别记录 SHA-256。正式文件名与题号必须一致，图片内容变化必须使 manifest 失效。

所有哈希使用小写 `sha256:` 前缀和 64 位十六进制。不得给未取得的原题、网页或课件补写假哈希。

## 证据与来源状态

证据优先级依次为：可核验原始题源、本地合法课件、人工智能训练师国家职业技能标准、官方职业培训包或课程、官方竞赛技术文件、国家标准或官方技术文档。生图只能帮助理解，不能作为事实证据。

`source-catalog.json` 使用以下状态：

- `available`：官方 URL 和元数据已核验；若是下载文件，已实际计算 SHA-256。
- `unverified`：存在来源线索，但无法建立到当前题库或文件的完整来源链。
- `unavailable`：已知资料当前无法取得，必须记录原因，URL、路径和哈希不得伪造。

状态本身不授予用途。每个目录项必须用 `allowedEvidenceUses` 明确声明机器可判定的用途：`answer-fact` 可支撑答案、定义和专业事实，且仅允许 `status=available` 的来源声明；`question-provenance` 只追溯原题或发布链；`curriculum-scope` 只证明课程或竞赛覆盖范围。题库线索、通知、技术文件或课程入口不能因“官方”二字自动成为答案证据。

每条单题证据必须有稳定 `sourceId`、HTTPS URL、页码或章节、短摘录、摘录哈希、获取时间、使用边界和支持的具体结论。`evidenceUse` 可显式声明用途并且必须落在来源的 `allowedEvidenceUses` 内；为兼容已写解析，缺少该字段时按最严格的 `answer-fact` 处理。正式解析至少要有一条有效的 `answer-fact`，来源追溯或课程范围证据不能替代专业事实证据。保存在仓库内的证据二进制必须同时提供受限相对路径和真实文件哈希；未保存时两者都为 `null`。

## 视觉解析

每题至少一张有效教学图。先检索课件或官方图并记录候选、采用或淘汰原因；没有合适图时使用 `ai-board-v1` 生图。视觉来源严格区分 `official-diagram`、`courseware-crop`、`generated-board` 和 `hybrid`。

- 纯官方图或课件裁剪图必须登记证据 ID、`sourceId`、页码、裁剪源路径和真实哈希，不要求也不允许伪造生图提示词。
- 生成板书图必须登记提示词版本、提示词文件、PNG 源图和哈希；`requiredStructures` 必须包含箭头及至少两种非箭头实质结构，例如流程、过程、层级、对比、实体或关系，`[flow, arrows]` 不能通过。
- 混合图必须同时登记课件来源和生成来源，不能用最终合成图哈希替代任一上游来源链。

板书图必须把专业概念绑定到可见实体；纯文字海报、装饰图、无关系框图、水印和与答案无关的插图不通过。正式 WebP 及其哈希始终登记。图片只能作教学表达；事实判断仍需回到证据条目。

生图完成后使用统一入库命令保留原始 PNG、复制提示词并生成正式 WebP：

```powershell
npm run ai-trainer:stage-image -- --question-number 39 --source-image <generated.png> --prompt-file tmp/ai-trainer-content-work/q039/prompt-v1.txt
```

命令输出两份真实哈希和固定相对路径，默认拒绝覆盖已存在的题图。只有经视觉复核确认需要返工时才增加 `--replace`；三个正式产物使用同一事务发布，失败时保留原文件。

## 答案纠错与疑义

作者确认原答案时，`confirmed` 的 proposed/grading 必须都等于原答案，`correction.required=false`；作者纠错时，`corrected` 的两份新答案必须相同且不同于原答案，`correction.required=true` 并记录原因和证据 ID；疑义题的 proposed/grading 和 `correction.newAnswer` 均为 `null`，不得伪装成已批准纠错。

单选题采用“最佳答案”口径：题干未写特殊条件时，按通常、主流、现代实践理解，选择最常规、最通用的选项。罕见反例、过度严格的术语边界或不影响命题意图的绝对词不单独构成取消计分理由；这类题正常计分，并用 `answerDecision.selectionCaveat` 公开说明答案为何不完美以及为何仍是最佳选项。只有通常语境下多个选项仍同等成立、选项缺失或没有任何可选答案时才进入 `ambiguous`。

裁决和最终内容不能依赖状态名静默改答案：只要 final 与 original 不同，即使状态为 `approved`，也必须完整记录 `correction.required=true`、原答案、新答案、原因和证据；两者相同时必须 `required=false` 且原因、证据为空。复核者不得在 approved verdict 中把作者答案换成另一答案。不能形成唯一结论或证据不足的题进入 `ambiguous`，其 `finalAnswer` 和 `gradingAnswer=null`，不进入普通计分练习。

## 隐私与安全

- 只接受 HTTPS 证据 URL；拒绝 `file:`、`javascript:`、数据 URL 和明文 HTTP。
- 不在 JSON、提示词、日志或报告中写入本机绝对路径、用户名、Cookie、密钥、内部地址或完整上游凭据。
- 代理只能提交纯文本结构化 JSON，不提交 HTML；展示层统一转义文本。
- 外部文件必须先核对发布者、内容类型、大小和哈希，不执行文档宏、脚本或嵌入对象。
- 短摘录只服务于定位和教学，不复制或重新发布完整受保护资料。

## 编译门禁

编译门禁逐题检查：题号和 `inputContentHash`、全部选项覆盖、术语四要素及关联知识点、证据可追溯和结论支撑、视觉概念绑定和两份资产哈希、作者与复核者身份隔离、`reviewedContentHash`、答案表现一致、纠错审计、分歧裁决、相对路径和安全文本。

单题作者、盲审、复核和必要裁决全部完成后，使用固定仓库路径生成正式 `content.json`：

```powershell
npm run ai-trainer:finalize -- --question-number 39
```

默认只在正式内容不存在时原子创建；相同字节重复执行不会改写文件。`--check` 只核验现有文件与确定性结果逐字节一致，绝不写盘；`--replace` 仅在现有文件的题号和 `inputContentHash` 与本题相同时原子替换漂移内容。命令不接受项目根目录、来源目录或自定义输出路径参数。

同一题号的恢复、读取、定稿、发布和写后复核受跨进程题级锁保护；锁使用心跳续租，并可在异常退出后的 stale 周期恢复。替换不会先移走可见的 `content.json`：事务先为旧 inode 创建同目录硬链接备份，再通过同目录 `rename` 原子替换候选文件，因此读者不会观察到路径缺口。锁内随后重新从磁盘读取全部工作流文件、再次执行完整定稿门禁并逐字节读取正式内容。

事务在发布前写入 `pending` journal，完整复核后写入并同步 commit 临时文件，紧接着再次确认锁心跳健康，才原子创建 commit marker；commit marker 是明确且不可逆的提交点。提交点之前发生错误、锁心跳损坏或 Node.js 进程崩溃时，本轮立即回滚，或由下次取得同题锁的进程根据候选/原内容哈希恢复原始状态并清理孤儿 `.tmp`、`.backup`。恢复过程的每次状态读取和文件变更前后也检查当前 lease；一旦失锁立即停止后续恢复变更，并保留足够事务元数据供新持锁进程继续处理。

提交点之后内容已成功提交；如果事务残留清理或锁释放仍报告异常，命令返回成功结果并在 `warnings` 中记录 `CONTENT_TRANSACTION_CLEANUP_FAILED`、`FINALIZATION_LOCK_RELEASE_FAILED` 或 `FINALIZATION_LOCK_COMPROMISED`，而不是抛出“失败但保留新内容”。未产生提交的 `--check` 和 `unchanged` 结果遇到锁释放失败仍返回失败。残留 journal、commit marker 或备份由下次锁内恢复安全清理。当前协议只保证 Node.js 进程异常退出后的恢复；因为没有对父目录执行 `fsync`，不承诺断电、操作系统或内核崩溃后的持久性。

任一门禁失败都只返回明确错误码和题号，不写正式题库。阶段性线上验收使用 `npm run ai-trainer:compile -- --scope available`：编译器只发现并接收已经生成 `content.json` 的题目，原始题库和分类仍保持 500 题完整覆盖，未审计题不伪造结构化解析并继续走兼容回退。正式全量发布使用 `--scope full`，必须覆盖 500 题。两种范围都先原子生成候选产物，再写结构化解析索引、纠错报告、疑义报告和 manifest；`--check` 模式不得修改正式数据。
