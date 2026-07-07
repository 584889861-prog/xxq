# Outfits 动作母源重生计划

日期：2026-07-03

## 目标

以 `apps/web/public/live2d/study-companion/outfits/**/q-companion-<pose>.png` 作为每套形象的动作、服装纹理、表情气质和材质母源，重做不呆板的四姿态换装资产。目标风格是灵动、可爱、俏皮的非性化 Q 版学习伙伴；不同套装应有符合服装设定的动作差异，而不是同一站姿换颜色。

## 安全边界

- 不生成裸、无衣、内衣态、透明人体、皮肤细节人体或脱衣后身体补全。
- “人体框架补充”只能是 `neutral opaque base`、`opaque bodysuit reference` 或已有 `base/q-companion-base-<pose>.png` 的安全姿态框架。
- `base/q-companion-base-<pose>.png` 和 `wardrobe-manifest.templateAnchors` 是唯一几何权威。
- `outfits/**` 与 PS 剥离图只作为 texture/style/garment-construction/action-intent reference，不作为 body geometry 或 anchor authority。

## 动作矩阵

| pose | 动作目标 | 服装跟随要求 |
| --- | --- | --- |
| `idle` | 轻微侧身、小幅摆手、眨眼感、自然重心变化 | 袖口、裙摆、发饰有轻微方向变化 |
| `correct` | 轻快肯定动作、小拳头、点头、开心前倾 | 上衣肩线和袖子跟随手臂，裙摆不穿帮 |
| `cheer` | 高举、跳跃感、元气庆祝 | 袖子、背包肩带、裙摆、帽子和发饰必须跟随动作 |
| `thinking` | 歪头、托腮、小步内扣、认真思考感 | 领口、袖口、下装重心随身体倾斜调整 |

## 执行管线

1. 读取 `docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json`，确定每个 item 的 full outfit source、现有拆层、base pose 和 anchors。
2. 用本机 Photoshop 剥离 full outfit 中的衣物、饰品、纹理、边缘和遮挡参考，输出 reference-only 切片、mask、overlay 和 PSD 审图证据。
3. 生成或组装 imagegen request package：输入 full outfit、PS extraction reference、safe base pose、anchors、fit mask、PS overlay rejection evidence。
4. 生图输出只允许写 draft：`apps/web/public/live2d/study-companion/layers-imagegen/<slot>/<item>/<partRole>/q-companion-<pose>.png`。
5. 对 draft 跑 alpha/canvas/fit/visual review。通过前不得复制到 `layers-production`，不得改 manifest approved。
6. 任一候选出现呆板复用姿势、衣物不跟随动作、带身体/皮肤、整身合成、PS/CSS 位移假修复，立即 `rejected-regenerate`。

## 生成请求硬规格

- 画布：`1024x1024`
- 格式：transparent PNG, RGBA, sRGB
- 坐标：full canvas, no trim, no crop, no resize, no coordinate shift
- 输出：isolated wardrobe layer only
- 禁止：body、face、skin、background、shadow、watermark、UI、full outfit、base body、CSS repair assumption
- 必带 reference roles：`pose-template-base-art`、`full-outfit-texture-style-reference`、`current-draft-layer-style-reference`、`photoshop-overlay-rejection-evidence`

## 验收命令

```powershell
node --check scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs
node --check scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs
node --test scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.test.mjs scripts/companion-wardrobe/create-companion-regeneration-request-package.test.mjs
node scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs
node scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs
git diff --check -- docs/superpowers/audits/companion-dressup-outfit-action-regeneration-plan.md docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json docs/superpowers/audits/imagegen-request-packages scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs
```
