# 看板娘换装未完成工作队列

日期：2026-07-03

本队列只记录 Task 5 之后仍需推进的具体工作。每个条目必须能单独派给 worker，且写明文件所有权，避免多个 worker 同时修改 `Live2DStudyCompanion.tsx` 或同一组 validator 文件。

## 全局阶段门禁

这些门禁优先级高于单个 worker 的局部目标；任一 worker 命中门禁失败时停止推进，不在同一任务里用临时方案绕过。

### Gate A：草稿图不得直接 approved

- `apps/web/public/live2d/study-companion/layers-imagegen/**` 只允许作为 draft 候选来源。
- 来自生图、审稿、旧 v1 manifest 的资源，即使视觉可用，也必须保持 `sourceMode: "draft"`、`approvalStatus: "draft"` 或 `"blocked"`、`approvedForMixAndMatch: false`。
- 只有复制到 `apps/web/public/live2d/study-companion/layers-production/**`、四姿态真实 PNG 全部存在、自动 validator 通过、人工 QA audit JSON 通过后，manifest 才能写 `sourceMode: "production-png"`、`approvalStatus: "approved"`、`approvedForMixAndMatch: true`。
- 验收命令：
  ```powershell
  $draftApprovedMatches = rg -n '"sourceMode":\s*"draft"|"layers-imagegen"|approvedForMixAndMatch|approvalStatus' apps/web/public/live2d/study-companion/wardrobe-manifest.json
  $draftApprovedMatches
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  git diff --check
  ```

### Gate B：禁止 CSS 伪层和单品级 CSS 修图

- 禁止用 `::before`、`::after`、`content: url(...)`、`background-image`、渐变、box-shadow、filter、mask、clip-path 或 canvas 临时合成来生成衣物、发型、配饰层。
- 看板娘 wardrobe layer 只能来自 `renderPlan.layers` 中的真实 `<img>` 图层；CSS 只保留通用定位、尺寸、pointer-events、响应式布局。
- 禁止按 item、option、part、slot selector 设置 `z-index|transform|translate|scale|rotate|top|right|bottom|left|inset|margin|padding|width|height|object-position|filter|opacity|clip-path|mask` 来修补资产。
- 验收命令：
  ```powershell
  $forbiddenCompanionCssMatches = rg -n 'live2dStudyCompanion.*::(before|after)|data-companion-layer-(item|option|part|slot).*::(before|after)|content:\s*url\(|background-image:.*(layers-imagegen|layers-production)|data-companion-layer-(item|option|part|slot).*?(transform|z-index|clip-path|mask|filter|object-position)' apps/web/src/styles.css
  if ($forbiddenCompanionCssMatches) {
    $forbiddenCompanionCssMatches
    throw 'Forbidden companion CSS pseudo layer or item-level CSS repair remains'
  }
  npx vitest run apps/web/src/styles.test.ts apps/web/src/components/Live2DStudyCompanion.test.ts
  git diff --check
  ```

### Gate C：真实 PNG 准入

- 每个生产 part 必须有 `idle`、`correct`、`cheer`、`thinking` 四个 `1024x1024` 透明 `PNG RGBA` 文件。
- PNG 必须保留完整画布坐标：`no trim`、`no crop`、`no resize`、`no coordinate shift`。
- 四角透明，边缘 alpha 干净；不得含身体、脸、皮肤、背景、投影、题卡 UI、文字水印、棋盘格或整身合成图。
- 任一 pose 失败时，该 item 的该 part 不得进入 approved；不允许用 `idle` 重命名冒充其他姿态。

### Gate D：Cubism/Live2D 不抢跑

- Web layered wardrobe 未稳定、golden outfit 未 approved、浏览器验收未通过前，不新增 `.psd`、`.moc3`、`.model3.json`、贴图 atlas、Cubism runtime 依赖或真实模型资源。
- Cubism 只允许先产出规格、映射、fallback 契约和 QA 矩阵。
- 未来 runtime 必须把 Web layered 作为 fallback；Cubism 加载失败不能阻断练习、答题、切题、衣柜打开和关闭。

## 生图生产执行计划

本节是 Q5-IMG、Q5-C、Q5-D 的共同输入，不允许 worker 自行改目录和命名。

### 画布、格式和目录

- 固定输出：`1024x1024`、透明背景、`PNG RGBA`、完整画布坐标。
- 必备姿态：`idle`、`correct`、`cheer`、`thinking`。
- draft 目录：`apps/web/public/live2d/study-companion/layers-imagegen/<slot>/<item>/<partRole>/q-companion-<pose>.png`。
- production 目录：`apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<partRole>/q-companion-<pose>.png`。
- prompt pack 路径：`scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json`。
- prompt pack 说明：`scripts/companion-wardrobe/prompt-packs/README.md`。
- batch CLI：`scripts/companion-wardrobe/create-companion-imagegen-batch.mjs`。

### slot、part 和文件命名

| slot | item 命名 | partRole 允许值 | production 文件 |
| --- | --- | --- | --- |
| `hairBack` | kebab-case，如 `soft-bob-brown` | `back`、`tail-back`、`side-back` | `q-companion-<pose>.png` |
| `hair` | kebab-case | `base`、`side` | `q-companion-<pose>.png` |
| `hairFront` | kebab-case | `front`、`bangs`、`side-front` | `q-companion-<pose>.png` |
| `topBack` | kebab-case | `back`、`cape-back`、`hood-back` | `q-companion-<pose>.png` |
| `top` | kebab-case | `base`、`sleeve-left`、`sleeve-right`、`hem` | `q-companion-<pose>.png` |
| `topFront` | kebab-case | `front`、`collar`、`ribbon`、`jacket-front` | `q-companion-<pose>.png` |
| `bottom` | kebab-case | `base`、`skirt-front`、`skirt-back-visible`、`pants` | `q-companion-<pose>.png` |
| `legwear` | kebab-case | `base`、`left-leg`、`right-leg`、`cuff` | `q-companion-<pose>.png` |
| `shoes` | kebab-case | `base`、`left-shoe`、`right-shoe`、`sole` | `q-companion-<pose>.png` |
| `headwear` | kebab-case | `base`、`brim`、`crown`、`veil` | `q-companion-<pose>.png` |
| `hairAccessory` | kebab-case | `clip`、`bow`、`pin`、`flower` | `q-companion-<pose>.png` |
| `necklace` | kebab-case | `chain`、`pendant`、`choker` | `q-companion-<pose>.png` |
| `jewelry` | kebab-case | `earring-left`、`earring-right`、`bracelet`、`ring` | `q-companion-<pose>.png` |
| `accessoryBack` | kebab-case | `bag-back`、`wing-back`、`tail-back`、`prop-back` | `q-companion-<pose>.png` |
| `accessoryFront` | kebab-case | `bag-front`、`strap-front`、`held-prop`、`prop-front` | `q-companion-<pose>.png` |

命名硬规则：

- `<slot>` 必须来自上表或 manifest 已定义 slot。
- `<item>` 必须是稳定 kebab-case，不含中文、空格、随机模型文件名、审核备注、版本号。
- `<partRole>` 必须来自当前 slot 的允许值。
- `<pose>` 只能是 `idle|correct|cheer|thinking`。
- 任一路径片段不得包含 `..`、`/`、`\`、URL 编码、冒号、空格、查询串、hash、Windows 盘符或远端 URL。

### 批次大小和执行方式

- 默认批次：每个 item、每个 partRole、每个 pose 生成 `6` 个候选。
- 关键首套 golden outfit：每 pose 建议 `8-12` 个候选；仍只允许把人工选中的一个候选复制为该 pose 的 draft review 路径。
- batch id 格式：`<yyyy-mm-dd>-<slot>-<item>-v###`，例如 `2026-07-03-top-sailor-collar-v001`。
- CLI 只输出 batch plan JSON，不写 PNG：
  ```powershell
  node scripts/companion-wardrobe/create-companion-imagegen-batch.mjs --source-outfit school-q --slot top --item sailor-collar-navy --part-role base --item-style "navy sailor blouse" --palette "navy, cream" --material cotton --template-reference study-companion-v2 --batch-id 2026-07-03-top-sailor-collar-v001 --candidate-count-per-pose 6
  ```
- batch plan 必须保存或粘贴进 audit JSON，至少保留 `batchConfigHash`、`positivePromptHashes`、`negativePromptHash`、`outputPaths`、`seeds`、`template.reference`。

### alpha、画布和边缘要求

- 四角 `16x16` 采样区 alpha 必须全为 `0`。
- 非透明 bbox 不得触碰画布边缘，除非该 slot 的 fitMask 明确允许。
- fitMask 外抗锯齿溢出不超过 `2px`，且溢出像素 alpha 不超过 `64`。
- forbiddenMask 命中必须低于 `0.01%`，脸、眼、嘴、身体皮肤、背景、题卡 UI 区域不得出现可见 alpha。
- seam gap 或 overlap 不超过 `2px`；跨 part 的连续透明裂缝不得超过 `8px`。
- 普通 part 单文件不超过 `1.2MB`；发型、披肩、背包、透明薄纱等复杂 part 单文件不超过 `2MB`，超预算必须记录压缩或清修原因。

### 人工审核字段

每个 batch 必须写 `docs/superpowers/audits/<batch-id>-qa.json`，字段固定如下：

```json
{
  "batchId": "2026-07-03-top-sailor-collar-v001",
  "slot": "top",
  "item": "sailor-collar-navy",
  "partRole": "base",
  "templateReference": "study-companion-v2",
  "candidateCountPerPose": 6,
  "poses": {
    "idle": {
      "selectedCandidateId": "idle-03",
      "pngSha256": "sha256:<hash>",
      "alphaCheck": "pass",
      "fitMaskCheck": "pass",
      "forbiddenMaskCheck": "pass",
      "seamCheck": "pass",
      "edgeCheck": "pass",
      "reviewDecision": "approved-for-production-copy"
    }
  },
  "contactSheetHash": "sha256:<hash>",
  "crossOutfitCombinationIds": ["default", "mix-001", "mix-002", "mix-003"],
  "viewportChecks": ["1920x1080", "1366x768", "390x844", "414x896"],
  "issues": [],
  "reviewer": "<name-or-worker-id>",
  "reviewedAt": "2026-07-03T00:00:00+08:00",
  "finalDecision": "approved-for-production-copy"
}
```

审核结论只允许：

- `approved-for-production-copy`：允许进入 Q5-C1 复制真实 PNG，但还不是 manifest approved。
- `needs-cleanup`：保留 draft，清修后重跑自动和人工验收。
- `rejected-regenerate`：丢弃本批候选，按失败重生规则开新 batch。
- `blocked`：缺母版、mask、审稿人、真实 PNG 或前置代码门禁。

### 失败重生规则

- `P0`：带身体、脸、背景、投影、白底、棋盘格、整身合成、路径不安全、非透明 PNG、尺寸非 `1024x1024`。处理：整批 rejected，换 seed 或收紧 prompt 后生成新 batch，旧 batch 不得进入 production。
- `P1`：四姿态风格身份不一致、关键 seam 错位、跨 slot 污染、混搭断层。处理：同 item 同 part 四姿态一起重生，不能只替换单张 pose。
- `P2`：边缘脏、材质轻微漂移、局部比例可清修、体积超预算但不影响遮挡。处理：允许清修一次；清修后必须重算 hash 并重跑 validator/contact sheet。
- `P3`：audit 字段缺失、contact sheet 排版不清、命名可读性弱但路径安全。处理：补审计记录，不重生 PNG。
- 同一 item 同一 part 连续 `2` 个 batch 因相同 P1 失败时，标记 `blocked`，由资产 owner 重新检查母版、fitMask、prompt pack 和 part 拆分。

### outfits 动作母源与 source-pixel 提取目标

- 新增长期目标：以 `apps/web/public/live2d/study-companion/outfits/**/q-companion-<pose>.png` 内的完整人物形象作为动作、服装纹理、表情气质和材质风格母源，重做更灵动、可爱、俏皮的 Q 版学习伙伴姿态；当前 `idle|correct|cheer|thinking` 不得继续复用同一呆板站姿。
- 动作要求：同一套 outfit 的四姿态必须有可辨识动作差异，例如 `idle` 轻微侧身或小幅摆手、`correct` 轻快肯定动作、`cheer` 明确高举或跳跃感、`thinking` 歪头托腮或小步内扣；衣袖、裙摆、书包、帽子、发饰等必须随动作产生合理形变。
- PS 职责：用本机 Photoshop 从 full outfit 中剥离衣物、配饰、纹理、局部遮挡和边缘参考，输出 reference-only 切片、mask、overlay 和 PSD 证据；PS 剥离结果不得直接作为 production layer，也不得通过缩放/平移冒充修复。
- 提取职责：以已确认、逐 pose 匹配的 full outfit 人物整图为唯一衣物像素权威，只删除人物主体、非目标 slot、背景和阴影到透明 alpha；目标衣物可见像素只能从源图同坐标复制，透明洞保留透明，不得重新生成、补画或创建替代衣物。
- 安全边界：不得生成裸、无衣、内衣态、透明人体、皮肤细节人体或“脱衣后身体补全”。所谓“人体框架补充”必须实现为 `neutral opaque base`、`opaque bodysuit reference` 或已有 `base/q-companion-base-<pose>.png` 的安全姿态框架，只能作为 geometry authority。
- 几何权威：`base/q-companion-base-<pose>.png` 与 `wardrobe-manifest.templateAnchors` 是 pose、比例、相机、锚点的唯一几何权威；`outfits/**` 是可见衣物像素权威，PS 剥离图只作为 mask、overlay 和人工审图证据。
- 审计输入：`docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json` 是 outfits 到 full outfit source、现有拆层、base pose 和安全策略的权威清单。
- 失败回退：任一候选出现姿态呆板、动作未随 outfit 变化、衣物不跟随肢体、带身体/皮肤、整身合成、CSS/PS 位移修复假象、后领口/后袖口补画或非源像素衣物，均按 `source-image-mismatch` 或 `source-edit-not-supported` 处理；连续失败后先检查母源、fit mask、source-edit policy 和删除 mask，不得用 prompt 授权重绘或补全衣物。

## 当前阻塞图

### 2026-07-04 当前执行状态

- 自动 fit 当前口径：`44/44` pass；`retryQueue` 已清空。
- `pink-sailor`、`chef-hat` 已通过透明边界清理进入 `fit-checked`，证据见 `docs/superpowers/audits/2026-07-04-candidate-fit-repair-and-golden-blocker.json`。
- `retro-garden`、`frilled-headband`、`rabbit-hood` 已用 `layers-canonical` 的四姿态 PNG 覆盖当前 `layers-imagegen` 候选并通过 fit；三者仍是 `visual-review-only`，不得复制 production。
- `golden-placeholder-top` 已补齐 `layers-imagegen` 四姿态派生候选并通过 fit，证据见 `docs/superpowers/audits/2026-07-04-golden-placeholder-top-derived-candidate.json`；它沿用 `hoodie-backpack` 几何，可能继承 cheer 抬手袖子不随动作的视觉风险，仍是 `visual-review-only`，真实 manifest 继续保持 production blocked，不得复制 production 或直接 approved。
- 当前 production readiness：`17 ready / 27 blocked`；fit 通过不等于 production approved。
- 清理边界：本轮只删除临时诊断文件；`layers-imagegen`、`layers-production`、`layers-canonical`、`outfits`、candidate evidence 均保留。旧 `layers` 与 `ai-beauty` 需要独立归档比对任务后再删。

```mermaid
flowchart TD
  W5B["W5-B blocked golden placeholder"] --> W5C["W5-C real production PNG"]
  W5IMG["W5-IMG image generation batch CLI"] --> W5C
  W5C --> W5D["W5-D approve + validator + contact sheet"]
  W6A["W6-A CompanionLayeredAvatar"] --> W6C["W6-C host integration"]
  W6B["W6-B CompanionWardrobePanel"] --> W6C
  W5D --> W6C
  W6C --> W7A["W7-A browser acceptance"]
  W6C --> W7C["W7-C failure layer manual acceptance"]
```

## Active 并行队列

### Q4-L1：legacy manifest runtime adapter

- **目标：** 让 runtime loader 能读取当前 schemaVersion 1 manifest，但必须把旧 `imagegen-layer` 项全部降级为 draft，不能进入 approved。
- **写入文件：**
  - `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`
  - `apps/web/src/components/live2d-companion/wardrobe/manifestLoader.ts`
  - `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts`
  - `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts`
- **禁止写入：** `Live2DStudyCompanion.tsx`、`styles.css`、PNG 文件。
- **验收：**
  - `normalizeWardrobeManifest` 仍然严格只接受 schemaVersion 2。
  - `normalizeWardrobeManifestDocument` 或 loader 可接受 schemaVersion 1。
  - v1 `imagegen-layer` 即使旧字段里写过 `approvedForMixAndMatch: true`，runtime 结果也必须是 `sourceMode: "draft"`、`approvalStatus: "draft"`、`approvedForMixAndMatch: false`。
  - blocked production placeholder 保持 blocked 和 `missing-production-png`。
- **验证：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts
  ```

### Q5-B1：blocked approval status

- **目标：** manifest 与 validator 接受 `approvalStatus: "blocked"`，但 blocked 永远不可被 UI 当作 approved。
- **写入文件：**
  - `apps/web/src/components/live2d-companion/wardrobe/types.ts`
  - `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`
  - `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts`
  - `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
  - `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
  - `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
- **禁止写入：** `apps/web/src/components/Live2DStudyCompanion.tsx`、`apps/web/src/styles.css`、PNG 文件。
- **验收：**
  - blocked item 带 `blockedReason: "missing-production-png"`。
  - `filterApprovedWardrobeItems` 不返回 blocked。
  - validator warning 能说明缺真实 PNG，但 summary 的 `approvedItemCount` 不增加。
- **验证：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts
  node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  ```

### Q5-IMG1：imagegen batch CLI

- **目标：** 把 prompt pack 变成可执行 batch plan，输出四姿态 prompt、路径和追踪字段。
- **写入文件：**
  - `scripts/companion-wardrobe/create-companion-imagegen-batch.mjs`
  - `scripts/companion-wardrobe/create-companion-imagegen-batch.test.mjs`
  - `scripts/companion-wardrobe/prompt-packs/README.md`
- **禁止写入：** `apps/web/src/**`、`wardrobe-manifest.json`、PNG 文件。
- **验收：**
  - CLI 只输出 JSON，不写 PNG。
  - output paths 只指向 `layers-imagegen`。
  - slot、partRole、item path segment 都有安全校验。
  - 错误信息不泄露 token/query。
- **验证：**
  ```powershell
  node --test scripts/companion-wardrobe/create-companion-imagegen-batch.test.mjs
  node scripts/companion-wardrobe/create-companion-imagegen-batch.mjs --source-outfit school-q --slot top --item sailor-collar-navy --part-role base --item-style "navy sailor blouse" --palette "navy, cream" --material cotton --template-reference study-companion-v2 --batch-id 2026-07-03-top-sailor-collar-v001
  ```

### Q6-A1：renderPlan avatar component

- **目标：** 新建独立 `CompanionLayeredAvatar`，只消费 renderPlan，不硬编码 legacy draft layer。
- **写入文件：**
  - `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`
  - `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.test.tsx`
- **禁止写入：** `Live2DStudyCompanion.tsx`、`styles.css`、manifest、scripts。
- **验收：**
  - DOM 顺序完全等于 `renderPlan.layers`。
  - base layer 和 wardrobe layer 使用现有通用 class。
  - 单层 `onError` 后只隐藏失败 layer，并设置 `data-companion-layer-error="true"`。
- **验证：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/CompanionLayeredAvatar.test.tsx
  ```

### Q6-B1：wardrobe panel component

- **目标：** 新建独立 `CompanionWardrobePanel`，后续由宿主传入 manifest 派生选项和冲突。
- **写入文件：**
  - `apps/web/src/components/live2d-companion/CompanionWardrobePanel.tsx`
  - `apps/web/src/components/live2d-companion/CompanionWardrobePanel.test.tsx`
- **禁止写入：** `Live2DStudyCompanion.tsx`、`styles.css`、manifest、scripts。
- **验收：**
  - 使用 Ant Design 控件，不新增原生表单控件。
  - 包含 `看板娘衣柜预览`、`看板娘套装卡片`、`看板娘单品分组`、`看板娘搭配冲突提示` aria label。
  - blocked、draft、reviewing 项不可触发选择。
- **验证：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/CompanionWardrobePanel.test.tsx
  npm run design:check -w apps/web
  ```

## 下一个串行队列

### Q6-C1：host manifest loading

- **前置：** Q4-L1、Q5-B1、Q6-A1、Q6-B1。
- **目标：** `Live2DStudyCompanion.tsx` 加载 manifest，但 production approved 为空时保留当前 legacy draft 预览。
- **写入文件：**
  - `apps/web/src/components/Live2DStudyCompanion.tsx`
  - `apps/web/src/components/Live2DStudyCompanion.test.ts`
- **验收：**
  - import `loadWardrobeManifest`、`createWardrobeRenderPlan`、`resolveWardrobeSelectionCompatibility`、`createWardrobePreloadQueue`。
  - manifest 加载失败不影响答题和现有陪伴交互。
  - 没有 approved production item 时，不请求不存在的 `layers-production` PNG。
- **验证：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts
  npm run design:check -w apps/web
  ```

### Q5-C1：real PNG intake

- **前置：** Q5-B1、Q5-IMG1、人工提供真实 1024x1024 RGBA PNG。
- **目标：** 只复制真实审核 PNG 到 `layers-production`，不得创建空图或占位图。
- **写入文件：**
  - `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-idle.png`
  - `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-correct.png`
  - `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-cheer.png`
  - `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-thinking.png`
- **验收：**
  - 四个 PNG 存在且大于 0 字节。
  - `scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs` 对对应 `<batch-id>-qa.json` 返回 `status: "pass"`。
  - 自动 validator、fit verifier 与人工 QA 都通过后，才能进入 Q5-D1。
- **验证：**
  ```powershell
  node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --qa docs/superpowers/audits/<batch-id>-qa.json --out docs/superpowers/audits/<batch-id>-fit.json
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  ```
- **失败回退：**
  - `canvas-size-mismatch`、`missing-alpha-channel`、`corner-alpha-visible`、`missing-required-anchor-coverage`、`forbidden-skin-pixels`、`bbox-outside-pose-fit` 任一出现时，整批 `rejected-regenerate`。
  - 不允许通过 resize、CSS 位移、裁切、只替换单个 pose 或重命名 pose 来绕过 fit verifier。

### Q5-D1：approve golden item

- **前置：** Q5-C1。
- **目标：** 将对应 item 从 blocked 转为 approved，并生成 contact sheet plan。
- **写入文件：**
  - `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
  - `docs/superpowers/audits/<batch-id>-qa.json`
- **验收：**
  - `sourceMode: "production-png"`。
  - `approvalStatus: "approved"`。
  - `approvedForMixAndMatch: true`。
  - `contentHash` 与实际 PNG hash 对齐。
  - 对 production 目录再次运行 fit verifier，结果必须为 `status: "pass"`。
- **验证：**
  ```powershell
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --slot top --asset-dir apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top
  node scripts/companion-wardrobe/generate-companion-contact-sheet.mjs --manifest apps/web/public/live2d/study-companion/wardrobe-manifest.json
  ```

### Q7-A1：browser acceptance

- **前置：** Q6-C1；有真实 PNG 时还需要 Q5-D1。
- **目标：** 在 `/practice` 做桌面和移动端验收。
- **写入文件：**
  - `docs/superpowers/audits/companion-dressup-browser-acceptance.md`
- **视口：** `1920x1080`、`1366x768`、`390x844`、`414x896`、`375x667`。
- **验收场景：** 默认状态、衣柜打开、长题干、图片题、解析展开、AI loading、答题卡 Drawer、移动端底部栏、减少动效、资源失败。

## 可直接派发 worker 看板

| worker id | 写入范围 | 输入 | 输出 | 验收命令 | 阻塞条件 |
| --- | --- | --- | --- | --- | --- |
| `W5-IMG2` | `scripts/companion-wardrobe/prompt-packs/README.md`、`docs/superpowers/audits/<batch-id>-qa.json` | prompt pack、slot/part 表、目标 item 说明 | 可执行 batch plan、QA JSON 草稿、失败重生结论 | `node scripts/companion-wardrobe/create-companion-imagegen-batch.mjs ...`；`git diff --check` | 缺母版 reference、fitMask、forbiddenMask 或 item 风格说明 |
| `W5-C1` | `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<partRole>/q-companion-*.png` | 人工审核通过的四姿态 PNG、`<batch-id>-qa.json` | production PNG 四件套 | `node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`；`git diff --check` | PNG 非真实透明生产图、audit 未通过、hash 不全 |
| `W5-D1` | `apps/web/public/live2d/study-companion/wardrobe-manifest.json`、`docs/superpowers/audits/<batch-id>-qa.json` | validator 通过结果、production PNG hash、人工审核结论 | manifest approved item、contact sheet plan | `node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`；`node scripts/companion-wardrobe/generate-companion-contact-sheet.mjs --manifest apps/web/public/live2d/study-companion/wardrobe-manifest.json`；`git diff --check` | 任一 pose 缺失、草稿图仍在路径中、QA 结论不是 `approved-for-production-copy` |
| `W6-A1` | `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`、同名测试 | `renderPlan.layers` 契约、通用 layer class | 独立 avatar 组件和失败 layer 状态 | `npx vitest run apps/web/src/components/live2d-companion/CompanionLayeredAvatar.test.tsx`；`git diff --check` | `renderPlan` 类型不稳定 |
| `W6-B1` | `apps/web/src/components/live2d-companion/CompanionWardrobePanel.tsx`、同名测试 | manifest 派生选项、selection、conflicts | 衣柜面板组件、禁用 draft/blocked/reviewing 的交互 | `npx vitest run apps/web/src/components/live2d-companion/CompanionWardrobePanel.test.tsx`；`npm run design:check -w apps/web`；`git diff --check` | Ant Design 依赖或 props 契约未确定 |
| `W6-C1` | `apps/web/src/components/Live2DStudyCompanion.tsx`、`apps/web/src/components/Live2DStudyCompanion.test.ts` | W6-A1、W6-B1、manifest loader、compatibility、preload | 宿主接入真实 manifest，production approved 为空时保留 legacy draft 预览 | `npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts`；`npm run design:check -w apps/web`；`git diff --check` | `Live2DStudyCompanion.tsx` 被其他 worker 占用 |
| `W6-D1` | `apps/web/src/styles.css`、`apps/web/src/styles.test.ts` | Gate B、现有通用 layer class | 删除单品级 CSS 修图，保留通用布局 | `npx vitest run apps/web/src/styles.test.ts apps/web/src/components/Live2DStudyCompanion.test.ts`；Gate B 命令；`git diff --check` | W6-C1 未完成，CSS 仍被旧宿主依赖 |
| `W6-E1` | `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`、相关测试 | 失败 layer 验收场景、preload 队列 | 单 layer 加载失败隐藏和可追踪状态 | `npx vitest run apps/web/src/components/live2d-companion/CompanionLayeredAvatar.test.tsx apps/web/src/components/Live2DStudyCompanion.test.ts`；`git diff --check` | W6-A1 未完成 |
| `W7-A1` | `docs/superpowers/audits/companion-dressup-browser-acceptance.md` | 可运行前端、`/practice`、五个视口 | 浏览器验收报告，含 P0/P1/P2/P3 | `npm run dev:web`；报告关键词检查；`git diff --check` | 前端无法启动且没有现成 dev server URL |
| `W7-B1` | `docs/superpowers/audits/companion-dressup-design-check.md` | W6-C1/W6-D1 结果 | design:check 输出归档和 owner 分配 | `npm run design:check -w apps/web`；`git diff --check` | W6 UI 还不可运行 |
| `W7-C1` | `docs/superpowers/audits/companion-dressup-resource-failure.md` | 本地资源阻断方法、W6-E1 | 资源失败复现和验收结论 | `npm run dev:web`；浏览器阻断单张 PNG；`git diff --check` | 浏览器工具不可用或 avatar 未接入失败状态 |
| `W8-PSD1` | `docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md` | 生图规格、Cubism 映射表、授权边界 | PSD 切片树、命名、bleed、遮挡和 source hash 要求 | 关键词检查；`git diff --check` | Web layered 未稳定时只能写规格，不能产出 PSD |
| `W8-MESH1` | `docs/superpowers/specs/2026-07-03-companion-cubism-artmesh-spec.md` | PSD 切片树、slot/part 映射 | ArtMesh 切分、顶点密度、变形范围、性能预算 | 关键词检查；`git diff --check` | 没有 PSD 切片树或原创授权 |
| `W8-PARAM1` | `docs/superpowers/specs/2026-07-03-companion-cubism-parameter-spec.md` | Cubism 映射表、motion 意图 | 参数命名、范围、默认值、互斥和 fallback opacity 规则 | 关键词检查；`git diff --check` | part/parameter 命名未冻结 |
| `W8-PHYS1` | `docs/superpowers/specs/2026-07-03-companion-cubism-physics-spec.md` | PSD 切片树、参数表 | hair/sleeve/skirt/accessory 物理组和安全上限 | 关键词检查；`git diff --check` | ArtMesh 和参数表缺失 |
| `W8-MOTION1` | `docs/superpowers/specs/2026-07-03-companion-cubism-motion-spec.md` | `idle/correct/cheer/thinking` 产品语义、参数表 | 动作、表情、时长、reduced motion 降级矩阵 | 关键词检查；`git diff --check` | 参数表未完成 |
| `W8-WEB1` | `docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md` | Web layered fallback 契约、资源安全要求 | runtime 成功条件、失败枚举、日志字段、降级顺序 | 关键词检查；`git diff --check` | W6/W7 未通过时不能改 runtime 代码 |
| `W8-QA1` | `docs/superpowers/audits/companion-cubism-qa-matrix.md` | PSD、ArtMesh、参数、物理、动作、fallback 规格 | Cubism QA 矩阵、阻断项和发布门禁 | 关键词检查；`git diff --check` | 前置规格任一缺失 |

## Task 6 细化派发卡片

### W6-C2：宿主 selection 与 fallback 状态机

- **写入范围：**
  - `apps/web/src/components/Live2DStudyCompanion.tsx`
  - `apps/web/src/components/Live2DStudyCompanion.test.ts`
- **输入：** `loadWardrobeManifest`、`createWardrobeRenderPlan`、`resolveWardrobeSelectionCompatibility`、`createWardrobePreloadQueue`、`CompanionLayeredAvatar`、`CompanionWardrobePanel`。
- **输出：** 宿主内部状态明确分为 `manifestLoading`、`manifestReady`、`manifestFailed`、`noApprovedProductionItems`；production approved 为空时仅显示 legacy draft 预览，不请求 `layers-production` 缺失路径。
- **可执行验收：**
  - 测试断言 manifest fetch 失败后答题、切题、陪伴点击仍可触发原有回调。
  - 测试断言 approved production item 数为 `0` 时，DOM 中没有 `layers-production` 图片请求路径。
  - 测试断言已有 selection 中的 blocked/draft item 会被兼容层剔除，并在面板中显示冲突提示。
- **验收命令：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts
  git diff --check
  ```
- **阻塞条件：** `Live2DStudyCompanion.tsx` 正被 W6-C1 或其他 integration worker 修改；先等待合并窗口。

### W6-D1：CSS 图层门禁落地

- **写入范围：**
  - `apps/web/src/styles.css`
  - `apps/web/src/styles.test.ts`
  - `apps/web/src/components/Live2DStudyCompanion.test.ts`
- **输入：** Gate B、通用 `.live2dStudyCompanionWardrobeLayer` 样式、W6-C1 后宿主 DOM。
- **输出：** 样式只保留通用 layer 容器和 responsive 布局；移除按 item/part/slot 修补的 selector。
- **可执行验收：**
  - `.live2dStudyCompanionWardrobeLayer` 包含 `position: absolute`、`inset: 0`、`object-fit: contain`。
  - `styles.css` 中不存在 `data-companion-layer-item`、`data-companion-layer-option`、`data-companion-layer-part` 的视觉修图声明。
  - `styles.css` 中不存在看板娘衣物相关 `::before` 或 `::after` 伪层。
  - 移动端衣柜布局仍通过 `npm run design:check -w apps/web`。
- **验收命令：**
  ```powershell
  npx vitest run apps/web/src/styles.test.ts apps/web/src/components/Live2DStudyCompanion.test.ts
  npm run design:check -w apps/web
  $forbiddenCompanionCssMatches = rg -n 'live2dStudyCompanion.*::(before|after)|data-companion-layer-(item|option|part).*?(transform|z-index|clip-path|mask|filter|object-position)' apps/web/src/styles.css
  if ($forbiddenCompanionCssMatches) {
    $forbiddenCompanionCssMatches
    throw 'Forbidden companion CSS repair remains'
  }
  git diff --check
  ```
- **阻塞条件：** W6-C1 未把宿主切到 renderPlan；旧 DOM 仍依赖单品 selector 时不能删 CSS。

### W6-E1：资源失败只隐藏单层

- **写入范围：**
  - `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`
  - `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.test.tsx`
  - `apps/web/src/components/Live2DStudyCompanion.test.ts`
- **输入：** `renderPlan.layers`、资源失败验收场景、日志安全要求。
- **输出：** 单张 PNG 加载失败时，该 layer 增加 `data-companion-layer-error="true"` 并隐藏；其他 layer 保持顺序和可见性。
- **可执行验收：**
  - 触发任一 image `error` 事件后，失败 layer 隐藏，base layer 和其他 wardrobe layer 不重排。
  - 错误日志只包含 layer key、pose、受控 path 前缀，不含 Cookie、token、完整 query、用户答题内容。
  - 宿主测试断言资源失败后提交答案、切题、关闭衣柜仍可用。
- **验收命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/CompanionLayeredAvatar.test.tsx
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  git diff --check
  ```
- **阻塞条件：** W6-A1 未提供独立 avatar；不得把失败处理写回宿主大组件。

## Task 7 细化派发卡片

### W7-A2：五视口浏览器验收表

- **写入范围：** `docs/superpowers/audits/companion-dressup-browser-acceptance.md`
- **输入：** 可运行 `/practice`、W6-C1/W6-D1/W6-E1 结果、真实 PNG 状态。
- **输出：** 每个视口都有 Pass/Fail、复现步骤、实际结果、期望结果和 P0/P1/P2/P3 标级。
- **可执行验收：**
  - 覆盖 `1920x1080`、`1366x768`、`390x844`、`414x896`、`375x667`。
  - 每个视口至少记录默认状态、衣柜打开、长题干、图片题、解析展开、AI loading、答题卡 Drawer、移动端底部栏、减少动效、资源失败。
  - 发现问题必须写明 owner worker：W6-C、W6-D、W6-E、W5-D 或 W8-WEB。
- **验收命令：**
  ```powershell
  npm run dev:web
  $requiredPatterns = @('1920x1080', '1366x768', '390x844', '414x896', '375x667', '/practice', '默认状态', '衣柜打开', '资源失败', 'P0', 'P1', 'P2', 'P3')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-browser-acceptance.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** 前端无法启动；记录启动失败关键错误，不改代码。

### W7-B1：design:check 结果归档

- **写入范围：** `docs/superpowers/audits/companion-dressup-design-check.md`
- **输入：** W6 UI 集成后的当前分支。
- **输出：** `npm run design:check -w apps/web` 的通过记录，或失败项到 worker owner 的分派表。
- **可执行验收：**
  - 通过时记录命令、时间、分支、关键输出。
  - 失败时每条必须包含规则名、文件、触发原因、建议 owner，不在本任务改代码。
- **验收命令：**
  ```powershell
  npm run design:check -w apps/web
  git diff --check
  ```
- **阻塞条件：** W6 仍未接入可运行 UI；等待宿主集成。

### W7-C1：资源失败浏览器复现

- **写入范围：** `docs/superpowers/audits/companion-dressup-resource-failure.md`
- **输入：** W6-E1、浏览器工具、可阻断或重命名单张 PNG 的复现方式。
- **输出：** 资源失败验收记录，确认单层失败不影响答题流程。
- **可执行验收：**
  - 阻断一张 wardrobe PNG 后，页面仍显示 base layer。
  - 失败 layer 有可定位状态，其他 layer 不发生错位、重排或 CSS 修补。
  - 验收记录包含阻断路径、视口、pose、实际结果、期望结果、截图路径或描述。
- **验收命令：**
  ```powershell
  npm run dev:web
  $requiredPatterns = @('阻断路径', 'base layer', 'data-companion-layer-error', '答题', '切题', '关闭衣柜')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-resource-failure.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** 没有可运行前端或 W6-E1 未暴露错误状态。

### W7-D1：production approved 回归抽检

- **写入范围：** `docs/superpowers/audits/companion-dressup-production-regression.md`
- **输入：** Q5-D1 后 manifest、validator 输出、contact sheet plan。
- **输出：** approved item 的四姿态和三组混搭回归结论。
- **可执行验收：**
  - 每个 approved item 都列出四个 production PNG hash。
  - 至少记录 `default`、`mix-001`、`mix-002`、`mix-003` 四组组合。
  - 任一 draft、blocked、reviewing item 出现在正式衣柜时标 P0。
- **验收命令：**
  ```powershell
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  node scripts/companion-wardrobe/generate-companion-contact-sheet.mjs --manifest apps/web/public/live2d/study-companion/wardrobe-manifest.json
  git diff --check
  ```
- **阻塞条件：** 当前没有 approved production item；记录 `blocked: no-approved-production-item`，不伪造回归通过。

## Task 8+ Cubism/Live2D 后续派发卡片

Task 8+ 仍是准备队列，不允许产出真实模型文件。每个 worker 的交付物必须能被后续制作方直接执行。

### W8-PSD1：PSD 切片与补画规格

- **写入范围：** `docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md`
- **输入：** `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`、`docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md`。
- **输出：** PSD layer tree、切片职责、bleed 像素、遮挡顺序、source hash、授权边界。
- **可执行验收：**
  - 文档列出 `body`、`head`、`face`、`hairBack`、`hair`、`hairFront`、`top sleeves`、`top`、`bottom/skirt`、`legwear`、`shoes`、`accessoryBack`、`accessoryFront`。
  - 每个可动组写明是否需要 `8-16px` 或 `24px` bleed。
  - 明确左右命名以角色自身左右为准。
  - 明确不新增 `.psd`，只写规格。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('PSD', 'bleed', '8-16px', '24px', 'hairBack', 'hairFront', 'top sleeves', 'accessoryBack', 'accessoryFront', 'source art hash', 'Do not start real Cubism model production before Web layered wardrobe is stable.')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** Web layered 验收未通过时只能补规格，不得创建 PSD。

### W8-MESH1：ArtMesh 切分规格

- **写入范围：** `docs/superpowers/specs/2026-07-03-companion-cubism-artmesh-spec.md`
- **输入：** W8-PSD1、Cubism 映射表。
- **输出：** 每个 PSD 切片的 ArtMesh 命名、网格密度、顶点边界、变形责任和性能预算。
- **可执行验收：**
  - 命名格式固定：`Mesh<PartName><Role>`，例如 `MeshHairFrontBangLeft`、`MeshSleeveRightFront`。
  - 文档按静态面、小幅摆动、大幅摆动三类给出顶点密度规则。
  - 明确 ArtMesh 不能承担修图职责；缺口、脏边、错位必须回到 PSD/PNG 资产修复。
  - 写明每帧可动 mesh 数预算和移动端降级策略。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('ArtMesh', 'MeshHairFrontBangLeft', 'MeshSleeveRightFront', 'vertex', 'static', 'swing', 'mobile', 'fallback', '不能承担修图')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-artmesh-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** PSD 切片树未定义；不得凭空写 mesh 名称。

### W8-PARAM1：参数命名与范围表

- **写入范围：** `docs/superpowers/specs/2026-07-03-companion-cubism-parameter-spec.md`
- **输入：** W8-MESH1、`docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md`。
- **输出：** 参数命名、范围、默认值、绑定对象、fallback opacity 参数和互斥规则。
- **可执行验收：**
  - 基础参数包含 `ParamAngleX`、`ParamAngleY`、`ParamAngleZ`、`ParamEyeLOpen`、`ParamEyeROpen`、`ParamMouthOpenY`、`ParamBodyAngleX`。
  - 每个 wardrobe slot 至少有 `Param<Slot>Opacity`。
  - 每个参数写明 `min/default/max`，不能只写名字。
  - 明确缺参数时对应 slot 视为不可用，回退 Web `production-png`。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('ParamAngleX', 'ParamAngleY', 'ParamAngleZ', 'ParamEyeLOpen', 'ParamEyeROpen', 'ParamMouthOpenY', 'ParamBodyAngleX', 'Opacity', 'min', 'default', 'max', 'production-png')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-parameter-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** ArtMesh 或 part 命名未冻结。

### W8-PHYS1：物理组规格

- **写入范围：** `docs/superpowers/specs/2026-07-03-companion-cubism-physics-spec.md`
- **输入：** W8-PARAM1、W8-MESH1。
- **输出：** `PhysicsHair`、`PhysicsSleeve`、`PhysicsSkirt`、`PhysicsAccessory` 的输入参数、输出 mesh、阻尼、摆幅上限和穿透禁区。
- **可执行验收：**
  - 每个 physics group 包含 input 参数、affected meshes、max angle/offset、damping、reset behavior。
  - 写明 reduced motion 下物理全部关闭或降到静态。
  - 写明物理不能穿过 face、body、hand、question UI，也不能修复 PNG seam。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('PhysicsHair', 'PhysicsSleeve', 'PhysicsSkirt', 'PhysicsAccessory', 'damping', 'max', 'reduced motion', 'face', 'body', 'hand', 'seam')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-physics-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** 参数范围表缺失。

### W8-MOTION1：动作和表情规格

- **写入范围：** `docs/superpowers/specs/2026-07-03-companion-cubism-motion-spec.md`
- **输入：** W8-PARAM1、W8-PHYS1、答题反馈语义。
- **输出：** `idle`、`correct`、`cheer`、`thinking` 的动作时长、参数曲线、表情组合、可访问降级。
- **可执行验收：**
  - 每个动作写明 duration、loop、trigger、affected parameters、physics enabled、reduced motion fallback。
  - 表情包含 `neutral`、`smile`、`encourage`、`thinking`、`surprised`、`blink`。
  - `cheer` 动作不得遮挡题卡 UI；`thinking` 不得影响答题输入。
  - 不新增 `.motion3.json`，只写规格。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('idle', 'correct', 'cheer', 'thinking', 'duration', 'loop', 'trigger', 'neutral', 'smile', 'encourage', 'surprised', 'blink', 'reduced motion', '.motion3.json')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-motion-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** 参数范围或物理组未完成。

### W8-WEB1：Web runtime fallback 细化

- **写入范围：** `docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md`
- **输入：** W6/W7 验收结果、Web layered fallback 契约、资源路径安全要求。
- **输出：** runtime 状态机、错误枚举、日志字段、降级顺序、用户设置持久化边界。
- **可执行验收：**
  - 状态机包含 `disabled`、`loading`、`ready`、`failed`、`fallbackWebLayered`。
  - 错误枚举包含 `runtime_load_failure`、`manifest_version_unsupported`、`resource_missing`、`resource_path_rejected`、`first_frame_timeout`、`reduced_motion_fallback`。
  - 日志只允许 model key、manifest version、错误类别。
  - fallback 顺序固定：Cubism 失败 -> Web layered `production-png` -> 本地静态 pose PNG -> 默认 idle PNG。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('disabled', 'loading', 'ready', 'failed', 'fallbackWebLayered', 'runtime_load_failure', 'manifest_version_unsupported', 'resource_missing', 'resource_path_rejected', 'first_frame_timeout', 'reduced_motion_fallback', 'model key', 'manifest version', 'production-png', 'idle PNG')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** W7 仍有 P0/P1；只更新契约，不新增 runtime 代码或依赖。

### W8-QA1：Cubism QA 矩阵

- **写入范围：** `docs/superpowers/audits/companion-cubism-qa-matrix.md`
- **输入：** W8-PSD1、W8-MESH1、W8-PARAM1、W8-PHYS1、W8-MOTION1、W8-WEB1。
- **输出：** QA 矩阵覆盖 source art、ArtMesh、参数、物理、动作、fallback、浏览器和授权。
- **可执行验收：**
  - 每行包含 area、case id、input、steps、expected、severity、owner、evidence。
  - 至少覆盖 PSD 命名、bleed、ArtMesh 变形、参数范围、物理穿透、四动作、reduced motion、runtime load failure、Web fallback、授权边界。
  - 任何 P0/P1 未关闭时不得进入真实模型导出。
- **验收命令：**
  ```powershell
  $requiredPatterns = @('case id', 'input', 'steps', 'expected', 'severity', 'owner', 'evidence', 'PSD', 'ArtMesh', 'Param', 'Physics', 'reduced motion', 'runtime load failure', 'Web fallback', '授权')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-cubism-qa-matrix.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **阻塞条件：** 任一 W8 规格缺失；不能用空矩阵占位。

## 并发规则

- Q5-B1 和 Q5-IMG1 可以并行。
- Q6-A1 和 Q6-B1 可以并行。
- Q6-C1 必须独占 `Live2DStudyCompanion.tsx`。
- Q5-C1 没有真实 PNG 时只能保持 blocked，不能生成假素材。
- Q5-D1 必须在真实 PNG、validator、人工 QA 都通过后执行。
- Q7-A1 是只读验收；发现代码问题后按文件 owner 回到对应队列。
- W6-C2、W6-D1、W6-E1 不并行写同一个宿主或样式文件；按 C2 -> D1 -> E1 顺序推进，E1 只在独立 avatar 文件内可与 D1 并行。
- W7-A2、W7-B1、W7-C1、W7-D1 都是验收类任务，默认只写 audit 文档；发现问题后回填 owner，不在验收 worker 内直接修代码。
- W8-PSD1、W8-MESH1、W8-PARAM1、W8-PHYS1、W8-MOTION1、W8-WEB1、W8-QA1 只写规格或审计文档；任何新增 `.psd`、`.moc3`、`.model3.json`、runtime 依赖都视为门禁失败。
