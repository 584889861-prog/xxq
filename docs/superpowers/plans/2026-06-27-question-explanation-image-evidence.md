# Question Explanation Image Evidence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 补齐 910 题中缺少解析图片的题目证据，并复核已有文字解析是否自然、准确、便于理解。

**Architecture:** 主流程只负责筛选、统一产物、截图标注和最终校验；子代理一次只审一道题，输出来源判断和文字质量结论。证据优先级固定为本地课件原文截图、华为官网产品手册、AI 生图。

**Tech Stack:** Node.js 20、现有题库 JSON、`tmp/courseware-index/courseware-index.jsonl`、Poppler `pdftoppm`、Python Pillow 图片标注、Codex `image_gen`。

---

### Task 1: Build The Missing-Image Work Queue

**Files:**
- Read: `xiaoqiqiao_1337_questions_with_images.json`
- Read: `tmp/question-explanation-drafts/qNNN.json`
- Create: `tmp/question-explanation-image-audit/work-queue.json`
- Create: `tmp/question-explanation-image-audit/README.md`

- [ ] **Step 1: Derive candidates**

Run a Node.js script that treats a question as missing an explanation image when all of these are false:

```js
String(question.explanationHtml ?? '').includes('<img')
|| (question.explanationImages ?? []).length > 0
|| (question.answerImages ?? []).length > 0
```

Expected current result: `436` candidate questions out of `910`.

- [ ] **Step 2: Include draft status**

For each candidate, attach:

```json
{
  "questionNumber": 1,
  "type": "判断",
  "hasQuestionImage": true,
  "draftExists": true,
  "draftExplanationLength": 3041,
  "status": "pending"
}
```

- [ ] **Step 3: Write queue atomically**

Write `tmp/question-explanation-image-audit/work-queue.json` with:

```json
{
  "version": 1,
  "totalQuestions": 910,
  "missingExplanationImageCount": 436,
  "sourcePriority": ["courseware", "huawei-manual", "generated-image"],
  "items": []
}
```

`items` must contain all candidate records.

### Task 2: One-Question Subagent Review

**Files:**
- Read: `tmp/question-explanation-agent-inputs/qNNN.json`
- Read: `tmp/question-explanation-drafts/qNNN.json`
- Read: `tmp/courseware-index/courseware-index.jsonl`
- Create: `tmp/question-explanation-image-audit/qNNN/review.json`

- [ ] **Step 1: Give the subagent exactly one question**

Prompt the subagent with one `qNNN.json` input file, one draft file, and this required output schema:

```json
{
  "questionNumber": 1,
  "decision": "courseware",
  "selectedEvidence": {
    "documentName": "HCIP-Security V4.0 培训教材.pdf",
    "unitType": "page",
    "unitNumber": 780,
    "whyThisEvidence": "原文直接说明 A/B 分别与 C 建点到点 IPSec VPN，隧道不备份并部署 DPD。"
  },
  "needsHuaweiManual": false,
  "needsGeneratedImage": false,
  "textReview": {
    "natural": true,
    "accurate": true,
    "studentFriendly": true,
    "issues": []
  },
  "recommendedCaption": "企业 A 的防火墙 A、B 分别与企业 B 的防火墙 C 建立点到点 IPSec VPN；隧道不备份，同时部署 DPD。"
}
```

- [ ] **Step 2: Enforce one question per subagent**

Never ask one subagent to review multiple question numbers. If a batch contains five questions, dispatch five subagents.

- [ ] **Step 3: Reject vague evidence**

If the selected evidence only shares keywords and does not directly support the answer, mark:

```json
{
  "decision": "huawei-manual",
  "needsHuaweiManual": true
}
```

### Task 3: Render And Annotate Courseware Evidence

**Files:**
- Read: `课件/HCIP-Security V4.0 培训教材.pdf`
- Read: `课件/HCIP-Security V4.0 实验手册.pdf`
- Create: `tmp/question-explanation-image-audit/qNNN/source-page.png`
- Create: `tmp/question-explanation-image-audit/qNNN/annotated.png`
- Create: `tmp/question-explanation-image-audit/qNNN/evidence.json`

- [ ] **Step 1: Render source page**

Use Poppler:

```powershell
pdftoppm -f <page> -l <page> -png -r 180 "<pdf-path>" "<output-prefix>"
```

Expected: one PNG rendered from the selected PDF page.

- [ ] **Step 2: Annotate**

Use Python Pillow to draw a visible red rectangle and a short Chinese callout around the evidence text or diagram area.

- [ ] **Step 3: Record evidence**

Write `evidence.json` with:

```json
{
  "questionNumber": 1,
  "sourceType": "courseware",
  "documentName": "HCIP-Security V4.0 培训教材.pdf",
  "unitType": "page",
  "unitNumber": 780,
  "sourceImage": "source-page.png",
  "annotatedImage": "annotated.png",
  "caption": "企业 A 的防火墙 A、B 分别与企业 B 的防火墙 C 建立点到点 IPSec VPN；隧道不备份，同时部署 DPD。"
}
```

### Task 4: Huawei Manual Fallback

**Files:**
- Create: `tmp/question-explanation-image-audit/qNNN/huawei-manual.json`
- Create: `tmp/question-explanation-image-audit/qNNN/annotated.png`
- Create: `tmp/question-explanation-image-audit/qNNN/evidence.json`

- [ ] **Step 1: Search official Huawei sources only**

Use web search restricted to official Huawei domains when local courseware does not directly support the answer.

- [ ] **Step 2: Capture source details**

Record URL, product/manual title, section title, and the exact reason it supports the answer.

- [ ] **Step 3: Avoid unsupported claims**

If the manual only provides adjacent background and not the answer basis, continue to Task 5.

### Task 5: Generated Image Fallback

**Files:**
- Create: `tmp/question-explanation-image-audit/qNNN/generated-prompt.txt`
- Create: `tmp/question-explanation-image-audit/qNNN/generated.png`
- Create: `tmp/question-explanation-image-audit/qNNN/evidence.json`

- [ ] **Step 1: Generate only when evidence is absent**

Use `image_gen` only after courseware and official Huawei manual sources fail to provide usable visual evidence.

- [ ] **Step 2: Make an educational visual**

The image must be a neutral learning diagram, no Huawei logo, no fake UI, no invented command output, and no claim of being source material.

- [ ] **Step 3: Label provenance**

Set `sourceType` to `generated-image` and include the final prompt in `generated-prompt.txt`.

### Task 6: Final Quality Gate

**Files:**
- Read: `tmp/question-explanation-image-audit/work-queue.json`
- Read: `tmp/question-explanation-image-audit/qNNN/evidence.json`
- Read: `tmp/question-explanation-image-audit/qNNN/review.json`
- Create: `tmp/question-explanation-image-audit/progress.json`

- [ ] **Step 1: Validate every completed question**

For each completed question, require:

```json
{
  "reviewExists": true,
  "evidenceExists": true,
  "annotatedImageExists": true,
  "textReviewPassed": true
}
```

- [ ] **Step 2: Track blocked questions**

If a question needs Huawei manual search or generated image, leave it as `blocked-for-source` until the fallback is completed.

- [ ] **Step 3: Do not run Maven**

This task does not require Maven. Use only targeted Node/Python validation and file existence checks unless explicitly requested otherwise.

---

# Companion Positive Feedback And Asset Pipeline Plan

> This companion section is kept in the existing planning document so the current MR remains within the 100-file 云效 AI review limit while still preserving a concrete implementation plan.

**Goal:** 完成刷题页正向反馈产品闭环，让学习过程从“倒计时压力”转为“有人陪、做题有反馈、互动有回响、换装有奖励”的轻量陪伴系统。

**Boundary:** 角色保持成年原创角色、轻恋爱、轻暧昧、非露骨；可以做成人角色魅力、泳装、约会装、睡衣、COS 等氛围，但不做露骨内容、不复制受版权保护角色身份、不使用未成年叙事。

## 台词与陪伴核心

- [x] 台词库：`live2dStudyCompanionDialog.ts` 维护 `COMPANION_DIALOG_LIBRARY`，覆盖点击、学习提醒、答对、答错、投喂、摸头、睡觉、撒娇、鼓励、庆祝、安慰和剧情。
- [x] 点击对话：点击看板娘触发 `tap` 台词，使用当前答题数、连对数、学习时长和好感等级格式化文本；同时显示三枚本地接话按钮，按答题状态切换“陪我拆错题 / 夸我一下 / 再鼓励我”、下一小目标和小剧情。
- [x] 随机学习陪伴消息：`COMPANION_RANDOM_MESSAGE_INTERVAL_MS` 定时触发 `studyPrompt`，避免压力型倒计时。
- [x] 答题状态触发台词：答对走 `correct` / `celebrate`，答错走 `wrong` / `comfort`，连对走 `streak`。
- [x] 冷却时间：互动动作使用 `cooldownUntilByActionId`，重复点击显示剩余秒数。
- [x] 开关设置：台词、陪伴提醒、动效分别由设置开关控制并持久化。
- [x] 学习回顾：看板娘常驻显示已学习分钟、已完成题数、连对状态和“下一小目标”，使用正向提示替代压力倒计时。

## 互动动作

- [x] 投喂：动作 id `feed`，有状态反馈、台词、冷却和好感奖励。
- [x] 摸头：动作 id `pet`，有状态反馈、台词、冷却和好感奖励。
- [x] 睡觉：动作 id `sleep`，有较长 active 时间和睡眠台词。
- [x] 撒娇：动作 id `coax`，走轻暧昧但非露骨台词。
- [x] 鼓励：动作 id `encourage`，用于疲劳时给正向学习提示。
- [x] 答对庆祝：答对时进入 `celebrate` 动作状态，搭配烟花和胜利提示音。
- [x] 答错安慰：答错时进入 `comfort` 动作状态，强调错题是定位器。

## 换装系统

- [x] Web 分层立绘：`CompanionLayeredAvatar` 使用四姿态基础底模，再叠加头饰、发饰、发色、眼镜、表情、项链、耳饰、上衣、下衣、首饰、裤袜、鞋靴和配饰。
- [x] 一键套装：`COMPANION_WARDROBE_PRESETS` 只负责快速填入推荐组合；之后每个槽位都可以独立调整，不因为换上衣自动覆盖裤袜或鞋靴。
- [x] 自由混穿：支持只穿鞋靴不穿裤袜、只穿裤袜不穿鞋靴、上下衣物混穿、头饰与发饰单独切换。
- [x] 自定义配色：上衣、下装、裤袜、鞋靴和点缀色通过 ColorPicker 写入 CSS 变量，允许同一衣物按用户偏好换色。
- [x] 腿部搭配规则：服装语义搭配优先；校园 Q 版保留深色裤袜叠白袜，粉白水手、睡衣、运动、厨娘、连帽外出和白色洛丽塔分别按衣物语义选择白袜、拖鞋、运动袜、错落袜、短靴或连裤袜。
- [x] 正式套装范围：只保留 `school-q`、`street-sailor-pink`、`retro-garden-dress`、`rabbit-sleepwear`、`retro-gym-sport`、`cat-chef`、`hoodie-backpack`、`white-lolita` 八套。
- [x] 展开入口：角色衣物切换、羁绊和目标默认收起，只通过衣柜、爱心和任务 icon 展开。
- [x] 去展示化说明：制作评估和衣物介绍不在产品界面常驻显示，只保留在计划与审计文档中。
- [x] 羁绊解锁：睡衣、日常外出、主题 COS 和精致风格按羁绊等级逐步开放，换装成为学习陪伴奖励。
- [x] 解锁反馈：羁绊升级时看板娘会提示新解锁套装，羁绊面板常驻显示下一套装奖励。
- [x] Cubism/Live2D 制作评估：只在内部计划保留分层切片、物理摆动、表情动作、口型同步和阶段门槛；Web 分层稳定后再进入模型制作，产品界面不常驻显示。

## 简单骨骼动画

- [x] 分层节点：当前身体、头发、脸、上衣、手臂、下装、腿部、袜子、鞋和配饰都是独立节点。
- [x] 呼吸：通过 CSS motion 做轻微 scale / translate。
- [x] 眨眼：眼睛节点使用动画间隔压缩高度。
- [x] 分段动作：`feed` 抬左手和上衣轻弹，`pet` 让头发、头部和脸一起点头，`sleep` 让眼睛保持闭合呼吸，庆祝和安慰分别驱动手臂、上衣与脸部节点。
- [x] 身体轻晃：`data-companion-motion` 控制整体轻晃、庆祝和安慰状态。
- [x] 动作状态机：`resolveCompanionMotionState` 合并互动动作和答题反馈动作。

## 恋爱陪伴剧情

- [x] 学习时长：每 10 分钟给好感奖励，推动剧情解锁。
- [x] 连续答题：连对达到阈值给额外好感，解锁信任感台词。
- [x] 投喂 / 摸头互动：首次投喂和首次摸头分别解锁剧情。
- [x] 羁绊面板：展示好感等级、剧情解锁数量和下一阶段提示。
- [x] 后续剧情扩展：补足睡觉、撒娇、鼓励和长时间学习的轻恋爱剧情分支。

## 成人角色魅力

- [x] 睡衣：`rabbit-sleepwear` 采用居家光腿和拖鞋。
- [x] COS：`cat-chef` 采用猫耳厨娘、黄白错落袜和黄围裙。
- [x] 日常与精致方向：`hoodie-backpack`、`white-lolita`、`retro-garden-dress` 覆盖日常服、精致服和主题装。

## 资产生成流水线

- [x] 初版衣物系统：已按用户选定范围接入 `school-q`、`street-sailor-pink`、`retro-garden-dress`、`rabbit-sleepwear`、`retro-gym-sport`、`cat-chef`、`hoodie-backpack`、`white-lolita`。
- [x] 四姿态基础底模：`q-companion-base-idle.png`、`q-companion-base-correct.png`、`q-companion-base-cheer.png`、`q-companion-base-thinking.png` 作为分层换装底层，避免直立站桩。
- [x] 初版资源标准化：8 个套装 PNG 和 4 个底模 PNG 已统一为 1024 x 1024 透明背景，单文件压缩体积不超过 1,200,000 bytes。
- [x] 子代理生成：将 8 个套装分为 3 组，子代理只负责生成或清理图片，不负责合并代码。A 组：`school-q`、`street-sailor-pink`、`retro-garden-dress`；B 组：`rabbit-sleepwear`、`retro-gym-sport`、`cat-chef`；C 组：`hoodie-backpack`、`white-lolita`。
- [x] 姿态生成队列：产品内不展示队列；计划保留 A/B/C 子代理批次和 correct / cheer / thinking / idle 覆盖要求，后续补图继续按衣物语义搭配腿部。
- [x] A 组姿态资源接入：`school-q`、`street-sailor-pink`、`retro-garden-dress` 已补齐 `idle`、`correct`、`cheer`、`thinking` 四姿态，保持校园深袜叠白袜、粉白白袜和复古白短袜的语义搭配。
- [x] B 组姿态资源接入：`rabbit-sleepwear`、`retro-gym-sport`、`cat-chef` 已补齐 `idle`、`correct`、`cheer`、`thinking` 四姿态，保持睡衣居家拖鞋、运动白袜和厨娘黄白错落袜。
- [x] C 组姿态资源接入：`hoodie-backpack`、`white-lolita` 已补齐 `idle`、`correct`、`cheer`、`thinking` 四姿态，保持红袜短靴和白色连裤袜。
- [x] 全量姿态资源接入：8 个生成套装均已接入四姿态静态资源，服装选择器不再把生成套装标为 idle-only。
- [x] 人工审核：主线逐张检查风格一致、成年原创边界、透明背景、压缩体积、构图完整和腿部搭配；服装语义搭配必须优先，不把袜装当默认模板，粉白衣物优先白袜或光腿。全量人工审核清单见 `docs/superpowers/audits/2026-06-30-companion-asset-audit.json`。
- [x] 透明边缘抽样门禁：测试读取 PNG alpha 通道，要求四角保持透明且主体有足够可见像素，避免把有底色、裁切过紧或空白资源接入。
- [x] 资源规格：每张静态图使用 1024 x 1024 PNG 源图，透明背景，生产 PNG 压缩体积不超过 1,200,000 bytes。
- [x] 姿态扩展：每个套装补齐 `q-companion-idle.png`、`q-companion-correct.png`、`q-companion-cheer.png`、`q-companion-thinking.png` 四个姿态。
- [x] 姿态覆盖标记：服装选择器标题显示每套资源的姿态覆盖度，idle-only 套装明确走缺图自动回退。
- [x] 姿态缺失回退：静态套装优先加载当前姿态图，缺图时依次回退到同套 `idle`、默认套装当前姿态和默认 `idle`。
- [x] 代码接入：只把审核通过的资源放入 `apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-<pose>.png`。
- [x] 验证门禁：运行 `npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts apps/web/src/styles.test.ts`、`npm run design:check -w apps/web` 和必要的前端构建。
