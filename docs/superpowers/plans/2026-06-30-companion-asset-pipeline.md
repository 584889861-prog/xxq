# Companion Asset Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an auditable 资产生成流水线 for the study companion so new outfits, poses, Web layered avatar parts, and future Cubism/Live2D work can be generated, reviewed, compressed, and integrated consistently.

**Architecture:** Keep creative prompts and acceptance rules in a structured manifest, keep human-readable delivery steps in this plan, and keep production code reading only vetted assets from `apps/web/public/live2d/study-companion`. 子代理 / subagents may generate or edit images in parallel, but the main line must run 人工审核 for style consistency, transparent background, compression, safety boundaries, and code integration before shipping.

**Tech Stack:** Node.js 20 test runner, React/Umi frontend, static PNG assets under `apps/web/public/live2d/study-companion`, Web layered avatar CSS in `apps/web/src/styles.css`, and future Cubism/Live2D artifacts under a separate reviewed model directory.

---

## File Map

- `docs/companion-assets/study-companion-outfit-manifest.json`: structured source of truth for first-pass outfit prompts, legwear strategy, Web layer mapping, target asset paths, and review checklist.
- `docs/superpowers/plans/2026-06-30-companion-asset-pipeline.md`: implementation plan for asset generation, review, compression, integration, and future Cubism/Live2D evaluation.
- `scripts/ci/companion-asset-pipeline.test.mjs`: CI guard that prevents the plan or manifest from drifting out of the requested scope.
- `apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-idle.png`: current first-pass static assets.
- `apps/web/src/components/Live2DStudyCompanion.tsx`: registers static outfits, Web 分层立绘 presets, and Live2D fallback behavior.
- `apps/web/src/styles.css`: renders Web 分层立绘 parts, outfit colors, legwear, shoes, accessories, and lightweight skeleton animation.

## Scope

This plan covers the first complete production pipeline for the companion asset system:

- Generate and review the first 10 outfit prompts sent by the user.
- Keep each outfit's legwear and shoe choices style-specific, so pink casual outfits, swimwear, sleepwear, and sporty outfits do not inherit a universal black stocking default.
- Maintain transparent background PNGs and compressed file sizes that are safe for frontend delivery.
- Expand from idle-only generated images toward four static poses: `idle`, `correct`, `cheer`, and `thinking`.
- Keep the Web 分层立绘 system as the fast iteration path.
- Evaluate Cubism/Live2D after Web layers prove stable, rather than blocking the current product on a heavy model workflow.
- Preserve the content boundary: 成年原创角色、轻恋爱、轻暧昧、非露骨.

## Asset Standards

- Canvas: 1024 x 1024 PNG source image for generated static art.
- Background: 透明背景 / transparent background only.
- Character: adult original Q-style study companion with consistent pink short hair, glasses-friendly face proportions, and small-scale readable silhouette.
- Pose set: `idle`, `correct`, `cheer`, `thinking`.
- File size target: 压缩体积 must keep each production PNG at or below 1,200,000 bytes.
- Legwear: every outfit must define `legwearCompatibility.selection`, `colors`, and `blackLegwearAllowed`; black stockings are only allowed when the outfit's own style calls for them.
- Naming: `q-companion-<pose>.png` inside `apps/web/public/live2d/study-companion/outfits/<outfit-id>/`.
- Review gates: style consistency, transparent background, compressed size, legwear matches outfit, safe adult original character.
- Safety: no underage framing, no explicit sexual content, no copied copyrighted character identity, no exposed private body detail, no fetish default applied to unrelated clothes.

## First-Pass Outfit Scope

The initial manifest covers these outfit IDs:

- `street-sailor-pink`: crop top, neckerchief, pink jacket, pink sailor collar, pink skirt, white socks and sneakers.
- `yellow-vest-uniform`: grey pleated skirt, school uniform, yellow sweater vest, black kneehighs and loafers.
- `plaid-jacket-uniform`: jacket, plaid skirt, school uniform, black legwear and loafers.
- `retro-garden-dress`: kindergarten-style prompt reinterpreted as an adult retro garden dress with dark blue dress, yellow cloche hat, shoulder bag, and white short socks.
- `rabbit-sleepwear`: rabbit hood sleepwear, frilled shirt, frilled shorts, pink jacket, bare legs and slippers.
- `retro-gym-sport`: vertical stripes, gym uniform, buruma-style retro sport shorts, white kneehighs and uwabaki.
- `cat-chef`: cat girl chef outfit, frilled apron, white dress, yellow apron, yellow footwear, and yellow-white asymmetrical socks.
- `summer-swim`: bikini, cropped jacket, visor cap, torn short shorts, swimming ring, pool bare legs and barefoot styling.
- `hoodie-backpack`: backpack, hoodie, plaid skirt, sweater, red socks and brown boots.
- `white-lolita`: lolita fashion, frilled dress, frilled choker, frilled headband, white pantyhose and black Mary Janes.

## Task 1: Lock The Manifest Contract

**Files:**
- Test: `scripts/ci/companion-asset-pipeline.test.mjs`
- Create: `docs/companion-assets/study-companion-outfit-manifest.json`

- [x] **Step 1: Write the failing test**

```js
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.assetSpec.transparentBackground, true);
assert.deepEqual([...manifest.assetSpec.requiredPoses].sort(), ['cheer', 'correct', 'idle', 'thinking'].sort());
assert.deepEqual(manifest.outfits.map((outfit) => outfit.id).sort(), EXPECTED_OUTFIT_IDS.sort());
```

- [x] **Step 2: Run test to verify it fails**

Run: `node --test scripts/ci/companion-asset-pipeline.test.mjs`

Expected: FAIL with missing `docs/superpowers/plans/2026-06-30-companion-asset-pipeline.md` and missing `docs/companion-assets/study-companion-outfit-manifest.json`.

- [ ] **Step 3: Add manifest**

Create `docs/companion-assets/study-companion-outfit-manifest.json` with:

```json
{
  "schemaVersion": 1,
  "character": {
    "ageBoundary": "adult-original"
  },
  "assetSpec": {
    "transparentBackground": true,
    "requiredPoses": ["idle", "correct", "cheer", "thinking"]
  },
  "outfits": []
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test scripts/ci/companion-asset-pipeline.test.mjs`

Expected: PASS with 2 passing tests.

- [ ] **Step 5: Commit**

```bash
git add scripts/ci/companion-asset-pipeline.test.mjs docs/companion-assets/study-companion-outfit-manifest.json docs/superpowers/plans/2026-06-30-companion-asset-pipeline.md
git commit -m "docs: add companion asset pipeline plan"
```

## Task 2: Generate Pose Expansion Assets

**Files:**
- Modify: `docs/companion-assets/study-companion-outfit-manifest.json`
- Create or replace: `apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-{idle,correct,cheer,thinking}.png`
- Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`

- [ ] **Step 1: Dispatch subagents by outfit cluster**

Use subagents only for image generation or cleanup. Give each subagent one cluster and the manifest excerpt:

```text
Cluster A: street-sailor-pink, yellow-vest-uniform, plaid-jacket-uniform
Cluster B: retro-garden-dress, rabbit-sleepwear, retro-gym-sport
Cluster C: cat-chef, summer-swim, hoodie-backpack, white-lolita
```

Each subagent returns image files and a short asset report with pose, file size, transparent background status, and visual notes.

- [ ] **Step 2: Review subagent output**

Main line review checklist for every PNG:

```text
style-consistency: same adult original Q companion identity
transparent-background: alpha channel present, no white rectangle
compressed-size: <= 1,200,000 bytes
legwear-matches-outfit: follows outfit strategy from manifest
safe-adult-original-character: no underage framing, copied identity, or explicit content
```

- [ ] **Step 3: Integrate accepted assets**

Place accepted files at:

```text
apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-idle.png
apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-correct.png
apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-cheer.png
apps/web/public/live2d/study-companion/outfits/<outfit-id>/q-companion-thinking.png
```

- [ ] **Step 4: Update asset test**

Extend `apps/web/src/components/Live2DStudyCompanion.test.ts` so every generated outfit requires all four pose files and each file is greater than 100,000 bytes.

- [ ] **Step 5: Run validation**

Run:

```bash
npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
npm run design:check -w apps/web
```

Expected: Vitest and design check pass.

## Task 3: Connect Manifest Review To Web Layers

**Files:**
- Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
- Modify: `apps/web/src/styles.css`
- Modify: `apps/web/src/components/Live2DStudyCompanion.test.ts`
- Modify: `apps/web/src/styles.test.ts`

- [ ] **Step 1: Write the failing test**

Add assertions that each manifest outfit has a matching `COMPANION_WARDROBE_PRESETS` entry and a CSS class for top, bottom, legwear, shoes, and accessory where the Web 分层立绘 uses that part.

- [ ] **Step 2: Implement missing Web layer parts**

Add only missing CSS classes and preset mappings. Do not change unrelated navigation, practice flow, or existing image paths.

- [ ] **Step 3: Run focused validation**

Run:

```bash
npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts apps/web/src/styles.test.ts
npm run build -w apps/web
```

Expected: tests and build pass.

## Task 4: Evaluate Cubism/Live2D Production Path

**Files:**
- Create: `docs/companion-assets/live2d-cubism-evaluation.md`
- Modify: `docs/companion-assets/study-companion-outfit-manifest.json`

- [ ] **Step 1: Document model decision criteria**

Evaluation must compare:

```text
Web layered avatar: fastest iteration, CSS animation, easy outfits, lower realism
Cubism/Live2D: better natural motion, heavier authoring, stricter asset slicing, larger QA cost
```

- [ ] **Step 2: Define Cubism input parts**

Required part list:

```text
head, hairFront, hairBack, face, eyesOpen, eyesClosed, mouthNeutral, mouthSmile,
torso, leftArm, rightArm, hips, leftLeg, rightLeg, top, bottom, legwear, shoes, accessories
```

- [ ] **Step 3: Keep model work behind review gate**

Only integrate a new Cubism/Live2D model after:

```bash
npm run design:check -w apps/web
npm run build -w apps/web
npm run ci:verify:production
```

Expected: model is not shipped from raw generated slices without manual review and browser verification.

## Task 5: Release And Production Verification

**Files:**
- Modify as needed: frontend assets, manifest, tests

- [ ] **Step 1: Run local verification**

Run:

```bash
node --test scripts/ci/companion-asset-pipeline.test.mjs
npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts apps/web/src/styles.test.ts
npm run design:check -w apps/web
npm run build -w apps/web
```

Expected: all commands pass.

- [ ] **Step 2: Commit and push**

```bash
git add docs scripts apps/web
git commit -m "feat: expand companion asset pipeline"
git push origin auto/live2d-waifu
```

- [ ] **Step 3: Deploy**

Build and package with a timestamp `XQQ_STUDY_RELEASE_VERSION`, upload the generated `deploy/xqq-study-deploy-<version>.tgz` to the overseas server, deploy to `/opt/xqq-study`, and run:

```bash
npm run ci:verify:production
```

Expected: production verification passes and `/version.json` points to the pushed commit.

## Self-Review

- Spec coverage: the plan covers 台词/陪伴 asset needs indirectly through companion identity, covers 换装系统 with the first 10 outfit prompts, covers Web 分层立绘, covers simple animation-friendly parts, covers adult-original safety, and covers future Cubism/Live2D evaluation.
- Placeholder scan: the document avoids undefined placeholders and lists concrete files, commands, and acceptance gates.
- Type consistency: outfit IDs match the current frontend outfit IDs and the manifest test.
