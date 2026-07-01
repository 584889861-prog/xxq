# Companion Wardrobe Imagegen Batch Spec

## Goal

Replace the provisional script-drawn wardrobe layers with image-generation-derived transparent PNG layers that align to the existing companion base persona.

The generated assets must be staged under:

`apps/web/public/live2d/study-companion/layers-imagegen`

The existing `layers-canonical` assets stay untouched until the generated set passes validation.

## Canonical Canvas

- Canvas: `1024 x 1024`
- Poses: `idle`, `correct`, `cheer`, `thinking`
- Filenames:
  - `idle`: `q-companion-idle.png`
  - `correct`: `q-companion-correct.png`
  - `cheer`: `q-companion-cheer.png`
  - `thinking`: `q-companion-thinking.png`
- Reference base images:
  - `apps/web/public/live2d/study-companion/base/q-companion-base-idle.png`
  - `apps/web/public/live2d/study-companion/base/q-companion-base-correct.png`
  - `apps/web/public/live2d/study-companion/base/q-companion-base-cheer.png`
  - `apps/web/public/live2d/study-companion/base/q-companion-base-thinking.png`

## Imagegen Requirements

- Use image generation or image edit capability, not procedural drawing, CSS, SVG, or deterministic shape painting.
- Generate opaque clothing/accessory subject on a flat chroma-key background first, then remove the background locally to produce alpha PNG.
- Keep the original companion pose, proportions, and Q-version anime style.
- Output only the clothing/accessory layer on the full 1024 canvas.
- Do not include face, hair, skin, body, desk, chair, speech bubble, UI, text, watermark, or shadow.
- Preserve enough transparent padding so every layer can be composited at `(0, 0)` over the matching base pose.
- After chroma-key removal, corners must be transparent and every file must keep `1024 x 1024`.

## Batch Split

Total assets: `43 items x 4 poses = 172 PNGs`.

### Agent 1: Tops

Directory: `layers-imagegen/top`

Items: `8 x 4 = 32 PNGs`

- `pink-sailor`: 粉白水手
- `school-q`: 校园 Q 版
- `retro-garden`: 复古园游会
- `rabbit-sleepwear`: 兔耳睡衣
- `retro-gym-sport`: 复古运动服
- `cat-chef`: 猫耳厨娘
- `hoodie-backpack`: 卫衣书包
- `white-lolita`: 白色洛丽塔

### Agent 2: Bottoms

Directory: `layers-imagegen/bottom`

Items: `8 x 4 = 32 PNGs`

- `navy-pleated-skirt`: 藏蓝百褶裙
- `pink-skirt`: 粉色短裙
- `plaid-skirt`: 格纹短裙
- `navy-dress`: 深蓝连衣裙
- `rabbit-shorts`: 粉色睡裤
- `sport-buruma`: 复古运动短裤
- `chef-apron-skirt`: 厨娘围裙裙
- `frilled-skirt`: 荷叶边裙

### Agent 3: Legwear And Neckwear

Directories: `layers-imagegen/legwear`, `layers-imagegen/necklace`, `layers-imagegen/jewelry`

Items: `11 x 4 = 44 PNGs`

- `white-loose-socks`: 白色堆堆袜
- `dark-tights-white-socks`: 深色裤袜叠白袜
- `white-short-socks`: 白色短袜
- `white-sport-socks`: 白色运动袜
- `yellow-mismatched-socks`: 黄白错落袜
- `red-socks`: 红色短袜
- `white-pantyhose`: 白色连裤袜
- `black-choker`: 黑色颈圈
- `soft-choker`: 软绒颈饰
- `frilled-choker`: 荷叶颈饰
- `tiny-bracelet`: 细手链

### Agent 4: Shoes And Hand Accessories

Directories: `layers-imagegen/shoes`, `layers-imagegen/accessory`

Items: `9 x 4 = 36 PNGs`

- `pink-sneakers`: 粉色球鞋
- `loafers`: 棕色乐福鞋
- `pink-slippers`: 粉白拖鞋
- `uwabaki`: 白色室内鞋
- `brown-boots`: 棕色短靴
- `yellow-flats`: 黄色圆头鞋
- `black-mary-janes`: 黑色圆头鞋
- `school-bag`: 书包
- `oven-mitt`: 隔热手套

### Agent 5: Headwear And Hair Accessories

Directories: `layers-imagegen/headwear`, `layers-imagegen/hairAccessory`

Items: `7 x 4 = 28 PNGs`

- `yellow-cloche`: 黄色圆帽
- `rabbit-hood`: 兔耳兜帽
- `chef-hat`: 厨娘帽
- `frilled-headband`: 荷叶边发箍
- `red-side-bow`: 红色侧蝴蝶结
- `scrunchie`: 粉色发圈
- `hair-flower`: 小花发饰

## Acceptance Checks

- Exactly `172` PNG files exist under `layers-imagegen`.
- Every expected item has all four pose filenames.
- Every PNG is `1024 x 1024`.
- Every PNG has alpha.
- All four corners are transparent.
- A sampled composite over the matching base pose shows the generated layer attached to the correct body region.
- Runtime layer CSS remains `pointer-events: none`.
