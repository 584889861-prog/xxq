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
