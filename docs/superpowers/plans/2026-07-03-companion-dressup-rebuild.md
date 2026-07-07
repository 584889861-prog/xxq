# Companion Dressup Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将看板娘换装从当前错位的 PNG 叠图，重构为高质量 Web 分层纸娃娃系统，并为后续真正 Cubism/Live2D 制作建立稳定素材与运行时契约。

**Architecture:** 先把刷题页安全性和衣柜入口修正到不遮挡，再升级 `wardrobe-manifest.json` 为唯一事实源。前端拆出 manifest、render plan、兼容规则、预加载和纯渲染组件；资产侧建立 manifest v2、mask、seam、contact sheet、人工审核和 Cubism-ready 分层规范。

**Tech Stack:** Node.js 20、Umi 4、React 19、Ant Design 5、Ant Design Mobile、Vitest、Node test runner、Python Pillow、静态 PNG manifest、后续 Cubism/Live2D runtime。

**Execution Constraints:** 本项目当前规则要求未经明确授权不执行 `git commit`、不运行 Maven。每个任务完成后用 `git status --short`、`git diff --check` 和对应最小验证命令记录状态；进入实际交付分支、提交、推送和 MR 时再按用户当轮授权执行。

---

## File Structure

新增或重构后的目标文件边界：

```text
apps/web/src/components/live2d-companion/
  Live2DStudyCompanion.tsx
  CompanionLayeredAvatar.tsx
  CompanionWardrobePanel.tsx
  companionMotion.ts
  companionStorage.ts
  wardrobe/
    types.ts
    manifest.ts
    renderPlan.ts
    compatibility.ts
    preload.ts
    __tests__/
      manifest.test.ts
      renderPlan.test.ts
      compatibility.test.ts
      preload.test.ts

apps/web/public/live2d/study-companion/
  wardrobe-manifest.json
  wardrobe-manifest.v1.backup.json
  masks/
  layers-production/
  review/

scripts/companion-wardrobe/
  validate-companion-wardrobe-assets.mjs
  validate-companion-wardrobe-assets.test.mjs
  audit-companion-wardrobe-assets.mjs
  audit-companion-wardrobe-assets.test.mjs
  generate-companion-contact-sheet.mjs
  generate-companion-contact-sheet.test.mjs

docs/superpowers/audits/
  companion-dressup-v2-audit.json

docs/superpowers/specs/
  2026-07-03-companion-dressup-rebuild-design.md

docs/superpowers/plans/
  2026-07-03-companion-dressup-rebuild.md
```

Existing files that remain relevant:

- `apps/web/src/components/Live2DStudyCompanion.tsx`
- `apps/web/src/components/Live2DStudyCompanion.test.ts`
- `apps/web/src/styles.css`
- `apps/web/src/styles.test.ts`
- `apps/web/src/pages/PracticePanel.tsx`
- `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
- `apps/web/public/live2d/study-companion/wardrobe-manifest.json`

---

## Subagent Strategy

Use subagents only for isolated work with disjoint ownership.

Parallel exploration or implementation ownership:

- Asset Audit Agent: owns `scripts/companion-wardrobe/audit-*` and `docs/superpowers/audits/*`.
- Manifest Agent: owns `wardrobe/types.ts`, `wardrobe/manifest.ts`, manifest tests, and validator schema logic.
- Render Agent: owns `wardrobe/renderPlan.ts`, `CompanionLayeredAvatar.tsx`, render tests.
- UX Agent: owns `CompanionWardrobePanel.tsx`, mobile drawer/fullscreen behavior, related CSS.
- QA Agent: owns contact sheet generator and browser acceptance checklist.
- Cubism Prep Agent: owns documentation and mapping fields only until real Cubism source assets exist.

Do not run multiple workers against `Live2DStudyCompanion.tsx` or `apps/web/src/styles.css` in parallel. Those are integration files and must be changed by the coordinator or one assigned worker at a time.

---

### Task 1: M0 Mobile Safety Gate

**Files:**
- Read: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Read: `apps/web/src/pages/PracticePanel.tsx`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Modify: `apps/web/src/styles.css`
- Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
- Test: `apps/web/src/styles.test.ts`

- [ ] **Step 1: Write failing source contract test for mobile-safe wardrobe**

Add a test to `apps/web/src/components/Live2DStudyCompanion.test.ts`:

```ts
it('opens the wardrobe in a mobile-safe editor surface instead of floating over the question card', () => {
  const source = readFileSync(companionPath, 'utf8');

  expect(source).toContain('live2dStudyCompanionWardrobeEditor');
  expect(source).toContain('data-companion-wardrobe-open={expandedPanelId === \\'wardrobe\\'}');
  expect(source).not.toContain('expandedPanelId === \\'wardrobe\\' && (\\n        <div className="live2dStudyCompanionPanel live2dStudyCompanionWardrobePanel"');
});
```

- [ ] **Step 2: Run the failing test**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
```

Expected: FAIL because the wardrobe panel is still rendered as a floating companion panel.

- [ ] **Step 3: Move wardrobe content into an editor surface**

In `Live2DStudyCompanion.tsx`, keep task and bond panels in the compact dock, but render wardrobe through a separate wrapper:

```tsx
<aside
  className="live2dStudyCompanionHost"
  aria-label="学习看板娘"
  data-companion-wardrobe-open={expandedPanelId === 'wardrobe'}
>
  <div className="live2dStudyCompanionCharacterRow">
    {/* keep the current companion stage and panel dock here */}
  </div>
  {expandedPanelId === 'wardrobe' && (
    <div className="live2dStudyCompanionWardrobeEditor" aria-label="看板娘衣柜编辑器">
      <div className="live2dStudyCompanionPanel live2dStudyCompanionWardrobePanel" aria-label="看板娘衣柜面板">
        <CompanionWardrobePanel />
      </div>
    </div>
  )}
</aside>
```

- [ ] **Step 4: Add mobile-safe CSS**

In `apps/web/src/styles.css`, add a responsive editor surface using existing class naming:

```css
.live2dStudyCompanionWardrobeEditor {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 30;
  width: min(420px, calc(100vw - 32px));
  pointer-events: auto;
}

@media (max-width: 767px) {
  .live2dStudyCompanionWardrobeEditor {
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    max-height: min(72vh, 640px);
    overflow: auto;
    border-radius: 16px 16px 0 0;
    background: rgba(255, 255, 255, 0.98);
    box-shadow: 0 -18px 42px rgba(15, 23, 42, 0.22);
  }
}
```

- [ ] **Step 5: Verify**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
npm run test -w apps/web -- styles.test.ts
npm run design:check -w apps/web
git diff --check
```

Expected: PASS. If `design:check` flags raw controls or media query policy, move responsive constants through the existing responsive pattern instead of suppressing the check.

---

### Task 2: Manifest v2 Types And Parser

**Files:**
- Create: `apps/web/src/components/live2d-companion/wardrobe/types.ts`
- Create: `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`
- Create: `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts`
- Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`

- [ ] **Step 1: Write failing parser tests**

Create `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  filterApprovedWardrobeItems,
  normalizeWardrobeManifest,
  resolveWardrobeImagePath,
} from '../manifest';

describe('wardrobe manifest parser', () => {
  it('rejects remote and traversal image paths', () => {
    expect(() => resolveWardrobeImagePath('http://example.com/a.png', 'idle')).toThrow(/invalid wardrobe asset path/u);
    expect(() => resolveWardrobeImagePath('/live2d/study-companion/../secret.png', 'idle')).toThrow(/invalid wardrobe asset path/u);
  });

  it('keeps only approved production items in selectable options', () => {
    const manifest = normalizeWardrobeManifest({
      schemaVersion: 2,
      templateId: 'study-companion-v2',
      canvas: { width: 1024, height: 1024 },
      poses: ['idle', 'correct', 'cheer', 'thinking'],
      slots: [{ id: 'top', label: '上衣', userFacingGroup: '上衣', drawOrderBand: [500, 599] }],
      drawOrderBands: { top: [500, 599] },
      anchorSets: {},
      masks: [],
      seams: [],
      items: [
        {
          id: 'draft-top',
          slot: 'top',
          label: '草稿上衣',
          sourceMode: 'draft',
          approvalStatus: 'draft',
          approvedForMixAndMatch: false,
          parts: [],
        },
        {
          id: 'golden-top',
          slot: 'top',
          label: '正式上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [],
        },
      ],
      presets: [],
      compatibilityRules: [],
      unlockRules: [],
      cubismMappings: [],
    });

    expect(filterApprovedWardrobeItems(manifest).map((item) => item.id)).toEqual(['golden-top']);
  });
});
```

- [ ] **Step 2: Run failing parser tests**

Run:

```powershell
npm run test -w apps/web -- manifest.test.ts
```

Expected: FAIL because the new parser modules do not exist.

- [ ] **Step 3: Add manifest types**

Create `types.ts` with explicit types:

```ts
export type CompanionPose = 'idle' | 'correct' | 'cheer' | 'thinking';
export type WardrobeSourceMode = 'draft' | 'production-png' | 'cubism-source';
export type WardrobeApprovalStatus = 'draft' | 'reviewing' | 'approved' | 'rejected';

export type WardrobeSlotDefinition = {
  id: string;
  label: string;
  userFacingGroup: string;
  drawOrderBand: readonly [number, number];
};

export type WardrobePartDefinition = {
  id: string;
  role: string;
  drawOrder: number;
  anchorSetId?: string;
  fitMaskId?: string;
  forbiddenMaskIds?: readonly string[];
  seamIds?: readonly string[];
  bbox?: readonly [number, number, number, number];
  opaqueBBox?: readonly [number, number, number, number];
  alphaCoverage?: number;
  imagePattern?: string;
  contentHash?: string;
  cubismPartName?: string;
};

export type WardrobeItemDefinition = {
  id: string;
  slot: string;
  label: string;
  sourceMode: WardrobeSourceMode;
  approvalStatus: WardrobeApprovalStatus;
  approvedForMixAndMatch: boolean;
  requires?: readonly string[];
  conflicts?: readonly string[];
  replacesSlots?: readonly string[];
  parts: readonly WardrobePartDefinition[];
};

export type WardrobeManifest = {
  schemaVersion: 2;
  templateId: string;
  templateVersion?: string;
  baseArtVersion?: string;
  styleGuideVersion?: string;
  canvas: { width: number; height: number };
  poses: readonly CompanionPose[];
  slots: readonly WardrobeSlotDefinition[];
  drawOrderBands: Record<string, readonly [number, number]>;
  anchorSets: Record<string, unknown>;
  masks: readonly unknown[];
  seams: readonly unknown[];
  items: readonly WardrobeItemDefinition[];
  presets: readonly unknown[];
  compatibilityRules: readonly unknown[];
  unlockRules: readonly unknown[];
  cubismMappings: readonly unknown[];
};
```

- [ ] **Step 4: Add parser implementation**

Create `manifest.ts`:

```ts
import type { CompanionPose, WardrobeItemDefinition, WardrobeManifest } from './types';

const WARDROBE_ASSET_PATH_PREFIX = '/live2d/study-companion/';
const REQUIRED_POSES: readonly CompanionPose[] = ['idle', 'correct', 'cheer', 'thinking'];

export function normalizeWardrobeManifest(value: unknown): WardrobeManifest {
  if (!value || typeof value !== 'object') {
    throw new Error('wardrobe manifest must be an object');
  }
  const manifest = value as WardrobeManifest;
  if (manifest.schemaVersion !== 2) {
    throw new Error('wardrobe manifest schemaVersion must be 2');
  }
  for (const pose of REQUIRED_POSES) {
    if (!manifest.poses.includes(pose)) {
      throw new Error(`wardrobe manifest missing pose: ${pose}`);
    }
  }
  if (manifest.canvas.width !== 1024 || manifest.canvas.height !== 1024) {
    throw new Error('wardrobe manifest canvas must be 1024x1024');
  }
  return manifest;
}

export function filterApprovedWardrobeItems(manifest: WardrobeManifest): WardrobeItemDefinition[] {
  return manifest.items.filter((item) =>
    item.sourceMode === 'production-png'
    && item.approvalStatus === 'approved'
    && item.approvedForMixAndMatch,
  );
}

export function resolveWardrobeImagePath(imagePattern: string, pose: CompanionPose): string {
  const imagePath = imagePattern.replace('{pose}', pose);
  if (
    !imagePath.startsWith(WARDROBE_ASSET_PATH_PREFIX)
    || imagePath.includes('..')
    || imagePath.startsWith('//')
    || /^https?:\/\//iu.test(imagePath)
  ) {
    throw new Error(`invalid wardrobe asset path: ${imagePath}`);
  }
  return imagePath;
}
```

- [ ] **Step 5: Verify**

Run:

```powershell
npm run test -w apps/web -- manifest.test.ts
git diff --check
```

Expected: PASS.

---

### Task 3: Manifest v2 Asset Validator

**Files:**
- Modify: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
- Modify: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
- Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`

- [ ] **Step 1: Add failing validator tests for schema v2**

Update `validate-companion-wardrobe-assets.test.mjs` with a fixture test:

```js
test('rejects approved production items that reference unknown slots, masks, or unsafe paths', async () => {
  const manifest = {
    schemaVersion: 2,
    templateId: 'study-companion-v2',
    canvas: { width: 1024, height: 1024 },
    poses: ['idle', 'correct', 'cheer', 'thinking'],
    slots: [{ id: 'top', label: '上衣', userFacingGroup: '上衣', drawOrderBand: [500, 599] }],
    drawOrderBands: { top: [500, 599] },
    anchorSets: { 'top-template': {} },
    masks: [{ id: 'top-fit', type: 'fit', targetSlots: ['top'] }],
    seams: [],
    items: [{
      id: 'unsafe-top',
      slot: 'missing-slot',
      label: '非法上衣',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [{
        id: 'front',
        role: 'topFront',
        drawOrder: 800,
        anchorSetId: 'missing-anchor',
        fitMaskId: 'missing-mask',
        imagePattern: 'https://example.com/q-companion-{pose}.png',
      }],
    }],
    presets: [],
    compatibilityRules: [],
    unlockRules: [],
    cubismMappings: [],
  };

  const result = await validateCompanionWardrobeManifest(manifest);

  assert.match(result.errors.join('\n'), /unknown slot/u);
  assert.match(result.errors.join('\n'), /unknown anchorSetId/u);
  assert.match(result.errors.join('\n'), /unknown maskId/u);
  assert.match(result.errors.join('\n'), /must start with \/live2d\/study-companion\//u);
  assert.match(result.errors.join('\n'), /drawOrder/u);
});
```

- [ ] **Step 2: Run failing validator tests**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
```

Expected: FAIL because v2 reference validation is not implemented.

- [ ] **Step 3: Implement v2 reference validation**

In `validate-companion-wardrobe-assets.mjs`, add v2 branches:

```js
function collectManifestV2References(manifest) {
  return {
    slotIds: new Set((manifest.slots ?? []).map((slot) => slot.id)),
    anchorSetIds: new Set(Object.keys(manifest.anchorSets ?? {})),
    maskIds: new Set((manifest.masks ?? []).map((mask) => mask.id)),
    drawOrderBands: manifest.drawOrderBands ?? {},
  };
}

function validateV2ItemReferences(item, part, references, errors) {
  if (!references.slotIds.has(item.slot)) {
    errors.push(`${formatItemName(item)} references unknown slot "${item.slot}"`);
  }
  if (part.anchorSetId && !references.anchorSetIds.has(part.anchorSetId)) {
    errors.push(`${formatItemName(item)} part "${part.id}" references unknown anchorSetId "${part.anchorSetId}"`);
  }
  if (part.fitMaskId && !references.maskIds.has(part.fitMaskId)) {
    errors.push(`${formatItemName(item)} part "${part.id}" references unknown maskId "${part.fitMaskId}"`);
  }
  const drawOrderBand = references.drawOrderBands[item.slot];
  if (Array.isArray(drawOrderBand) && Number.isFinite(part.drawOrder)) {
    const [minimumDrawOrder, maximumDrawOrder] = drawOrderBand;
    if (part.drawOrder < minimumDrawOrder || part.drawOrder > maximumDrawOrder) {
      errors.push(`${formatItemName(item)} part "${part.id}" drawOrder must be within ${minimumDrawOrder}-${maximumDrawOrder}`);
    }
  }
}
```

Call these helpers before resolving part image paths.

- [ ] **Step 4: Preserve v1 validation**

Keep the current manifest v1 validation path working until `wardrobe-manifest.json` is migrated. Do not break the existing test:

```js
assert.deepEqual(validationResult.errors, []);
```

- [ ] **Step 5: Verify**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
git diff --check
```

Expected: PASS.

---

### Task 4: Asset Audit Tool For Current PNGs

**Files:**
- Create: `scripts/companion-wardrobe/audit-companion-wardrobe-assets.mjs`
- Create: `scripts/companion-wardrobe/audit-companion-wardrobe-assets.test.mjs`
- Create: `docs/superpowers/audits/companion-dressup-v2-audit.json`
- Read: `apps/web/public/live2d/study-companion/layers-imagegen`
- Read: `apps/web/public/live2d/study-companion/outfits`

- [ ] **Step 1: Write failing audit test**

Create `audit-companion-wardrobe-assets.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { createCompanionWardrobeAssetAudit } from './audit-companion-wardrobe-assets.mjs';

test('audits existing companion wardrobe png assets without approving them for production', async () => {
  const audit = await createCompanionWardrobeAssetAudit();

  assert.equal(audit.version, 1);
  assert.equal(audit.scope.assetRoots.includes('apps/web/public/live2d/study-companion/layers-imagegen'), true);
  assert.ok(audit.summary.pngCount > 0);
  assert.ok(audit.summary.totalBytes > 0);
  assert.equal(audit.productionApproval, 'none');
});
```

- [ ] **Step 2: Run failing audit test**

Run:

```powershell
node --test scripts/companion-wardrobe/audit-companion-wardrobe-assets.test.mjs
```

Expected: FAIL because audit module does not exist.

- [ ] **Step 3: Implement non-approving audit**

Create `audit-companion-wardrobe-assets.mjs`:

```js
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..', '..');
const AUDIT_OUTPUT_PATH = path.join(PROJECT_ROOT, 'docs', 'superpowers', 'audits', 'companion-dressup-v2-audit.json');
const ASSET_ROOTS = [
  path.join('apps', 'web', 'public', 'live2d', 'study-companion', 'layers-imagegen'),
  path.join('apps', 'web', 'public', 'live2d', 'study-companion', 'outfits'),
];

export async function createCompanionWardrobeAssetAudit() {
  const assets = [];
  for (const assetRoot of ASSET_ROOTS) {
    const absoluteAssetRoot = path.join(PROJECT_ROOT, assetRoot);
    for (const assetPath of await listPngFiles(absoluteAssetRoot)) {
      const assetStat = await stat(assetPath);
      assets.push({
        path: path.relative(PROJECT_ROOT, assetPath).replaceAll(path.sep, '/'),
        byteSize: assetStat.size,
      });
    }
  }

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    productionApproval: 'none',
    scope: {
      assetRoots: ASSET_ROOTS.map((assetRoot) => assetRoot.replaceAll(path.sep, '/')),
    },
    summary: {
      pngCount: assets.length,
      totalBytes: assets.reduce((totalBytes, asset) => totalBytes + asset.byteSize, 0),
    },
    assets,
  };
}

export async function writeCompanionWardrobeAssetAudit() {
  const audit = await createCompanionWardrobeAssetAudit();
  await writeFile(AUDIT_OUTPUT_PATH, `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
  return audit;
}

async function listPngFiles(directoryPath) {
  const entries = await readdir(directoryPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listPngFiles(entryPath));
    } else if (entry.name.endsWith('.png')) {
      files.push(entryPath);
    }
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeCompanionWardrobeAssetAudit()
    .then((audit) => {
      console.log(`Audited ${audit.summary.pngCount} companion wardrobe PNG assets.`);
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.stack : String(error));
      process.exitCode = 1;
    });
}
```

- [ ] **Step 4: Generate audit output**

Run:

```powershell
node scripts/companion-wardrobe/audit-companion-wardrobe-assets.mjs
```

Expected: writes `docs/superpowers/audits/companion-dressup-v2-audit.json` with `productionApproval: "none"`.

- [ ] **Step 5: Verify**

Run:

```powershell
node --test scripts/companion-wardrobe/audit-companion-wardrobe-assets.test.mjs
git diff --check
```

Expected: PASS.

---

### Task 5: Render Plan Core

**Files:**
- Create: `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- Create: `apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts`
- Read: `apps/web/src/components/live2d-companion/wardrobe/types.ts`

- [ ] **Step 1: Write failing render plan tests**

Create `renderPlan.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { WardrobeManifest } from '../types';
import { createWardrobeRenderPlan } from '../renderPlan';

const manifest: WardrobeManifest = {
  schemaVersion: 2,
  templateId: 'study-companion-v2',
  canvas: { width: 1024, height: 1024 },
  poses: ['idle', 'correct', 'cheer', 'thinking'],
  slots: [],
  drawOrderBands: {},
  anchorSets: {},
  masks: [],
  seams: [],
  items: [
    {
      id: 'top-a',
      slot: 'top',
      label: '上衣 A',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [
        { id: 'back', role: 'topBack', drawOrder: 450, imagePattern: '/live2d/study-companion/layers-production/top/top-a/back/q-companion-{pose}.png' },
        { id: 'front', role: 'topFront', drawOrder: 650, imagePattern: '/live2d/study-companion/layers-production/top/top-a/front/q-companion-{pose}.png' },
      ],
    },
    {
      id: 'shoes-a',
      slot: 'shoes',
      label: '鞋 A',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [
        { id: 'main', role: 'shoes', drawOrder: 700, imagePattern: '/live2d/study-companion/layers-production/shoes/shoes-a/main/q-companion-{pose}.png' },
      ],
    },
  ],
  presets: [],
  compatibilityRules: [],
  unlockRules: [],
  cubismMappings: [],
};

describe('createWardrobeRenderPlan', () => {
  it('sorts selected item parts by drawOrder and expands pose image patterns', () => {
    const plan = createWardrobeRenderPlan({
      manifest,
      pose: 'cheer',
      selection: { top: 'top-a', shoes: 'shoes-a' },
      baseImagePath: '/live2d/study-companion/base/q-companion-base-cheer.png',
    });

    expect(plan.layers.map((layer) => layer.key)).toEqual([
      'base:cheer',
      'top-a:back:cheer',
      'top-a:front:cheer',
      'shoes-a:main:cheer',
    ]);
    expect(plan.layers.map((layer) => layer.drawOrder)).toEqual([0, 450, 650, 700]);
    expect(plan.layers[1]?.imagePath).toBe('/live2d/study-companion/layers-production/top/top-a/back/q-companion-cheer.png');
  });
});
```

- [ ] **Step 2: Run failing render plan tests**

Run:

```powershell
npm run test -w apps/web -- renderPlan.test.ts
```

Expected: FAIL because `renderPlan.ts` does not exist.

- [ ] **Step 3: Implement render plan**

Create `renderPlan.ts`:

```ts
import { resolveWardrobeImagePath } from './manifest';
import type { CompanionPose, WardrobeManifest, WardrobePartDefinition } from './types';

export type WardrobeSelection = Record<string, string>;

export type WardrobeRenderLayer = {
  key: string;
  itemId: string;
  partId: string;
  slot: string;
  role: string;
  drawOrder: number;
  imagePath: string;
};

export type WardrobeRenderPlan = {
  layers: readonly WardrobeRenderLayer[];
};

export function createWardrobeRenderPlan({
  manifest,
  pose,
  selection,
  baseImagePath,
}: {
  manifest: WardrobeManifest;
  pose: CompanionPose;
  selection: WardrobeSelection;
  baseImagePath: string;
}): WardrobeRenderPlan {
  const selectedLayers = Object.entries(selection).flatMap(([slot, itemId]) => {
    const selectedItem = manifest.items.find((item) => item.slot === slot && item.id === itemId);
    if (!selectedItem || !selectedItem.approvedForMixAndMatch) {
      return [];
    }
    return selectedItem.parts.flatMap((part) => createPartLayer(selectedItem.id, selectedItem.slot, part, pose));
  });

  return {
    layers: [
      {
        key: `base:${pose}`,
        itemId: 'base',
        partId: 'base',
        slot: 'base',
        role: 'base',
        drawOrder: 0,
        imagePath: baseImagePath,
      },
      ...selectedLayers.sort((leftLayer, rightLayer) => leftLayer.drawOrder - rightLayer.drawOrder),
    ],
  };
}

function createPartLayer(
  itemId: string,
  slot: string,
  part: WardrobePartDefinition,
  pose: CompanionPose,
): WardrobeRenderLayer[] {
  if (!part.imagePattern) {
    return [];
  }
  return [{
    key: `${itemId}:${part.id}:${pose}`,
    itemId,
    partId: part.id,
    slot,
    role: part.role,
    drawOrder: part.drawOrder,
    imagePath: resolveWardrobeImagePath(part.imagePattern, pose),
  }];
}
```

- [ ] **Step 4: Verify**

Run:

```powershell
npm run test -w apps/web -- renderPlan.test.ts
git diff --check
```

Expected: PASS.

---

### Task 6: Compatibility Rules Core

**Files:**
- Create: `apps/web/src/components/live2d-companion/wardrobe/compatibility.ts`
- Create: `apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts`
- Read: `apps/web/src/components/live2d-companion/wardrobe/types.ts`

- [ ] **Step 1: Write failing compatibility tests**

Create `compatibility.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { applyWardrobeSelectionChange } from '../compatibility';

describe('applyWardrobeSelectionChange', () => {
  it('replaces occupied slots when a selected item declares replacesSlots', () => {
    const nextSelection = applyWardrobeSelectionChange({
      currentSelection: { top: 'pink-sailor', bottom: 'pink-skirt', shoes: 'loafers' },
      changedSlot: 'top',
      changedItemId: 'navy-dress',
      itemRules: {
        'navy-dress': { replacesSlots: ['bottom'] },
      },
    });

    expect(nextSelection).toEqual({
      top: 'navy-dress',
      bottom: 'none',
      shoes: 'loafers',
    });
  });
});
```

- [ ] **Step 2: Run failing compatibility tests**

Run:

```powershell
npm run test -w apps/web -- compatibility.test.ts
```

Expected: FAIL because compatibility module does not exist.

- [ ] **Step 3: Implement selection compatibility**

Create `compatibility.ts`:

```ts
export type WardrobeItemCompatibilityRule = {
  replacesSlots?: readonly string[];
  conflicts?: readonly string[];
  requires?: readonly string[];
};

export function applyWardrobeSelectionChange({
  currentSelection,
  changedSlot,
  changedItemId,
  itemRules,
}: {
  currentSelection: Record<string, string>;
  changedSlot: string;
  changedItemId: string;
  itemRules: Record<string, WardrobeItemCompatibilityRule>;
}): Record<string, string> {
  const selectedRule = itemRules[changedItemId] ?? {};
  const nextSelection = {
    ...currentSelection,
    [changedSlot]: changedItemId,
  };

  for (const replacedSlot of selectedRule.replacesSlots ?? []) {
    if (replacedSlot !== changedSlot) {
      nextSelection[replacedSlot] = 'none';
    }
  }

  return nextSelection;
}
```

- [ ] **Step 4: Verify**

Run:

```powershell
npm run test -w apps/web -- compatibility.test.ts
git diff --check
```

Expected: PASS.

---

### Task 7: CompanionLayeredAvatar Render Plan Integration

**Files:**
- Create: `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Modify: `apps/web/src/styles.css`
- Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
- Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts`

- [ ] **Step 1: Write failing source test for render plan consumption**

Add to `Live2DStudyCompanion.test.ts`:

```ts
it('renders layered avatar from a drawOrder render plan instead of slot z-index special cases', () => {
  const source = readFileSync(companionPath, 'utf8');
  const styles = readFileSync(resolve(componentDirectory, '../styles.css'), 'utf8');

  expect(source).toContain('createWardrobeRenderPlan');
  expect(source).toContain('renderPlan.layers.map');
  expect(styles).not.toContain(".live2dStudyCompanionWardrobeLayer[data-companion-layer-option='oven-mitt']");
});
```

- [ ] **Step 2: Run failing test**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
```

Expected: FAIL because current component uses hardcoded `createCompanionWardrobeLayerDescriptors`.

- [ ] **Step 3: Create pure avatar component**

Create `CompanionLayeredAvatar.tsx`:

```tsx
import type { WardrobeRenderPlan } from './wardrobe/renderPlan';

export function CompanionLayeredAvatar({ renderPlan }: { renderPlan: WardrobeRenderPlan }) {
  return (
    <div aria-hidden="true" className="live2dStudyCompanionLayeredAvatar">
      {renderPlan.layers.map((layer) => (
        <img
          key={layer.key}
          className="live2dStudyCompanionWardrobeLayer"
          data-companion-layer-slot={layer.slot}
          data-companion-layer-role={layer.role}
          data-companion-layer-item={layer.itemId}
          style={{ zIndex: layer.drawOrder }}
          src={layer.imagePath}
          alt=""
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Integrate render plan in host**

In `Live2DStudyCompanion.tsx`, replace local layered avatar descriptor generation with `createWardrobeRenderPlan`. Keep current v1 rendering as a compatibility path until Task 8 migrates the manifest.

- [ ] **Step 5: Remove CSS item z-index special cases**

Delete slot and item z-index rules for `.live2dStudyCompanionWardrobeLayer[...]`; retain common image positioning and pointer behavior:

```css
.live2dStudyCompanionWardrobeLayer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
}
```

- [ ] **Step 6: Verify**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
npm run test -w apps/web -- renderPlan.test.ts
npm run design:check -w apps/web
git diff --check
```

Expected: PASS.

---

### Task 8: Manifest v2 Migration Draft

**Files:**
- Modify: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- Create: `apps/web/public/live2d/study-companion/wardrobe-manifest.v1.backup.json`
- Modify: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
- Read: `docs/superpowers/specs/2026-07-03-companion-dressup-rebuild-design.md`

- [ ] **Step 1: Back up current manifest**

Copy current manifest content to:

```text
apps/web/public/live2d/study-companion/wardrobe-manifest.v1.backup.json
```

Use PowerShell `Copy-Item`, not manual retyping:

```powershell
Copy-Item apps\web\public\live2d\study-companion\wardrobe-manifest.json apps\web\public\live2d\study-companion\wardrobe-manifest.v1.backup.json
```

- [ ] **Step 2: Write failing v2 manifest test expectation**

Update validator test to expect:

```js
assert.equal(manifest.schemaVersion, 2);
assert.equal(validationResult.summary.approvedItemCount, 0);
assert.equal(validationResult.summary.draftItemCount > 0, true);
```

Current imagegen resources must be migrated as draft, not approved production.

- [ ] **Step 3: Run failing validator**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
```

Expected: FAIL because current manifest is v1 and marks `imagegen-layer` as approved.

- [ ] **Step 4: Convert current resources to draft v2**

Update manifest shape:

```json
{
  "schemaVersion": 2,
  "templateId": "study-companion-v2",
  "templateVersion": "2026-07-03-draft",
  "baseArtVersion": "imagegen-draft",
  "styleGuideVersion": "2026-07-03",
  "canvas": { "width": 1024, "height": 1024 },
  "poses": ["idle", "correct", "cheer", "thinking"],
  "slots": [],
  "drawOrderBands": {},
  "anchorSets": {},
  "masks": [],
  "seams": [],
  "items": [],
  "presets": [],
  "compatibilityRules": [],
  "unlockRules": [],
  "cubismMappings": []
}
```

For each current item:

- set `sourceMode` to `draft`
- set `approvalStatus` to `draft`
- set `approvedForMixAndMatch` to `false`
- preserve label, slot, imagePattern, drawOrder for audit reference

- [ ] **Step 5: Verify**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
git diff --check
```

Expected: PASS. The current UI may need a fallback to existing static outfit until Task 9 provides a golden production item.

---

### Task 9: Golden Outfit Production Scaffold

**Files:**
- Create: `apps/web/public/live2d/study-companion/layers-production/README.md`
- Modify: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- Modify: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
- Create: `tmp/companion-wardrobe-contact-sheets/.gitkeep` if `tmp` tracking is intentionally required; otherwise keep generated sheets untracked.

- [ ] **Step 1: Write failing test for one approved golden item**

Add validator assertion:

```js
assert.ok(
  manifest.items.some((item) =>
    item.id === 'golden-default-top'
    && item.sourceMode === 'production-png'
    && item.approvalStatus === 'approved'
    && item.approvedForMixAndMatch === true,
  ),
);
```

- [ ] **Step 2: Run failing validator**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
```

Expected: FAIL because no approved production item exists.

- [ ] **Step 3: Add production directory README**

Create `layers-production/README.md`:

```md
# Companion Production Wardrobe Layers

Only assets exported from the approved unified companion template belong here.

Rules:

- Keep every PNG at 1024x1024.
- Preserve full canvas coordinates.
- Do not trim transparent padding.
- Do not include body, face, text, watermark, or UI in clothing layers.
- Add assets to `wardrobe-manifest.json` only after validator and visual review pass.
```

- [ ] **Step 4: Add golden item only when assets exist**

Do not mark dummy or temporary images approved. Add `golden-default-top` only after all four PNGs exist at:

```text
apps/web/public/live2d/study-companion/layers-production/top/golden-default-top/front/q-companion-idle.png
apps/web/public/live2d/study-companion/layers-production/top/golden-default-top/front/q-companion-correct.png
apps/web/public/live2d/study-companion/layers-production/top/golden-default-top/front/q-companion-cheer.png
apps/web/public/live2d/study-companion/layers-production/top/golden-default-top/front/q-companion-thinking.png
```

Manifest item shape:

```json
{
  "id": "golden-default-top",
  "slot": "top",
  "label": "标准默认上衣",
  "sourceMode": "production-png",
  "approvalStatus": "approved",
  "qualityTier": "golden",
  "approvedForMixAndMatch": true,
  "requires": [],
  "conflicts": [],
  "replacesSlots": [],
  "parts": [
    {
      "id": "front",
      "role": "topFront",
      "drawOrder": 650,
      "anchorSetId": "top-template",
      "fitMaskId": "top-fit",
      "forbiddenMaskIds": ["face-forbidden"],
      "seamIds": ["neck-seam", "waist-seam"],
      "imagePattern": "/live2d/study-companion/layers-production/top/golden-default-top/front/q-companion-{pose}.png"
    }
  ]
}
```

- [ ] **Step 5: Verify**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
git diff --check
```

Expected: PASS only after real production PNGs exist. If assets are not ready, leave this task blocked with `layers-production/README.md` committed later by the implementation branch.

---

### Task 10: Contact Sheet Generator

**Files:**
- Create: `scripts/companion-wardrobe/generate-companion-contact-sheet.mjs`
- Create: `scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs`
- Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`

- [ ] **Step 1: Write failing contact sheet test**

Create `generate-companion-contact-sheet.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import { createContactSheetPlan } from './generate-companion-contact-sheet.mjs';

test('creates deterministic contact sheet plans for required viewport review combinations', () => {
  const plan = createContactSheetPlan({
    poses: ['idle', 'correct'],
    combinations: [
      { id: 'default', selection: { top: 'golden-default-top' } },
      { id: 'mix-1', selection: { top: 'golden-default-top', shoes: 'golden-default-shoes' } },
    ],
  });

  assert.deepEqual(plan.map((entry) => entry.id), [
    'default-idle',
    'default-correct',
    'mix-1-idle',
    'mix-1-correct',
  ]);
});
```

- [ ] **Step 2: Run failing test**

Run:

```powershell
node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs
```

Expected: FAIL because generator does not exist.

- [ ] **Step 3: Implement deterministic plan first**

Create `generate-companion-contact-sheet.mjs`:

```js
export function createContactSheetPlan({ poses, combinations }) {
  return combinations.flatMap((combination) =>
    poses.map((pose) => ({
      id: `${combination.id}-${pose}`,
      pose,
      selection: combination.selection,
    })),
  );
}
```

- [ ] **Step 4: Add image composition only after render plan is stable**

After Task 7 is integrated, extend this script to composite PNGs using Node canvas or Python Pillow. Keep output under `tmp/companion-wardrobe-contact-sheets/` and do not commit generated sheets unless explicitly requested.

- [ ] **Step 5: Verify**

Run:

```powershell
node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs
git diff --check
```

Expected: PASS.

---

### Task 11: Professional Wardrobe UI

**Files:**
- Create: `apps/web/src/components/live2d-companion/CompanionWardrobePanel.tsx`
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Modify: `apps/web/src/styles.css`
- Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
- Test: `apps/web/src/styles.test.ts`

- [ ] **Step 1: Write failing UI contract test**

Add to `Live2DStudyCompanion.test.ts`:

```ts
it('uses a professional wardrobe panel with preset cards, slot tabs, preview, and conflict feedback', () => {
  const source = readFileSync(companionPath, 'utf8');

  expect(source).toContain('CompanionWardrobePanel');
  expect(source).toContain('aria-label="看板娘衣柜预览"');
  expect(source).toContain('aria-label="看板娘套装卡片"');
  expect(source).toContain('aria-label="看板娘单品分组"');
  expect(source).toContain('aria-label="看板娘搭配冲突提示"');
});
```

- [ ] **Step 2: Run failing UI test**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
```

Expected: FAIL because UI is still Select-heavy.

- [ ] **Step 3: Add panel component using Ant Design controls**

Create `CompanionWardrobePanel.tsx`:

```tsx
import { Button, Segmented } from 'antd';

export function CompanionWardrobePanel() {
  return (
    <div className="live2dStudyCompanionWardrobePanel" aria-label="看板娘衣柜面板">
      <section className="live2dStudyCompanionWardrobePreview" aria-label="看板娘衣柜预览" />
      <section className="live2dStudyCompanionWardrobePresetCards" aria-label="看板娘套装卡片" />
      <section className="live2dStudyCompanionWardrobeSlotTabs" aria-label="看板娘单品分组">
        <Segmented options={['发型', '上衣', '下装', '袜子', '鞋', '配饰']} />
      </section>
      <section className="live2dStudyCompanionWardrobeConflict" aria-label="看板娘搭配冲突提示" />
      <Button size="small" type="primary">保存搭配</Button>
    </div>
  );
}
```

- [ ] **Step 4: Wire existing controls into the new panel**

Move existing preset and slot controls into `CompanionWardrobePanel` props gradually. Do not remove existing functionality until equivalent props exist for selected wardrobe, preset change, slot change, unlock state, and dialog feedback.

- [ ] **Step 5: Verify**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
npm run test -w apps/web -- styles.test.ts
npm run design:check -w apps/web
git diff --check
```

Expected: PASS.

---

### Task 12: Preload And Failure Handling

**Files:**
- Create: `apps/web/src/components/live2d-companion/wardrobe/preload.ts`
- Create: `apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts`
- Modify: `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`

- [ ] **Step 1: Write failing preload tests**

Create `preload.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createWardrobePreloadQueue } from '../preload';

describe('createWardrobePreloadQueue', () => {
  it('prioritizes current pose assets before idle fallbacks and removes duplicates', () => {
    const queue = createWardrobePreloadQueue({
      currentPose: 'cheer',
      imagePatterns: [
        '/live2d/study-companion/layers-production/top/a/q-companion-{pose}.png',
        '/live2d/study-companion/layers-production/top/a/q-companion-{pose}.png',
      ],
    });

    expect(queue).toEqual([
      '/live2d/study-companion/layers-production/top/a/q-companion-cheer.png',
      '/live2d/study-companion/layers-production/top/a/q-companion-idle.png',
    ]);
  });
});
```

- [ ] **Step 2: Run failing preload tests**

Run:

```powershell
npm run test -w apps/web -- preload.test.ts
```

Expected: FAIL because preload module does not exist.

- [ ] **Step 3: Implement deterministic queue**

Create `preload.ts`:

```ts
import type { CompanionPose } from './types';
import { resolveWardrobeImagePath } from './manifest';

export function createWardrobePreloadQueue({
  currentPose,
  imagePatterns,
}: {
  currentPose: CompanionPose;
  imagePatterns: readonly string[];
}): string[] {
  const queue = imagePatterns.flatMap((imagePattern) => [
    resolveWardrobeImagePath(imagePattern, currentPose),
    resolveWardrobeImagePath(imagePattern, 'idle'),
  ]);
  return [...new Set(queue)];
}
```

- [ ] **Step 4: Add image error state**

In `CompanionLayeredAvatar.tsx`, add `onError` that marks the layer with `data-companion-layer-error="true"` and hides only that part. Do not let a broken layer block practice controls.

- [ ] **Step 5: Verify**

Run:

```powershell
npm run test -w apps/web -- preload.test.ts
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
git diff --check
```

Expected: PASS.

---

### Task 13: Cubism Preparation Document

**Files:**
- Create: `docs/superpowers/specs/2026-07-03-companion-cubism-production-spec.md`
- Read: `docs/superpowers/specs/2026-07-03-companion-dressup-rebuild-design.md`
- Read: `apps/web/public/live2d/shizuku/LICENSE.md`

- [ ] **Step 1: Create Cubism production spec**

Create a document with these sections:

```md
# 看板娘 Cubism/Live2D 制作规格

日期：2026-07-03

## 制作前置门槛

- Web 分层 manifest v2 已稳定。
- 至少一套 golden outfit 通过自动与人工验收。
- PSD 源文件包含头、脸、眼、眉、嘴、头发前后、身体、手臂、手、腿、默认衣装、可动饰品。
- 所有遮挡下方均补画 bleed。

## 参数

- ParamAngleX
- ParamAngleY
- ParamAngleZ
- ParamBodyAngleX
- ParamEyeLOpen
- ParamEyeROpen
- ParamMouthOpenY
- ParamMouthForm
- ParamBreath

## 动作

- idle
- correct
- thinking
- cheer
- feed
- pet
- sleep
- coax
- encourage
- celebrate
- comfort

## 物理

- hairFront
- hairBack
- sleeve
- skirt
- accessory

## 前端集成

Web 分层继续作为 fallback；Cubism 模型只在资源加载成功、runtime 初始化成功、用户启用动效时显示。
```

- [ ] **Step 2: Verify no unsupported license claims**

Open `apps/web/public/live2d/shizuku/LICENSE.md` and confirm the new spec does not imply third-party Shizuku assets are original project-owned assets.

- [ ] **Step 3: Verify**

Run:

```powershell
git diff --check
```

Expected: no diff check errors. Manually confirm the Cubism spec contains no unresolved requirement markers before implementation continues.

---

### Task 14: Browser Acceptance Runbook

**Files:**
- Create: `docs/superpowers/audits/companion-dressup-browser-acceptance.md`
- Read: `AGENTS.md`
- Read: `docs/frontend-design-spec.md`

- [ ] **Step 1: Create browser acceptance checklist**

Create `companion-dressup-browser-acceptance.md`:

```md
# 看板娘换装浏览器验收清单

## 视口

- 1920x1080
- 1366x768
- 390x844
- 414x896
- 375x667

## 页面

- /practice

## 场景

- 默认刷题状态
- 衣柜打开状态
- 长题干
- 长选项
- 图片题
- 解析展开
- AI loading
- 答题卡 Drawer
- 移动端底部操作栏
- 减少动效模式
- 资源加载失败

## 通过标准

- 看板娘和衣柜不遮挡题干、选项、解析、收藏、AI 辅助和底部答题栏。
- 当前 selection 的 base 和所有 layer 请求成功；失败时有明确错误态。
- 选项、收藏、提交、上一题、下一题、衣柜按钮均可点击。
- 打开衣柜后关闭，回到原滚动位置。
- 动效关闭后无循环动画。
```

- [ ] **Step 2: Verify**

Run:

```powershell
rg -n "P0|P1|P2|P3|视口|通过标准" docs/superpowers/audits/companion-dressup-browser-acceptance.md
git diff --check
```

Expected: checklist includes required viewport and severity vocabulary if issues are later recorded.

---

### Task 15: Integration Verification

**Files:**
- Read all changed files from previous tasks.

- [ ] **Step 1: Run asset and script tests**

Run:

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
node --test scripts/companion-wardrobe/audit-companion-wardrobe-assets.test.mjs
node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs
```

Expected: PASS.

- [ ] **Step 2: Run frontend focused tests**

Run:

```powershell
npm run test -w apps/web -- Live2DStudyCompanion.test.ts
npm run test -w apps/web -- styles.test.ts
npm run test -w apps/web -- manifest.test.ts
npm run test -w apps/web -- renderPlan.test.ts
npm run test -w apps/web -- compatibility.test.ts
npm run test -w apps/web -- preload.test.ts
```

Expected: PASS.

- [ ] **Step 3: Run design check**

Run:

```powershell
npm run design:check -w apps/web
```

Expected: PASS.

- [ ] **Step 4: Run static diff check**

Run:

```powershell
git diff --check
git status --short
```

Expected: no whitespace errors. `git status --short` shows only intentional files.

- [ ] **Step 5: Stop condition before Cubism**

Do not start real Cubism model production until these are true:

- manifest v2 is accepted
- at least one golden outfit is approved
- browser acceptance runbook passes on mobile and desktop
- PSD or source files exist with Cubism-ready splitting
- user explicitly authorizes model production work

---

## Execution Options

When the user asks to execute this plan:

1. **Subagent-Driven recommended:** one worker per task where ownership is disjoint, with spec review and code quality review between tasks.
2. **Inline Execution:** coordinator implements tasks sequentially in this thread, using subagents only for read-only audit or QA side work.

Start implementation with Task 1 unless the user explicitly chooses to begin with asset contract work. Task 1 reduces current user-facing harm without pretending it solves the asset source problem.
