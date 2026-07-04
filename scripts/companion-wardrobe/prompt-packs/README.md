# Companion Wardrobe Prompt Pack

这个目录保存看板娘换装生图的可复用 prompt pack。JSON 给自动化脚本读取，Markdown 给生图执行者和审核者阅读；两者都对齐 `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`。

## JSON 字段

- `version`：prompt pack 版本号，用于批次记录和后续回溯。
- `canvas`：固定画布约束。当前必须是 `1024x1024`，`background` 必须是 `transparent`。
- `poses`：每个 item 必须生成的四个 pose：`idle`、`correct`、`cheer`、`thinking`。
- `sourceImagePathPattern`：源人物整图路径模板，必须写入 `apps/web/public/live2d/study-companion/outfits/<sourceOutfit>/q-companion-<pose>.png`。这是图生图/edit target 的真实输入，不是参考图路径。
- `outputPathPattern`：draft 候选图输出路径模板，必须写入 `apps/web/public/live2d/study-companion/layers-imagegen/<slot>/<item>/<part>/q-companion-<pose>.png`，对应 JSON 模板为 `apps/web/public/live2d/study-companion/layers-imagegen/{slot}/{item}/{partRole}/q-companion-{pose}.png`，不能写入 production 路径。
- `reviewPolicy`：审核边界。`sourceMode` 固定为 `draft`，`layers-imagegen` 不等于 production approved，也不代表可进入正式混搭。
- `sourceEditPolicy`：源图编辑硬约束。必须使用已确认 full-outfit 人物源图作为 source image edit target，源图可见像素为唯一权威，要求 mask-only source-pixel preserving，遮挡洞保持透明，并且禁止 text-to-image/source-free fallback、reference-only prompting、先删身体再补布料、重新生成衣物结构、输出空衣服或补全后背结构。
- `positivePromptTemplate`：源图编辑抠衣物模板。调用时替换 `{slot}`、`{itemStyle}`、`{partRole}`、`{pose}`、`{palette}`、`{material}`、`{templateReference}`、`{sourceImagePath}`；输入必须是当前 pose 的完整人物源图，且必须作为 Image 1 edit target 喂给图生图/编辑模型，输出只允许保留源图中已经可见的目标衣物/配饰像素碎片，纹理、轮廓、褶皱、透视、位置和画布坐标不得变化，不允许把碎片补成可穿戴单品。
- `negativePrompt`：每次生成必须同时保存的负向提示词，用于禁止重新设计衣服、重绘衣服、身体、脸、背景、整身图、裁切、坐标漂移、棋盘格、空衣服、后领口、后袖口、背面衣物结构、袖筒内壁、领口内壁、额外身体/皮肤/手/腿/头发、下装污染、遮挡补布料、text-to-image fallback、source-free generation 和 CSS 修图假设。
- `slots`：按 slot 描述用户分组、允许的 `partRoles`、prompt 关注点和必须避开的区域。生成时先选 slot，再选该 slot 内的 part role。

## 完整生成样例

输入变量：

```json
{
  "sourceOutfit": "school-q",
  "slot": "topFront",
  "item": "sailor-collar-navy",
  "itemStyle": "navy sailor collar front overlay with cream trim and a small red ribbon",
  "partRole": "collar",
  "pose": "idle",
  "palette": "navy blue main fabric, cream trim, muted red ribbon, no neon colors",
  "material": "matte cotton collar with soft satin ribbon",
  "templateReference": "study-companion-v2/2026-07-03/idle sha256:<template-reference-hash>"
}
```

输出路径：

```text
apps/web/public/live2d/study-companion/layers-imagegen/topFront/sailor-collar-navy/collar/q-companion-idle.png
apps/web/public/live2d/study-companion/layers-imagegen/topFront/sailor-collar-navy/collar/q-companion-correct.png
apps/web/public/live2d/study-companion/layers-imagegen/topFront/sailor-collar-navy/collar/q-companion-cheer.png
apps/web/public/live2d/study-companion/layers-imagegen/topFront/sailor-collar-navy/collar/q-companion-thinking.png
```

正向 prompt：

```text
Confirmed source-image extraction / source image edit / source-pixel preserving task.
Operation type: source-image subject removal only; this is not text-to-image, not source-free generation, not redraw, not inpaint completion, and not standalone clothing creation.
Slot: topFront.
Target item identity: navy sailor collar front overlay with cream trim and a small red ribbon.
Part role: collar.
Pose: idle.
Palette authority: navy blue main fabric, cream trim, muted red ribbon, no neon colors.
Image 1 edit target path: apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png.
Image 1 role: source-image-edit-input and full-outfit pixel authority for this exact pose.
Image 2 geometry reference: study-companion-v2/2026-07-03/idle sha256:<template-reference-hash>.
Use Image 1 as the direct source image edit target, not as a reference, guide, style sample, or redraw target.
Image 1 is not a loose reference; every kept target wardrobe pixel must come from Image 1 at the same canvas coordinate.
Input image requirement: use Image 1, the already approved full-outfit source image for this exact pose, as the confirmed edit target.
Use Image 2 only as a geometry check; Image 2 is not a garment pixel source and must not influence texture, color, folds, sleeve openings, collars, or hidden fabric.
Open Image 1 as the source-image edit target, select the character subject plus non-target wardrobe slots, delete or hide only the character subject and non-target regions to transparent alpha, and leave the target wardrobe source pixels in place.
Source edit command: remove the character subject, keep only the visible target wardrobe pixels from the source image, and change nothing else.
Mask-only edit protocol: build an alpha matte for removal and copy source pixels; do not ask the model to design, redraw, complete, or create clothing.
The target garment pixels are not a generation target; they are the only pixels copied forward from the full-outfit source image.
Execution must be source image edit with a delete-to-transparent mask on Image 1; inpainting, fill, completion, and using it only as a reference image are not allowed.
Allowed operation: alpha-mask deletion only. Delete the character subject and non-target pixels to transparency; do not create, complete, or synthesize garment pixels.
For every preserved target garment pixel, the RGB value and alpha edge must match the source image; source-visible garment pixels may only be copied, never repainted.
A standalone catalog garment, floating empty shirt, symmetrical product render, or checkerboard preview is a semantic rejection.
Do not remove the body first and then inpaint, hallucinate, complete, or synthesize cloth behind it.
The remaining output pixels must be preserved from Image 1, not redrawn, reconstructed, expanded, completed, smoothed, recolored, reinterpreted, or replaced.
The desired output is a sparse same-coordinate source-pixel fragment mask, not an empty wearable clothing object, catalog garment, or completed shirt.
Do not output an empty wearable clothing object; output only source-visible front pixels with transparent holes where the character/person was removed.
Visible front pixels do not authorize rear collar rims, rear sleeve cuffs, sleeve interiors, or backside fabric; those regions must remain transparent unless they are visible source pixels at the same coordinates.
The output must be a full-canvas transparent PNG layer, exactly 1024x1024, with no trim, no crop, no resize, no coordinate shift, and no post-export resampling.
Keep every already visible topFront collar pixel unchanged: original canvas coordinate, texture, silhouette, line art, folds, perspective, trim, occlusion boundary, sleeve opening, hem position, color, alpha edge, and lighting.
Delete to transparent alpha: face, head, hair, skin, neck, hands, legs, body silhouette, non-target wardrobe slots, lower-garment contamination outside the requested slot, background, preview frame, shadows, and any pixels outside the target slot.
No newly generated garment pixels are allowed; do not redesign, redraw, repaint, resize, rotate, re-pose, recolor, smooth, stylize, complete, reinterpret, or change the clothing structure.
For neck holes, sleeve holes, armholes, and body-occluded gaps, output transparent alpha, not fabric.
Do not infer hidden back neckline, back collar, back sleeve openings, inside fabric tubes, back garment structure, garment backside, or fabric hidden by body, hair, hands, other clothing, or camera angle.
Back neckline, rear collar rim, rear sleeve cuff, sleeve tube interior, inside collar wall, and reverse-side fabric are hard semantic failures.
All collar openings, sleeve openings, armholes, and neckline gaps must stay transparent alpha cutouts where the character was removed; runtime body art must show through those openings.
In every opening, never draw rear collar rims, rear sleeve rims, inner cuff ellipses, or reverse-side fabric visible through those openings; also no inner collar walls or underside cloth.
Any holes left by removing body, hair, hands, skin, legs, or other slots must remain transparent; do not inpaint or fill them with guessed fabric.
If Image 1 is not pose-matched or does not already contain the target wardrobe pixels, stop with rejection status source-image-mismatch and produce no image. No replacement source may be created inside this garment extraction task.
If the executor only supports text-to-image, reference-image prompting, or source-free generation, return source-edit-not-supported and produce no image.
If the image editor cannot preserve the visible source pixels in their original coordinates, stop with rejection status source-edit-not-supported instead of generating replacement clothing.
```

负向 prompt 使用 JSON 中的 `negativePrompt` 原文，不在批次里删减。

## 批次脚本

可用 `scripts/companion-wardrobe/create-companion-imagegen-batch.mjs` 将本 prompt pack 展开为生图批次 JSON。脚本默认读取 `companion-wardrobe-prompts.json`，只向 stdout 输出 batch config/prompt，不写 PNG：

```bash
node scripts/companion-wardrobe/create-companion-imagegen-batch.mjs --source-outfit school-q --slot top --item sailor-collar-navy --part-role base --item-style "navy sailor blouse" --palette "navy, cream" --material cotton --template-reference study-companion-v2 --batch-id 2026-07-03-top-sailor-collar-v001
```

## 路径安全

`sourceOutfit`、`slot`、`item`、`partRole` 必须是稳定的 kebab-case 标识符，或使用 manifest 中已经定义的 slot id。路径片段不得包含 `..`、`/`、`\\`、URL 编码、冒号、远端 URL 或空格；不能写绝对路径。

## 审核边界

`layers-imagegen` 只接收 draft 候选图，用于创意比较、局部参考和人工筛选。即使候选图看起来可用，也不能把它当作 production approved，也不能直接标记 `approvedForMixAndMatch: true`。

正式资产只能在通过自动门禁和人工验收后复制到 `layers-production`，再由 manifest 使用 `sourceMode: production-png`、`approvalStatus: approved` 和 `approvedForMixAndMatch: true` 同时表示可用。

## 禁止事项

- 禁止在拆衣任务中生成整身图、完整人物、合并套装、空衣服、商品图或跨 slot 的单张大图。
- 禁止生成身体、脸、皮肤、手指、背景、投影、题卡 UI、文字、水印、预览边框或棋盘格底。
- 禁止重新设计衣服、重绘衣服、重新生成衣物结构，禁止补画后领口、后袖口、衣服内侧、背面结构或被身体/手/头发遮挡的布料；正面可见像素不能授权补画后背结构。
- 禁止生成额外身体、皮肤、手、腿、头发、下装污染或正面衣服上的后领口/后袖口。
- 禁止裁切、缩放、移动、重采样或导出非 transparent PNG。
- 禁止用 CSS 位移、缩放、旋转、裁切、滤镜、z-index 特例或运行时 canvas 合成来修图。
- 禁止把 `idle` 重命名冒充其他 pose。
