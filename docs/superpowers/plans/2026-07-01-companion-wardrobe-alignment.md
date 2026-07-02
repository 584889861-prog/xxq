# Companion Wardrobe Alignment Implementation Plan

> **For agentic workers:** 按任务顺序执行。涉及资源绘制前必须先完成 manifest、锚点和验证脚本；并发生成衣物只能在统一模板、统一锚点、统一导出规范确定之后进行。

**Goal:** 把看板娘换装从旧的整图差分方案改为同模板 PNG 分层方案，让服装和配饰可以自由搭配且稳定对齐。

**Architecture:** 以 `wardrobe-manifest.json` 作为资源入口。manifest 声明画布、姿态、锚点、slot、part、drawOrder、来源和验收状态；验证脚本在构建或人工发布前阻止不合格资源进入可选列表；React 组件只渲染 approved 资源。

**Tech Stack:** Node.js 20、React 19、Umi 4、Vitest、Playwright、PNG manifest、现有 `apps/web/public/live2d/study-companion` 静态资源。

---

### Task 1: Establish The Asset Contract

**Files:**
- Read: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Read: `apps/web/src/components/Live2DStudyCompanion.test.ts`
- Read: `scripts/generate-companion-wardrobe-layers.py`
- Create: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- Create: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
- Create: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`

- [x] **Step 1: Add a failing manifest validator test**

Write a Node test that loads the real manifest and expects:

```js
result.errors.length === 0
result.summary.canvas.width === 1024
result.summary.canvas.height === 1024
```

- [x] **Step 2: Implement the validator**

Validator requirements:

- verify manifest schema version
- verify required poses
- verify template anchors
- verify item ids are unique
- verify declared PNG files exist
- verify PNG dimensions are 1024x1024
- reject approved items with `sourceMode` other than `canonical-template`
- reject approved parts without `drawOrder`, `anchorSetId`, or `maskId`

- [x] **Step 3: Add migration manifest**

Record current diff-generated resources as `legacy-diff` and `approvedForMixAndMatch: false`. This lets the project keep old assets visible for analysis while preventing them from being treated as final mix-and-match resources.

### Task 2: Build Canonical Template Metadata

**Files:**
- Update: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- Create: `apps/web/public/live2d/study-companion/masks/*.png`
- Create: `tmp/companion-wardrobe-contact-sheets/*.png`

- [x] **Step 1: Define pose anchors**

Measure anchors for `idle`, `correct`, `cheer`, and `thinking` from the original persona template.

- [x] **Step 2: Define draw-order bands**

Reserve numeric bands for back accessories, legwear, shoes, bottom, top back, top body, top front, neckwear, jewelry, headwear, hair accessories, and front accessories.

- [x] **Step 3: Add masks**

Add transparent masks for areas that need arm/body occlusion checks. Approved resources must reference a mask id.

### Task 3: Produce First Approved Outfit

**Files:**
- Create: `apps/web/public/live2d/study-companion/layers-canonical/**/*.png`
- Update: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`

- [x] **Step 1: Generate or draw layers against the canonical template**

Create the default outfit as independent parts: upper body, lower body, shoes or socks, and at least one accessory.

- [x] **Step 2: Validate dimensions and source mode**

Run the validator and ensure every approved part has all four pose images.

- [x] **Step 3: Generate contact sheet**

Compare the base template plus approved layers at mobile and desktop scale.

### Task 4: Switch The Frontend To Manifest Rendering

**Files:**
- Update: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Update: `apps/web/src/components/Live2DStudyCompanion.test.ts`
- Update: `apps/web/src/styles.css`

- [ ] **Step 1: Load wardrobe options from manifest-derived constants**

Only options with `approvedForMixAndMatch: true` can appear in controls.

- [ ] **Step 2: Render multi-part items**

Support one selected item producing multiple image layers with independent draw order.

- [ ] **Step 3: Preserve click-through behavior**

Keep all character image layers non-interactive and verify controls remain clickable.

### Task 5: Expand Assets And Verify Production

**Files:**
- Update: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- Update: `apps/web/public/live2d/study-companion/layers-canonical/**/*.png`

- [ ] **Step 1: Add more approved mix-and-match items**

Add tops, bottoms, shoes, legwear, headwear, necklaces, jewelry, and accessories only after they pass manifest validation.

- [ ] **Step 2: Run local validation**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
npm run design:check -w apps/web
npm run build
```

- [ ] **Step 3: Deploy and verify**

After merge/deploy, run production verification and browser checks for `/practice` on mobile and desktop viewports.
