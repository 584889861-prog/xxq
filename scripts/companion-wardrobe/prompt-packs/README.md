# Companion Wardrobe Prompt Pack

这个目录保存看板娘换装生图的可复用 prompt pack。JSON 给自动化脚本读取，Markdown 给生图执行者和审核者阅读；两者都对齐 `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`。

## JSON 字段

- `version`：prompt pack 版本号，用于批次记录和后续回溯。
- `canvas`：固定画布约束。当前必须是 `1024x1024`，`background` 必须是 `transparent`。
- `poses`：每个 item 必须生成的四个 pose：`idle`、`correct`、`cheer`、`thinking`。
- `outputPathPattern`：draft 候选图输出路径模板，必须写入 `apps/web/public/live2d/study-companion/layers-imagegen/<slot>/<item>/<part>/q-companion-<pose>.png`，对应 JSON 模板为 `apps/web/public/live2d/study-companion/layers-imagegen/{slot}/{item}/{partRole}/q-companion-{pose}.png`，不能写入 production 路径。
- `reviewPolicy`：审核边界。`sourceMode` 固定为 `draft`，`layers-imagegen` 不等于 production approved，也不代表可进入正式混搭。
- `positivePromptTemplate`：正向提示词模板。调用时替换 `{slot}`、`{itemStyle}`、`{partRole}`、`{pose}`、`{palette}`、`{material}`、`{templateReference}`，并保持 isolated layer、transparent、full canvas、same template alignment、no body/face/background 等硬约束。
- `negativePrompt`：每次生成必须同时保存的负向提示词，用于禁止身体、脸、背景、整身图、裁切、坐标漂移、棋盘格和 CSS 修图假设。
- `slots`：按 slot 描述用户分组、允许的 `partRoles`、prompt 关注点和必须避开的区域。生成时先选 slot，再选该 slot 内的 part role。

## 完整生成样例

输入变量：

```json
{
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
Create an isolated layer for the requested study companion wardrobe asset.
Slot: topFront.
Item style: navy sailor collar front overlay with cream trim and a small red ribbon.
Part role: collar.
Pose: idle.
Palette: navy blue main fabric, cream trim, muted red ribbon, no neon colors.
Material: matte cotton collar with soft satin ribbon.
Use the provided same character template reference: study-companion-v2/2026-07-03/idle sha256:<template-reference-hash>.
The output must be a transparent PNG layer on the full canvas, exactly 1024x1024, with no trim, no crop, no resize, and no coordinate shift.
Preserve the same template alignment, same pose, same scale, same camera, same perspective, same anchor points, and same style guide as the template reference.
Generate only the isolated topFront collar pixels that belong inside the slot fit mask.
Keep all non-target regions fully transparent, including transparent gaps where body, face, hands, skin, other wardrobe slots, or base character pixels should remain visible.
Do not include body, face, skin, background, cast shadow, text, watermark, preview frame, merged outfit pixels, or any full character silhouette; no body/face/background.
Preserve clean alpha edges, production-ready line quality, consistent lighting, and Web layered mix-and-match compatibility.
```

负向 prompt 使用 JSON 中的 `negativePrompt` 原文，不在批次里删减。

## 批次脚本

可用 `scripts/companion-wardrobe/create-companion-imagegen-batch.mjs` 将本 prompt pack 展开为生图批次 JSON。脚本默认读取 `companion-wardrobe-prompts.json`，只向 stdout 输出 batch config/prompt，不写 PNG：

```bash
node scripts/companion-wardrobe/create-companion-imagegen-batch.mjs --slot top --item sailor-collar-navy --part-role base --item-style "navy sailor blouse" --palette "navy, cream" --material cotton --template-reference study-companion-v2 --batch-id 2026-07-03-top-sailor-collar-v001
```

## 路径安全

`slot`、`item`、`partRole` 必须是稳定的 kebab-case 标识符，或使用 manifest 中已经定义的 slot id。路径片段不得包含 `..`、`/`、`\\`、URL 编码、冒号、远端 URL 或空格；不能写绝对路径。

## 审核边界

`layers-imagegen` 只接收 draft 候选图，用于创意比较、局部参考和人工筛选。即使候选图看起来可用，也不能把它当作 production approved，也不能直接标记 `approvedForMixAndMatch: true`。

正式资产只能在通过自动门禁和人工验收后复制到 `layers-production`，再由 manifest 使用 `sourceMode: production-png`、`approvalStatus: approved` 和 `approvedForMixAndMatch: true` 同时表示可用。

## 禁止事项

- 禁止生成整身图、完整人物、合并套装或跨 slot 的单张大图。
- 禁止生成身体、脸、皮肤、手指、背景、投影、题卡 UI、文字、水印、预览边框或棋盘格底。
- 禁止裁切、缩放、移动、重采样或导出非 transparent PNG。
- 禁止用 CSS 位移、缩放、旋转、裁切、滤镜、z-index 特例或运行时 canvas 合成来修图。
- 禁止把 `idle` 重命名冒充其他 pose。
