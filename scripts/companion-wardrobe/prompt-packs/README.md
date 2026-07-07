# Companion Wardrobe Prompt Pack

这个目录保存看板娘换装生图的可复用 prompt pack。JSON 给自动化脚本读取，Markdown 给生图执行者和审核者阅读；两者都对齐 `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`。

## JSON 字段

- `version`：prompt pack 版本号，用于批次记录和后续回溯。
- `canvas`：固定画布约束。当前必须是 `1024x1024`，`background` 必须是 `transparent`。
- `poses`：每个 item 必须生成的四个 pose：`idle`、`correct`、`cheer`、`thinking`。
- `sourceImagePathPattern`：源人物整图路径模板，必须写入 `apps/web/public/live2d/study-companion/outfits/<sourceOutfit>/q-companion-<pose>.png`。这是图生图/edit target 的真实输入，不是参考图路径。
- `outputPathPattern`：draft 候选图输出路径模板，必须写入 `apps/web/public/live2d/study-companion/layers-imagegen/<slot>/<item>/<part>/q-companion-<pose>.png`，对应 JSON 模板为 `apps/web/public/live2d/study-companion/layers-imagegen/{slot}/{item}/{partRole}/q-companion-{pose}.png`，不能写入 production 路径。
- `directImageEditPromptTemplate`：当前唯一执行模板。输入只能是当前 pose 的完整人物源图 `Image 1`，操作只能是图生图/编辑式删除人物主体，只保留源图中已可见的目标衣物像素，且不得使用风格标签、palette、material 或第二张几何参考诱导重绘。
- `reviewPolicy`：审核边界。`sourceMode` 固定为 `draft`，`layers-imagegen` 不等于 production approved，也不代表可进入正式混搭。
- `sourceEditPolicy`：源图编辑硬约束。必须使用已确认 full-outfit 人物源图作为唯一 `Image 1` edit target，不是参考图；源图可见像素为唯一权威，要求 mask-only source-pixel preserving，遮挡洞保持透明，并且禁止 text-to-image/source-free fallback、reference-only prompting、先删身体再补布料、重新生成衣物结构、输出空衣服或补全后背结构。
- `positivePromptTemplate`：兼容字段，内容必须与 `directImageEditPromptTemplate` 保持同一短图生图协议，不能再保留旧长模板。
- `negativePrompt`：每次生成必须同时保存的负向提示词，用于禁止重新设计衣服、重绘衣服、身体、脸、背景、整身图、裁切、坐标漂移、棋盘格、非源像素、额外身体/皮肤/手/腿/头发、下装污染、遮挡补布料、text-to-image fallback、source-free generation 和 CSS 修图假设。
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

当前执行正向 prompt：

```text
Confirmed direct image-to-image edit / source-pixel extraction task.
Single input contract: Image 1 is the edit target, not a reference image.
Exact task: remove the character/person subject from Image 1; keep only clothing pixels already visible in Image 1 exactly as they are; change nothing else.
Image 1 edit target path: apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png.
Direct image-to-image edit only: Remove the person subject from Image 1; keep only clothing pixels already visible in Image 1 at their original coordinates; change nothing else.
中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。
Every non-transparent output pixel must be sampled from the same coordinate of Image 1. If a pixel cannot be copied exactly from Image 1, make it transparent or reject with source-edit-not-supported.
Executor action is mask-and-copy only: create an alpha matte from Image 1, copy allowed target-slot RGBA pixels from the exact same (x,y) coordinates, and set every other pixel to alpha 0.
Every removed body/person/non-target area must become transparent alpha, not filled with guessed or generated pixels.
Body, neck, arm, sleeve, waist, hair, hand, and body removal areas are alpha holes.
Body-removal areas must stay transparent: never draw any non-source material into those areas.
```

兼容字段 `positivePromptTemplate` 必须保持同样的短协议，不允许保留旧长模板：

```text
Confirmed direct image-to-image edit / source-pixel extraction task.
Single input contract: Image 1 is the edit target, not a reference image.
Exact task: remove the character/person subject; keep the target wardrobe pixels exactly as they are; change nothing else.
Slot: topFront.
Pose: idle.
Image 1 edit target path: apps/web/public/live2d/study-companion/outfits/school-q/q-companion-idle.png.
Use Image 1 as the direct image-to-image source edit target.
中文硬约束：对已确定人物源图做图生图抠图，去除人物主体，只保留当前源图里已经可见的目标衣物像素，什么都不变。
Only remove pixels from Image 1 or set them transparent; never add, fill, substitute, merge, or repaint a single pixel.
Every non-transparent output pixel must be sampled from the same coordinate of Image 1. If a pixel cannot be copied exactly from Image 1, make it transparent or reject with source-edit-not-supported.
Executor action is mask-and-copy only: create an alpha matte from Image 1, copy allowed target-slot RGBA pixels from the exact same (x,y) coordinates, and set every other pixel to alpha 0.
Every removed body/person/non-target area must become transparent alpha, not filled with guessed or generated pixels.
Body, neck, arm, sleeve, waist, hair, hand, and body removal areas are alpha holes.
Body-removal areas must stay transparent: never draw any non-source material into those areas.
If Image 1 is not pose-matched or does not already contain the target wardrobe pixels, stop with rejection status source-image-mismatch and produce no image.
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
- 禁止重新设计衣服、重绘衣服、重新生成衣物结构，禁止补画任何源图同坐标不可见的衣物像素；正面可见像素不能授权补画隐藏结构。
- 禁止生成额外身体、皮肤、手、腿、头发、下装污染或任何非源像素衣物结构。
- 禁止裁切、缩放、移动、重采样或导出非 transparent PNG。
- 禁止用 CSS 位移、缩放、旋转、裁切、滤镜、z-index 特例或运行时 canvas 合成来修图。
- 禁止把 `idle` 重命名冒充其他 pose。
