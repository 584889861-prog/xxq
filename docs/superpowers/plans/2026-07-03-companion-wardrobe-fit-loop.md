# Companion Wardrobe Fit Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a repeatable gate that rejects any wardrobe layer whose PNG size, alpha, body anchors, pose geometry, or forbidden body pixels fail to match the study companion template.

**Architecture:** Keep production approval separate from image generation. A new CLI verifies each generated batch against `wardrobe-manifest.json` template anchors and writes a machine-readable audit; imagegen batches can only move from audit samples to `layers-production` after this CLI passes and the QA JSON says `approved-for-production-copy`.

**Tech Stack:** Node.js ESM, built-in `node:test`, built-in `node:zlib` PNG scanline decoding, existing companion wardrobe manifest and audit JSON files.

---

## File Structure

- Create `scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs`
  - Reads PNG pixels, computes canvas/alpha/bbox/anchor checks, verifies slot-specific pose fit.
  - Supports `--qa <qa.json>` for generated audit batches and `--asset-dir <dir>` for production candidate directories.
  - Exits non-zero when any pose fails.
- Create `scripts/companion-wardrobe/verify-companion-wardrobe-fit.test.mjs`
  - Builds tiny controlled PNG fixtures with a real 1024 canvas.
  - Tests dimension failure, transparent-corner failure, missing anchor coverage, forbidden skin around hand anchors, and a passing top-layer candidate.
- Modify `docs/superpowers/plans/2026-07-03-companion-dressup-open-work-queue.md`
  - Add the fit-loop command as the required gate before Q5-C1 and Q5-D1.
- Generated image batches remain under `docs/superpowers/audits/generated-images/<batch-id>/`.
  - Failed generated samples do not stay in `apps/web/public/live2d/study-companion/layers-imagegen/**`.
  - Production candidates only go to `apps/web/public/live2d/study-companion/layers-production/**` after the fit CLI passes.

## Task 1: Fit Verifier CLI

**Files:**
- Create: `scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs`
- Test: `scripts/companion-wardrobe/verify-companion-wardrobe-fit.test.mjs`

- [ ] **Step 1: Write the failing test for canvas size**

```js
test('rejects generated alpha candidates that are not 1024x1024', async () => {
  const fixture = await createFitFixture({ width: 1254, height: 1254, visibleRect: [450, 350, 760, 660] });
  const result = await verifyWardrobeFitBatch({
    manifest: createManifestFixture(),
    slot: 'top',
    imagePaths: { idle: fixture },
  });

  assert.equal(result.status, 'fail');
  assert.match(result.poses.idle.errors.join('\n'), /must be 1024x1024/u);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```powershell
node --test scripts/companion-wardrobe/verify-companion-wardrobe-fit.test.mjs
```

Expected: FAIL because `verify-companion-wardrobe-fit.mjs` does not exist.

- [ ] **Step 3: Implement PNG metadata and alpha bbox decoding**

Implement:

```js
export async function readPngRgbaPixels(filePath) {
  // Parse PNG signature, IHDR, IDAT, IEND.
  // Inflate IDAT with zlib.inflateSync.
  // Support color type 6 RGBA and color type 4 grayscale+alpha.
  // Apply PNG filters 0, 1, 2, 3, 4.
  // Return { width, height, rgba }.
}
```

The implementation must not read or log secrets, query strings, cookies, or external URLs.

- [ ] **Step 4: Implement slot profile checks**

For `slot: "top"`:

```js
const TOP_SLOT_REQUIRED_ANCHOR_NAMES = ['neck', 'shoulderLeft', 'shoulderRight', 'waist'];
const TOP_SLOT_FORBIDDEN_SKIN_ANCHOR_NAMES = ['head', 'handLeft', 'handRight', 'kneeLeft', 'kneeRight'];
```

Rules:

- Canvas must be exactly `1024x1024`.
- PNG must have alpha.
- Four 16x16 corner samples must have zero visible alpha.
- Visible alpha bbox must not touch canvas edges.
- Each required top anchor must have visible alpha within radius `48`.
- Top layer must not contain skin-colored visible pixels within radius `56` around head/hands/knees.
- `correct|cheer|thinking|idle` all run the same checks against their own `templateAnchors[pose]`.

- [ ] **Step 5: Implement CLI**

Supported commands:

```powershell
node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --qa docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-qa.json --out docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-fit.json
node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --slot top --asset-dir apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top
```

Expected:

- Prints JSON summary.
- Writes `--out` when provided.
- Exit `0` only if every pose passes.
- Exit `1` if any pose fails.

- [ ] **Step 6: Run verifier tests**

Run:

```powershell
node --test scripts/companion-wardrobe/verify-companion-wardrobe-fit.test.mjs
```

Expected: all tests pass.

## Task 2: Audit Current Failed v001 Batch

**Files:**
- Read: `docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-qa.json`
- Create: `docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-fit.json`

- [ ] **Step 1: Run fit verifier**

Run:

```powershell
node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --qa docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-qa.json --out docs/superpowers/audits/2026-07-03-top-golden-placeholder-v001-fit.json
```

Expected: exit `1`, status `fail`, with at least:

- `canvas-size-mismatch`
- `missing-required-anchor-coverage`
- `forbidden-skin-pixels` for `correct`

- [ ] **Step 2: Confirm production remains blocked**

Run:

```powershell
node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
```

Expected: validator passes with `approvedItemCount:0`; blocked placeholder warnings remain.

## Task 3: v002 Regeneration Gate

**Files:**
- Create: `docs/superpowers/audits/2026-07-03-top-golden-placeholder-v002-qa.json`
- Create only after passing fit: `apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top/q-companion-*.png`

- [ ] **Step 1: Create source-pixel extraction request with stricter deletion mask**

Prompt requirements:

- Exact `1024x1024`; if the tool returns any other size, reject without resizing.
- Use the pose-matched full outfit PNG as the direct image-edit target, not as a loose reference or redraw target.
- Delete only character subject, non-target slot, background and shadow pixels to transparent alpha.
- Every non-transparent output pixel must be copied from the same canvas coordinate in the source image.
- Transparent neck, sleeve, armhole and body-removal holes are correct; do not fill them with guessed fabric.
- No head, hand, fist, knee, leg, skin pixels, back collar, back sleeve opening, rear collar rim, sleeve interior or reverse-side fabric.
- If true source-image editing is not supported, reject with `source-edit-not-supported` and produce no image.

- [ ] **Step 2: Validate alpha output**

Run:

```powershell
node scripts/companion-wardrobe/record-companion-imagegen-candidate.mjs --source <raw> --slot top --item golden-placeholder --pose <pose> --out-dir docs/superpowers/audits/imagegen-candidate-rejections/top-golden-placeholder-v002-<pose> --summary docs/superpowers/audits/companion-imagegen-rejected-candidates-summary.json --source-edit-target apps/web/public/live2d/study-companion/outfits/<source-outfit>/q-companion-<pose>.png --source-pixel-match-required true
```

Expected: only exact source-pixel candidates may proceed to fit; chroma-key removal is not a substitute for source-image edit extraction.

- [ ] **Step 3: Run fit verifier**

Run:

```powershell
node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --qa docs/superpowers/audits/2026-07-03-top-golden-placeholder-v002-qa.json --out docs/superpowers/audits/2026-07-03-top-golden-placeholder-v002-fit.json
```

Expected: `status:"pass"` before any production copy.

- [ ] **Step 4: Copy to production only after pass**

Copy alpha files to:

```text
apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top/q-companion-idle.png
apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top/q-companion-correct.png
apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top/q-companion-cheer.png
apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top/q-companion-thinking.png
```

- [ ] **Step 5: Run production validator**

Run:

```powershell
node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --slot top --asset-dir apps/web/public/live2d/study-companion/layers-production/top/golden-placeholder/top
```

Expected: both pass before manifest approval changes.

## Task 4: All Clothing Completion Loop

**Files:**
- Modify only after each item passes: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- Create per batch: `docs/superpowers/audits/<batch-id>-qa.json`
- Create per batch: `docs/superpowers/audits/<batch-id>-fit.json`

- [ ] **Step 1: Process slots in order**

Order:

```text
top -> bottom -> legwear -> shoes -> headwear -> hairAccessory -> necklace -> jewelry -> accessory
```

- [ ] **Step 2: For each item and each part, generate four poses**

Never approve an item unless all four files for the same part pass in the same batch.

- [ ] **Step 3: Reject and regenerate on any P0/P1**

Any of these means whole part batch returns to image generation:

- wrong size
- no alpha
- visible corner alpha
- required anchor coverage missing
- forbidden body/skin pixels
- bbox touches canvas edge
- four-pose style mismatch

- [ ] **Step 4: Approve only after all gates pass**

Run:

```powershell
node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
node scripts/companion-wardrobe/generate-companion-contact-sheet.mjs --manifest apps/web/public/live2d/study-companion/wardrobe-manifest.json
npm run design:check -w apps/web
```

Expected: no blocked production item remains for completed assets.

## Self-Review

- Spec coverage: covers dimensions, alpha, transparent corners, pose anchor fit, forbidden body pixels, regeneration, production copy, manifest approval, and all clothing slots.
- Placeholder scan: no TBD/TODO/fill-in steps.
- Type consistency: `fit.json`, `qa.json`, `slot`, `asset-dir`, and `templateAnchors` naming matches current repository conventions.
