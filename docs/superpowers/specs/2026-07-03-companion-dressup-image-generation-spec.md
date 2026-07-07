# 看板娘换装生图生产规格

日期：2026-07-03

## 目标和非目标

目标：

- 生成可进入 Web 分层生产流水线的候选图，不直接 approved。
- 为生图、美术清修、资产自动化和人工验收提供同一套画布、命名、prompt、mask、seam 和 manifest 接入契约。
- 让每个候选图都能在统一角色母版上按 slot、part、pose 独立评估，避免混搭质量依赖前端偏移或局部 z-index 特例。
- 保留可追溯生产记录，包含 batch id、prompt、负向词、模型配置、seed、template reference hash、reference image hash、输出 PNG hash 和验收结论。

非目标：

- 不生成整身穿搭替代分层。
- 不生成带身体、脸、背景、阴影、文字水印的衣物层。
- 不生成覆盖多个 slot 的合并套装图，连衣裙、背包、披肩等跨遮挡单品也必须拆成明确 part。
- 不把 `layers-imagegen` 草稿资源提升为正式 Web 混搭资源。
- 不处理 Cubism ArtMesh、物理参数、模型动作或运行时集成。

## 画布和导出硬规格

- 画布尺寸固定为 `1024x1024`。
- 背景必须为 `transparent background`。
- 坐标必须保留 `full canvas coordinates, no trim, no crop, no resize after export`。
- 导出格式必须为 `PNG RGBA`。
- 色彩空间必须为 `sRGB`；不得使用 CMYK、Display P3、未标记广色域或会导致浏览器色偏的配置。导出时优先嵌入 sRGB ICC 或写入可复核的色彩空间元数据。
- PNG 必须保留真实 alpha 通道，不得用白底、灰底、棋盘格、纯色 key 背景或 CSS `mix-blend-mode` 假装透明。
- 四角全透明是硬门禁：左上、右上、左下、右下各 `16x16` 采样区的 alpha 最大值必须为 `0`，四个角点像素 alpha 也必须为 `0`。
- 每个 item 必须覆盖四姿态：`idle`、`correct`、`cheer`、`thinking`。
- 每个 PNG 的透明像素、非透明 bbox、mask 命中、seam 间隙和 hash 都必须可由自动脚本复核。
- 导出后不得再缩放、裁切、移动画布、重采样或重新压缩成丢失 alpha 信息的格式。

统一产物指标必须随 PNG 写入 audit JSON 或等价结构化记录：

```json
{
  "path": "apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-<pose>.png",
  "sha256": "sha256:<png-content-hash>",
  "width": 1024,
  "height": 1024,
  "colorSpace": "sRGB",
  "pngMode": "RGBA",
  "hasAlpha": true,
  "cornerAlphaMax": 0,
  "visibleAlphaPixelCount": 0,
  "alphaCoverage": 0,
  "opaqueBBox": { "x": 0, "y": 0, "width": 0, "height": 0 },
  "allowedBBox": { "x": 0, "y": 0, "width": 0, "height": 0 },
  "bboxWithinAllowedRange": true,
  "templateAnchorHits": {
    "templateAnchors.<anchorId>": {
      "required": true,
      "hit": true,
      "distancePx": 0
    }
  }
}
```

指标规则：

- `sha256` 对最终 PNG 原始字节计算；只要 PNG 字节变化，就必须重新计算并重新验收。
- `visibleAlphaPixelCount` 统计 alpha `> 0` 的像素数；`alphaCoverage` 为该数量除以 `1024 * 1024`。
- `opaqueBBox` 是 alpha `> 0` 像素的最小外接矩形，使用整数像素坐标，按 `{x, y, width, height}` 保存。
- `allowedBBox` 来自 manifest 当前 slot、part、pose 的允许范围；`bboxWithinAllowedRange` 不得通过 CSS 裁切、overflow hidden 或运行时 clip-path 变成 true。
- `templateAnchorHits` 必须引用 manifest 的 `templateAnchors`，每个 required anchor 都要记录命中情况和像素距离。

正式生产文件路径模板：

```text
apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-<pose>.png
```

路径模式示例：

```text
apps/web/public/live2d/study-companion/layers-production/top/sailor-collar/front/q-companion-idle.png
apps/web/public/live2d/study-companion/layers-production/top/sailor-collar/front/q-companion-correct.png
apps/web/public/live2d/study-companion/layers-production/top/sailor-collar/front/q-companion-cheer.png
apps/web/public/live2d/study-companion/layers-production/top/sailor-collar/front/q-companion-thinking.png
```

草稿路径与正式路径分离：

- `layers-imagegen` 只能用于 `sourceMode: draft`，用途是创意候选、风格比较、局部参考和人工筛选。
- `layers-production` 只能用于 `sourceMode: production-png`，用途是通过自动与人工门禁后的正式 Web 分层 PNG。
- `layers-imagegen` 中的 PNG 即使视觉上可用，也不得直接写成 `approved` 或 `approvedForMixAndMatch: true`。
- `layers-production` 下不得放置未完成的 prompt 草图、参考截图、带底图合成预览或审稿拼图。

命名规则：

- `<slot>` 使用 manifest slot id，例如 `top`、`hairFront`、`accessoryBack`。
- `<item>` 使用稳定 kebab-case id，例如 `sailor-collar`、`pleated-skirt-navy`。
- `<part>` 使用稳定 part role，例如 `front`、`back`、`overlay`、`strap-front`。
- `<pose>` 只能是 `idle`、`correct`、`cheer`、`thinking`。
- PNG 文件名固定为 `q-companion-<pose>.png`，不得加入版本号、中文、空格、随机串或审核备注。
- 同一 item 的四姿态文件名只允许 `<pose>` 不同；slot、item、part 的路径段必须完全一致。
- 同一 PNG 的 `sha256` 必须写入 manifest 的 `contentHash` 或关联 audit 文件；manifest 中的 hash 与文件实算 hash 不一致时，该资源按未验收处理。

## 统一母版约束

- 所有候选图必须基于同一角色母版和同一姿态参考生成。四姿态参考必须来自同一 `templateId`、`templateVersion`、`baseArtVersion` 和 `templateReference`。
- 生图输入必须包含当前 pose 对应的角色母版参考，但输出只保留当前 slot 或 part 的衣物、发型或配饰像素。
- 每个 slot 的衣物只能覆盖自己的 `fitMask`，不能带身体皮肤、脸、头发等非本 slot 内容。需要与皮肤区域接触的项，例如项链、袜口、鞋口，只允许出现该物件像素，不能用皮肤色补洞。
- 每个 PNG 必须保留全画布坐标，与母版 `1024x1024` 像素对齐；左上角、角色中心线、脚底线、头顶线和手腕线不得漂移。
- 每个 part 必须声明 `anchorSetId`、`templateAnchors`、`fitMaskId`、`forbiddenMaskIds` 和 `seamIds`。没有 mask 或缺少 required `templateAnchors` 的候选图只能停留在 draft。

## 四姿态独立生成和 templateAnchors

四姿态是生产资产集合，不是单张图的 CSS 状态：

- `idle`、`correct`、`cheer`、`thinking` 必须分别使用对应 pose 的母版参考独立生成。不得把 `idle` 复制、旋转、缩放、扭曲或局部擦改成其他姿态。
- 每个 pose 的 prompt 必须显式写入 `Pose: <pose>`、对应 `templateReference`、对应 `templateAnchors` 和当前 part 的 `fitMaskId`。
- manifest 中每个 part 必须给出当前 pose 的 required `templateAnchors`。上衣至少覆盖肩颈、袖口、腰线相关锚点；下装至少覆盖腰线和下摆相关锚点；袜子至少覆盖袜口、脚踝和鞋口相关锚点；鞋至少覆盖鞋口、脚跟和脚尖相关锚点；发型和配饰按实际挂点声明。
- 生图输出必须贴合 required `templateAnchors`：锚点附近的物件边缘或覆盖区域与母版锚点距离建议不超过 `2px`，自动验收允许的最大距离不得超过 `4px`，超过即视为锚点缺失。
- `templateAnchorHits` 必须按 pose 单独记录，不能用同一组坐标覆盖四姿态。姿态变化导致的手腕、脚踝、发饰、裙摆、手持物位置差异必须由当前 pose 的 anchors 表达。
- 四姿态的一致性检查以 item 身份为准：颜色、材质、线条粗细、装饰数量和造型特征必须一致；只允许因 pose 透视和遮挡关系产生的可见范围变化。
- 任一 pose 出现模板中心线、头顶线、脚底线、手腕线或 required anchor 明显漂移时，当前 pose 候选失败；如果同一 item 多个 pose 漂移，该 item 整组回到重生队列。

贴合点必须在母版中冻结并在生产记录中引用：

- 肩颈：上衣领口、披肩、项链、围巾不得遮住下巴、脸颊或头发前片；领口 seam 与颈部切线间隙建议不超过 `2px`。
- 腰线：上衣下摆、裙腰、裤腰、腰带必须对齐 `waist-seam`；跨上衣和下装的搭配不得露出非设计性的透明断层。
- 手腕：袖口、手套、手持配饰必须对齐 `wrist-seam`；不能把手指、手掌或皮肤作为图层的一部分输出。
- 脚踝：袜子、裤脚、长靴筒口必须对齐 `ankle-seam`；腿部皮肤不得被画入袜子或鞋层。
- 鞋口：鞋面、鞋帮、鞋带和袜口的遮挡关系必须对齐 `shoe-opening-seam`；鞋层不得包含脚踝皮肤。
- 帽发：帽子、发饰、刘海、后发必须对齐 `hat-hair-seam` 和 `hair-front`、`hair-back` 遮挡 mask；帽子不能自带额外头发，发饰不能抹掉刘海边缘。

## 生产分组生图边界

本节使用用户可理解的六个生产分组描述生图边界；manifest 仍可拆成更细 slot，例如 `hairBack`、`hairFront`、`topFront`、`legwear`、`accessoryFront`。

| 生产分组 | 对应 manifest slot | 可见范围 | 必须覆盖的锚点 | 禁止画入区域 |
| --- | --- | --- | --- | --- |
| `hair` | `hairBack`、`hair`、`hairFront` | 仅发丝、发束、刘海、后发、侧发和发尾；可见范围必须落在发型 fitMask 内，允许随 pose 产生头部角度对应的边缘变化 | `head-crown`、`hairline-front`、`temple-left`、`temple-right`、`nape`，以及 manifest 为当前 part 标记的发尾或帽发锚点 | 人物皮肤、脸、头部底图、耳朵皮肤、脖子、手、腿、衣物纹理、背景 |
| `top` | `topBack`、`top`、`topFront` | 仅上衣本体、袖子、领口、前襟、下摆、披肩或外套对应 part；可见范围从肩颈到腰线、从袖山到袖口，不得越过下装和手部 forbiddenMask | `neckline-left`、`neckline-right`、`shoulder-left`、`shoulder-right`、`waist-seam-left`、`waist-seam-right`，有袖时还必须覆盖 `wrist-left`、`wrist-right` | 人物皮肤、头、脸、手、腿、下装主体、鞋袜、背景 |
| `bottom` | `bottom` | 仅裙子、裤子、短裤、裙摆、裤脚等下装像素；可见范围从腰线到下摆或裤脚，必须保留腿部与鞋袜应透明的洞 | `waist-seam-left`、`waist-seam-right`、`hip-left`、`hip-right`、`hem-left`、`hem-right`，裤装还必须覆盖裤脚或脚踝相关锚点 | 人物皮肤、上衣领口、手、腿部皮肤、袜子、鞋、背景 |
| `socks` | `legwear` | 仅袜子、袜口、罗纹、袜面图案、袜跟或袜尖被鞋口允许露出的部分；可见范围必须在腿部 legwear fitMask 内并在鞋层之下 | `sock-cuff-left`、`sock-cuff-right`、`ankle-left`、`ankle-right`、`shoe-opening-left`、`shoe-opening-right` | 人物皮肤、腿部底图、鞋面、鞋带、裙摆外皮肤、手、头、背景 |
| `shoes` | `shoes` | 仅鞋体、鞋口、鞋头、鞋跟、鞋底、鞋扣、鞋带和靴筒；可见范围必须在脚部和靴筒 fitMask 内，不得画地面投影 | `shoe-opening-left`、`shoe-opening-right`、`toe-left`、`toe-right`、`heel-left`、`heel-right` | 人物皮肤、脚踝皮肤、腿部底图、袜口以上区域、手、头、地面阴影、背景 |
| `accessory` | `headwear`、`hairAccessory`、`necklace`、`jewelry`、`accessoryBack`、`accessoryFront` | 仅当前配饰实体。头饰只在帽发挂点附近；项链只在颈饰 fitMask；手持物只在物件 silhouette；背包和肩带按前后 part 拆分 | 按配饰类型覆盖 `hat-hair-seam`、`hair-ornament-anchor`、`necklace-center`、`earring-left`、`earring-right`、`wrist-left`、`wrist-right`、`bag-strap-left`、`bag-strap-right` 或 manifest 指定锚点 | 人物皮肤、头部底图、脸、手、腿、额外头发、衣物重绘、背景、题卡 UI |

分组硬规则：

- 每个 slot 输出都必须只包含当前 slot 或 part 的物件像素；禁止把人物皮肤、头、手、腿作为“遮挡补丁”画入 PNG。
- 可见范围不等于可随意扩大 bbox。bbox 必须由 manifest 当前 pose 的 `allowedBBox`、`fitMask` 和 `templateAnchors` 共同限制。
- 如果某件单品天然跨分组，例如连衣裙、披肩背包、带袖手套或高靴，必须拆为多个 part 并分别接受对应分组门禁。

## slot 与 part 生图矩阵

drawOrder band 是生产约束，不是前端 CSS 特例。具体数值最终由 manifest 固化；候选图必须落在所属 band 内。

| slot | 用户分组 | part 建议 | drawOrder band | 必须避开的区域 | 推荐 prompt 关注点 |
| --- | --- | --- | --- | --- | --- |
| `hairBack` | 发型 | `back`、`tail-back`、`side-back` | `100-149` | 脸、颈部皮肤、上衣纹理、背景 | 后发轮廓、发尾层次、肩后遮挡、四姿态发量一致 |
| `hair` | 发型 | `base`、`side` | `800-829` | 眼睛、嘴、脸部阴影、帽子内侧 | 发型主体体积、发际线对齐、耳侧留白、与发饰兼容 |
| `hairFront` | 发型 | `front`、`bangs`、`side-front` | `830-859` | 眼睛高光、眉毛表情、脸部肤色填充 | 刘海边缘、脸框线、透明发丝边缘、表情无遮挡 |
| `topBack` | 上衣 | `back`、`cape-back`、`hood-back` | `300-349` | 后发主轮廓、身体外轮廓外侧、背景 | 后片、兜帽背面、披肩背面、肩线和背包前后关系 |
| `top` | 上衣 | `base`、`sleeve-left`、`sleeve-right`、`hem` | `600-649` | 脸、手、下装外轮廓外侧、腿部皮肤 | 领口、袖口、胸前纹理、腰线、身体透视保持一致 |
| `topFront` | 上衣 | `front`、`collar`、`ribbon`、`jacket-front` | `650-699` | 下巴、手掌、前发、首饰主体 | 领结、前襟、扣子、飘带、与项链和手部前层的遮挡 |
| `bottom` | 下装 | `base`、`skirt-front`、`skirt-back-visible`、`pants` | `500-549` | 上衣领口、脚部鞋面、背景、手部皮肤 | 裙腰、裤腰、裙摆弧线、膝盖区域体积、坐标对齐 |
| `legwear` | 袜子 | `base`、`left-leg`、`right-leg`、`cuff` | `400-449` | 鞋面、鞋带、裙摆上缘以外皮肤、背景 | 袜口、膝下长度、左右腿一致、脚踝 seam 和鞋口遮挡 |
| `shoes` | 鞋 | `base`、`left-shoe`、`right-shoe`、`sole` | `450-499` | 袜子上缘以上区域、腿部皮肤、地面阴影 | 鞋口、鞋头、鞋底厚度、左右脚落点、四姿态脚部对齐 |
| `headwear` | 配饰 | `base`、`brim`、`crown`、`veil` | `860-889` | 脸、眉眼、发型主体以外区域、背景 | 帽檐、头顶锚点、帽发接触线、透明内缘、发量兼容 |
| `hairAccessory` | 配饰 | `clip`、`bow`、`pin`、`flower` | `890-919` | 脸、眼睛、独立发丝以外区域、背景 | 发夹锚点、蝴蝶结方向、局部小物清晰度、与刘海贴合 |
| `necklace` | 配饰 | `chain`、`pendant`、`choker` | `700-729` | 脸、衣领外大面积区域、皮肤填充、背景 | 颈部弧线、吊坠中心、领口冲突、细线 alpha 清晰 |
| `jewelry` | 配饰 | `earring-left`、`earring-right`、`bracelet`、`ring` | `730-759` | 耳朵皮肤、手指皮肤、头发大面积区域 | 耳饰挂点、手镯腕线、金属高光、微小像素边缘 |
| `accessoryBack` | 配饰 | `bag-back`、`wing-back`、`tail-back`、`prop-back` | `150-199` | 身体前侧、脸、手、背景 | 背包后片、翅膀背层、肩带后段、角色后方透视 |
| `accessoryFront` | 配饰 | `bag-front`、`strap-front`、`held-prop`、`prop-front` | `920-949` | 脸部表情、题卡 UI、非接触皮肤、背景 | 手持物前层、肩带前段、包盖、与袖口和手部的遮挡 |

## 通用正向提示词模板

英文主模板：

```text
Confirmed source-image extraction / image-to-image edit / source-pixel preserving task.
Single input contract: Image 1 is the edit target, not a reference image; do not create a new garment from the prompt.
Exact task: remove the character/person subject; keep the target wardrobe pixels exactly as they are; change nothing else.
Use the confirmed full-character source image for this exact pose as the edit target.
Slot: {slot}.
Item style: {itemStyle}.
Part role: {partRole}.
Pose: {pose}.
Palette: {palette}.
Material: {material}.
Use the provided same character template reference only as a geometry check: {templateReference}.
Delete or hide the character subject and every non-target slot from the edit target; keep only the current {slot} {partRole} clothing/accessory source pixels.
The output must be a full-canvas 1024x1024 transparent PNG RGBA layer, with no trim, no crop, no resize, no coordinate shift, and no post-export resampling.
Preserve the source pixels exactly: clothing/accessory texture, silhouette, folds, perspective, occlusion boundary, alpha edge, position, and canvas coordinates must remain unchanged.
Do not regenerate, redesign, redraw, inpaint, complete, expand, smooth, recolor, reinterpret, or invent any clothing structure.
Any holes left after removing body, skin, hair, hands, legs, other wardrobe slots, or the background must remain transparent alpha.
Every removed body/person/non-target area must become transparent alpha, not filled with garment backside, collar backs, sleeve interiors, or guessed fabric.
If the source image is not pose-matched, does not already contain the requested visible pixels, or the editor cannot preserve source pixels in place, stop with a rejection status and produce no replacement clothing.
```

变量要求：

- `{slot}`：manifest slot id。
- `{itemStyle}`：单品风格，例如 `navy sailor collar blouse with cream trim`。
- `{partRole}`：part 角色，例如 `front collar overlay`、`left shoe base`。
- `{pose}`：`idle`、`correct`、`cheer`、`thinking`。
- `{palette}`：主色、辅色、金属色和禁用色。
- `{material}`：棉布、针织、皮革、缎带、金属、透明薄纱等材质。
- `{templateReference}`：母版引用 id、姿态参考文件 hash 或可追踪 reference bundle id。

## 分 slot 通用正向提示词模板

每个 slot 的正向提示词都必须从通用主模板派生，并补充可见范围、required `templateAnchors`、forbidden 区域和当前 pose。以下模板中的 `{requiredTemplateAnchors}` 必须替换为 manifest 当前 pose 的锚点列表，不能留空。

### hair 通用模板

```text
Extract the source-visible hair pixels from the confirmed full-character Image 1 edit target.
Slot group: hair.
Manifest slot: {slot}.
Part role: {partRole}.
Pose: {pose}.
Hair style: {itemStyle}.
Palette: {palette}.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: {requiredTemplateAnchors}.
Keep only hair pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-hair pixels stay transparent.
Align the hairline, temples, crown, nape, bangs, side locks, and hair tips to the current pose templateAnchors.
Keep the same character scale, camera, line weight, lighting, and pose as the template.
Leave the face, skin, head base, ears, neck, hands, legs, clothing, and background fully transparent.
No body repaint, no face repaint, no skin-colored pixels, no CSS repair assumptions.
```

### top 通用模板

```text
Extract the source-visible upper garment pixels from the confirmed full-character Image 1 edit target.
Slot group: top.
Manifest slot: {slot}.
Part role: {partRole}.
Pose: {pose}.
Item style: {itemStyle}.
Palette: {palette}.
Material: {material}.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: {requiredTemplateAnchors}.
Keep only upper garment pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-top pixels stay transparent.
Align neckline, shoulders, sleeve openings, wrist openings, front placket, and waist hem to the current pose templateAnchors.
Preserve transparent holes where neck skin, hands, fingers, lower garment, legs, or background should remain visible.
Do not include body, face, head, hair, skin, hands, legs, socks, shoes, background, cast shadow, merged outfit pixels, or CSS repair assumptions.
```

黄金占位上衣详细 prompt：

```text
Extract the source-visible production test upper garment pixels from the confirmed full-character Image 1 edit target.
Slot group: top.
Manifest slot: top.
Part role: base.
Pose: {pose}.
Item style: golden placeholder short-sleeve blouse used for garment-fit validation, not a full outfit.
Palette: warm golden yellow fabric #E8B93F, darker golden seam #B8860B, cream trim #FFF1C2, no skin tones, no background colors.
Material: matte cotton twill with clean anime line art, subtle cloth folds, crisp collar and sleeve seams.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: neckline-left, neckline-right, shoulder-left, shoulder-right, waist-seam-left, waist-seam-right, wrist-left, wrist-right.
Keep only blouse base pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-top pixels stay transparent.
The blouse has a small rounded collar, short sleeves ending exactly at the wrist/upper-arm template openings for this pose, a simple front seam, two tiny cream buttons, and a clean waist hem aligned to waist-seam-left and waist-seam-right.
Keep transparent cutouts for the neck, chin clearance, hands, fingers, lower garment, legs, and any forbiddenMask area.
Do not draw the character body, face, head, hair, neck skin, hands, fingers, legs, skirt, socks, shoes, shadows, background, text, watermark, preview frame, or any full outfit elements.
Do not shift, crop, resize, rotate, warp, or reinterpret the pose; follow the current pose templateAnchors exactly.
```

### bottom 通用模板

```text
Extract the source-visible lower garment pixels from the confirmed full-character Image 1 edit target.
Slot group: bottom.
Manifest slot: bottom.
Part role: {partRole}.
Pose: {pose}.
Item style: {itemStyle}.
Palette: {palette}.
Material: {material}.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: {requiredTemplateAnchors}.
Keep only skirt, shorts, or pants pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-bottom pixels stay transparent.
Align waist seam, hip width, hem line, skirt arc, pant legs, and ankle or cuff endpoints to the current pose templateAnchors.
Leave upper garment, skin, hands, legs, socks, shoes, and background fully transparent.
No skin-colored fill, no full outfit, no merged dress layer, no CSS offset or clipping assumptions.
```

### socks 通用模板

```text
Extract the source-visible socks or legwear pixels from the confirmed full-character Image 1 edit target.
Slot group: socks.
Manifest slot: legwear.
Part role: {partRole}.
Pose: {pose}.
Item style: {itemStyle}.
Palette: {palette}.
Material: {material}.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: {requiredTemplateAnchors}.
Keep only sock fabric pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-legwear pixels stay transparent.
Align sock cuffs, ankle seams, heel visibility, and shoe-opening overlap to the current pose templateAnchors.
Keep leg skin, shoes, skirt, shorts, hands, head, and background fully transparent.
Semi-transparent socks may use material alpha, but must not bake skin color into the PNG.
No skin pixels, no shoe pixels, no floor shadow, no CSS repair assumptions.
```

### shoes 通用模板

```text
Extract the source-visible shoes pixels from the confirmed full-character Image 1 edit target.
Slot group: shoes.
Manifest slot: shoes.
Part role: {partRole}.
Pose: {pose}.
Item style: {itemStyle}.
Palette: {palette}.
Material: {material}.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: {requiredTemplateAnchors}.
Keep only shoe pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-shoes pixels stay transparent.
Align shoe openings, toe caps, heels, soles, straps, laces, and boot shafts to the current pose templateAnchors.
Leave ankle skin, leg skin, socks above the shoe opening, hands, head, and background fully transparent.
Draw volume only inside the shoe object; do not draw ground contact shadows or floor reflections.
No skin pixels, no leg repaint, no CSS repair assumptions.
```

### accessory 通用模板

```text
Extract the source-visible accessory pixels from the confirmed full-character Image 1 edit target.
Slot group: accessory.
Manifest slot: {slot}.
Part role: {partRole}.
Pose: {pose}.
Accessory style: {itemStyle}.
Palette: {palette}.
Material: {material}.
Use the provided same character template reference: {templateReference}.
Required templateAnchors: {requiredTemplateAnchors}.
Keep only requested accessory pixels that already exist in Image 1 at the same 1024x1024 canvas coordinates; all removed subject and non-accessory pixels stay transparent.
Align the accessory contact points, straps, clips, pendant center, brim, wrist ring, or held-prop edges to the current pose templateAnchors.
Leave all character skin, head base, face, hands, legs, hair repaint, clothing repaint, UI, and background fully transparent.
If the accessory touches a hand, neck, ear, or hair, draw only the accessory object and preserve transparent gaps around the character body.
No extra body parts, no extra hair, no merged outfit, no CSS repair assumptions.
```

## 通用负向提示词模板

英文负向模板：

```text
no redesigning clothing, no redrawing clothing, no regenerated clothing, no replacement clothing, no completed clothing, no inferred clothing structure, no back neckline, no back collar, no rear collar rim, no back sleeve openings, no rear sleeve rim, no back garment structure, no garment backside, no inner cuff ellipse, no inner collar wall, no underside cloth, no invented occluded fabric, no lower garment contamination, no body, no face, no skin, no background, no text, no watermark, no shadow, no cropped, no resized, no trim, no coordinate shift, no extra body, no extra limbs, no extra skin, no extra hands, no extra legs, no extra hair, no head hair, no pose change, no perspective shift, no merged outfit, no full outfit, no full body character, no mannequin, no duplicate character, no base body, no facial features, no hair unless the slot is hair-related, no hands unless the requested accessory visibly touches the hand, no UI, no frame, no opaque background, no white background, no gray checkerboard, no floor shadow, no cast shadow, no blurry edges, no jagged alpha, no random props, no unrelated accessories, no changed character proportions, no changed camera angle, no hidden reference body pixels, no CSS repair assumptions, no text-to-image fallback, no source-free generation
```

使用规则：

- 负向词必须随每次生成保存到 batch config。
- 如果 slot 是发型，允许 hair 相关像素，但仍禁止脸、皮肤、背景和完整角色。
- 如果 slot 是手持配饰，允许配饰与手部接触的形状，但仍禁止生成手、手指和皮肤像素。
- 如果模型输出带棋盘格、白底、灰底或合成预览边框，该候选直接淘汰。

## 透明和 chroma-key 处理规则

优先要求模型直接输出透明 PNG。只有在生图工具无法直接稳定输出 alpha、且当前批次记录明确标记为 `alphaExtractionRequired: true` 时，才允许把 chroma-key 作为离线中间步骤；最终进入验收的仍必须是 `1024x1024`、sRGB、PNG RGBA、四角全透明的文件。

chroma-key 中间图规则：

- key 色只能使用当前单品 palette 中禁用且与物件边缘高对比的纯色，例如 `#00FF00` 或 `#FF00FF`；不得使用白色、灰色、黑色、肤色、发色或衣物主色。
- prompt 必须写明 `flat solid chroma key background only for alpha extraction, no shadows, no reflections, no checkerboard, no texture`。
- 抠像后必须删除全部 key 色背景和边缘污染；最终 PNG 中不得存在可见 key 色像素、半透明 key 色晕边或被污染的抗锯齿边。
- 如果 key 色侵入物件内部、边缘出现绿色或紫色污染、透明洞被填实、四角不透明或 alpha 锯齿严重，该候选直接失败并回到重生队列。
- chroma-key 不能作为规避透明 PNG 门禁的理由，也不能通过 CSS 滤色、背景同色、blend mode 或运行时 canvas 抠像进入生产。

## 分 slot 提示词补充

### 发型

- `hairBack`：描述后发长度、发尾分束、肩后遮挡和发束厚度。提示中写明 `back hair layer behind the body silhouette, no face, no neck skin, no clothing texture`。
- `hair`：描述发型主体、两侧发量、耳侧留白和发际线位置。提示中写明 `main hair mass aligned to the template head, keep face area transparent`。
- `hairFront`：描述刘海形状、额前间隙、脸框线和透明碎发边。提示中写明 `front bangs only, do not cover eyes or eyebrows unless the template reference already overlaps that region`。
- 发型四姿态必须保持同一发型身份：发色、发量、分缝、刘海数量、发饰预留区域一致，姿态变化只影响与头部角度相关的可见边缘。

### 上衣

- `topBack`：用于兜帽背面、披肩后片、外套后片或背后飘带。提示中写明 `back garment panel behind torso, shoulder seam aligned, no hair pixels`。
- `top`：用于上衣主体、袖子、下摆和胸前基础面。提示中写明 `upper garment base only, neckline and wrist openings aligned to template seams, transparent holes where skin or hands should remain visible`。
- `topFront`：用于领口、领结、前襟、外套门襟、围巾前片。提示中写明 `front overlay details only, clean alpha around collar and ribbons, no necklace unless explicitly part of this item`。
- 上衣必须分别检查肩颈、袖口、腰线。宽袖、短袖、背心、外套都不得把手掌或颈部皮肤画入 PNG。

### 下装

- `bottom` 裙装：描述裙腰高度、褶皱方向、裙摆弧线和左右腿前后遮挡。提示中写明 `skirt or shorts lower garment only, waist seam locked, no upper garment pixels, no leg skin fill`。
- `bottom` 裤装：描述裤腰、裤腿宽度、裤脚长度和膝盖附近体积。提示中写明 `pants layer aligned to waist and ankle guide, keep shoes and socks transparent`。
- 连衣裙类必须拆分为 `top`、`topFront`、`bottom` 等 part，并通过 `replacesSlots` 管理占用关系，不能输出一张覆盖整身的合并图。

### 袜子

- `legwear` 短袜：描述袜口高度、罗纹、左右脚踝对齐和鞋口可见边。提示中写明 `ankle socks layer only, no shoe pixels, no skin-colored fill`。
- `legwear` 长袜：描述膝下或过膝高度、袜口弹性边、腿部透视和左右腿长度。提示中写明 `long socks aligned to leg guides, leave skirt and shoes transparent`。
- 半透明袜必须保留 alpha 渐变，但不得把皮肤颜色烘焙进图层；透明度效果由袜子材质本身表达。

### 鞋

- `shoes` 平底鞋：描述鞋头、鞋口、鞋底厚度、鞋扣和左右脚落点。提示中写明 `shoe layer only, aligned to foot template, no ankle skin, no floor shadow`。
- `shoes` 靴子：描述靴筒高度、鞋口和袜子遮挡边，明确 `boot shaft ends at the ankle or calf seam without including leg skin`。
- 鞋层不得包含地面接触阴影。需要体积感时只画鞋体自身明暗，不画投影。

### 配饰

- `headwear`：描述帽檐、帽顶、头围锚点和发型接触线。提示中写明 `hat layer only, no extra hair, no face, transparent inner gaps where hair remains visible`。
- `hairAccessory`：描述发夹、蝴蝶结、花饰的固定点、方向和大小。提示中写明 `small hair ornament attached to the template hair anchor, no hair repaint`。
- `necklace`：描述项圈、链条弧线、吊坠位置和领口冲突。提示中写明 `neck accessory pixels only, no neck skin, no shirt collar unless part of accessory design`。
- `jewelry`：描述耳饰或手镯的锚点、金属高光和微小边缘。提示中写明 `jewelry only, no ear skin, no hand skin, crisp small alpha edges`。
- `accessoryBack`：描述背包后片、翅膀背层、尾巴或道具后层。提示中写明 `behind-character accessory part, no torso repaint, no background`。
- `accessoryFront`：描述背包前片、肩带前段、手持物或道具前层。提示中写明 `front accessory part only, preserve transparent gaps around hands and sleeves`。

## 内置 image_gen 风险和阻断条件

当前内置 `image_gen` 可能输出 `1254x1254` 或其他非 `1024x1024` 尺寸，也可能返回无 alpha 的普通预览图。该行为与本规格的统一产物规格冲突，必须作为生产阻断条件记录：

- 如果 `image_gen` 输出尺寸不是精确 `1024x1024`，该候选不得通过验收，不得缩放、裁切、居中贴回或重采样成 `1024x1024` 后冒充原生产物。
- 如果 `image_gen` 输出缺少 alpha、四角不透明、带背景、带棋盘格或只提供合成预览，该候选只能留在 draft 审稿记录，不能进入 `layers-production`。
- 如果连续候选都被 `image_gen` 的固定输出尺寸或格式限制阻断，当前批次状态写为 `blocked-by-generator-output-spec`，记录实际输出尺寸、alpha 状态、样例 hash 和失败时间。
- 不得擅自要求或启用 CLI fallback、第三方抠图工具、批量重采样脚本或外部生成服务来绕过该阻断。只有用户明确授权具体 fallback 工具、输入输出路径和安全边界后，才能把 fallback 写入新的执行流程。
- 在用户未授权 fallback 前，后续执行只能调整 prompt、reference、mask 和批次参数继续尝试生成合规 PNG；不能把不合规尺寸作为“可由前端修补”的已知问题放行。

## 生成批次配置

每批生成必须有独立 batch config，建议保存为审计 JSON 或同等结构化记录：

```json
{
  "batchId": "2026-07-03-top-sailor-collar-v001",
  "templateId": "study-companion-v2",
  "templateVersion": "2026-07-03",
  "slot": "top",
  "item": "sailor-collar",
  "part": "front",
  "poses": ["idle", "correct", "cheer", "thinking"],
  "candidateCountPerPose": 6,
  "seedStrategy": "locked-style-seed-plus-pose-variation",
  "referenceHashes": {
    "templateReference": "sha256:<template-reference-hash>",
    "fitMask": "sha256:<fit-mask-hash>",
    "forbiddenMask": "sha256:<forbidden-mask-hash>"
  },
  "promptHash": "sha256:<positive-prompt-hash>",
  "negativePromptHash": "sha256:<negative-prompt-hash>",
  "modelConfigHash": "sha256:<model-config-hash>"
}
```

批次规则：

- `batchId` 格式为 `<yyyy-mm-dd>-<slot>-<item>-v###`，同一 item 的重跑递增版本号。
- seed 策略优先使用同一 item 的锁定风格 seed，再为四姿态设置可追溯 pose variation seed，保证风格一致且姿态贴合母版。
- 不把 seed 当作唯一复现保证，必须保存 prompt、negative prompt、model config、reference hash、mask hash 和输出 PNG hash。
- 每个 item 每个 pose 至少生成 `6` 个候选；核心单品首批建议每 pose `8-12` 个候选。
- 四姿态一致性优先于单张漂亮程度。任一 pose 出现风格漂移、比例漂移、材质变化、颜色变化或锚点漂移，该 item 的整组候选不能进入 production。
- 保留规则：透明背景正确、只含本 slot 像素、bbox 落在 fitMask 内、四姿态风格一致、贴合点稳定、材质和线条接近母版。
- 淘汰规则：带身体或脸、带背景或阴影、裁切画布、缩放坐标、合并整套衣服、跨 slot 污染、alpha 边缘脏、seam 明显断裂、与任一姿态母版透视不一致。
- 候选进入清修时仍保持 `sourceMode: draft`；清修后的文件只有通过全部门禁才允许复制到 `layers-production`。

## 自动验收门禁

自动验收输入包括 PNG 文件、batch config、manifest draft entry、fitMask、forbiddenMask、seam 定义和母版参考 hash。

必须通过的检查：

- PNG 存在：四姿态路径均存在，路径匹配 `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-<pose>.png` 或 draft 阶段对应的 `layers-imagegen` 审稿路径。
- 尺寸：每个 PNG 精确为 `1024x1024`。
- 色彩通道：每个 PNG 为 `RGBA alpha`，不得是 RGB、索引色、调色板透明或外部 alpha mask。
- 四角透明：四角 `16x16` 采样区 alpha 必须全部为 `0`。
- 路径安全：路径必须位于 `/live2d/study-companion/` 下；`{slot}`、`{item}`、`{partRole}` 必须逐段校验为稳定 id，禁止 `http`、`//`、`..`、`/`、反斜杠、URL 编码、冒号、空格、绝对路径、Windows 盘符、查询串和 hash 片段绕过。
- bbox：非透明 bbox 必须在当前 part 允许 bbox 范围内；bbox 不得触及画布边缘，除非该 slot 的 fitMask 明确允许。
- alphaCoverage：非透明像素覆盖率必须落入 slot 预算。建议范围：发型 `3%-22%`，上衣 `2%-18%`，下装 `2%-16%`，袜子 `1%-10%`，鞋 `0.5%-8%`，配饰 `0.2%-12%`。
- fitMask：alpha 像素必须落在所属 `fitMask` 内，允许的抗锯齿边缘溢出不超过 `2px` 且溢出像素 alpha 不超过 `64`。
- forbiddenMask：脸、眼、嘴、身体皮肤、背景、非本 slot 头发、题卡 UI 等 forbidden 区域不得出现可见 alpha；微小抗锯齿误差需低于 `0.01%` 像素占比。
- seam：肩颈、腰线、手腕、脚踝、鞋口、帽发 seam 的 gap 或 overlap 不超过 `2px`；跨 part 接缝的透明裂缝不得连续超过 `8px` 长度。
- 文件体积预算：普通 part 单文件不超过 `1.2MB`；发型、披肩、背包、透明薄纱等复杂 part 单文件不超过 `2MB`；超过预算必须记录原因并压缩到无视觉损伤后再验收。
- hash：记录 PNG `sha256`、prompt hash、negative prompt hash、model config hash、template reference hash 和 mask hash；hash 变化必须触发重新验收。
- 四姿态完整性：同一 item 的四姿态必须存在同名 part，不能以 idle 复制冒充其他 pose。
- 像素污染：检测到纯白底、灰底、棋盘格、投影、文字、水印、预览边框或整身角色轮廓时直接失败。

自动门禁失败的候选只能保留在 draft 审计记录中，不能进入 `production-png`。

## 大回重试规则

大回重试表示候选回到生图批次重新生成，必要时更新 prompt、negative prompt、reference bundle、fitMask、forbiddenMask 或 `templateAnchors` 后重新出图；它不是 CSS 修补、前端偏移、运行时裁切或 drawOrder 特例。

| 失败条件 | 判定方式 | 大回重试动作 | 明确禁止 |
| --- | --- | --- | --- |
| 尺寸不等于 `1024x1024` | PNG metadata 宽高不是 `1024` 和 `1024` | 丢弃该候选，强化 prompt 中 `full 1024x1024 canvas, no resize, no crop`，重跑当前 pose；若由工具固定输出导致连续失败，按 `blocked-by-generator-output-spec` 记录 | 禁止缩放、裁切、填边、居中贴回、CSS `width/height` 修正 |
| 无 alpha 或 alpha 不可靠 | PNG 不是 RGBA、alpha 通道缺失、索引透明不可复核 | 重生为真实透明 PNG；如使用 chroma-key 中间图，必须重新执行离线 alpha extraction 并通过完整门禁 | 禁止白底透明化假通过、CSS blend、运行时 canvas 抠图 |
| 四角不透明 | 任一角点或四角 `16x16` 采样区 alpha 最大值 `> 0` | 重生并强化 `transparent background, no preview frame, no background fill`；检查 reference 是否带底 | 禁止用 CSS overflow、clip-path、mask-image 或页面背景遮住角落 |
| bbox 越界 | `opaqueBBox` 超出 manifest 当前 part 的 `allowedBBox` 或 fitMask 溢出超过预算 | 重生当前 pose，缩窄 item 描述和 visible range，必要时拆分 part 或修正 fitMask 后重新验收 | 禁止前端裁切、负 margin、transform 位移、z-index 盖边 |
| required 锚点缺失 | `templateAnchorHits` 有 required anchor `hit=false` 或 `distancePx` 超过门限 | 重生当前 pose，prompt 中列出缺失 anchor 名称和期望接触边；如果多个 pose 缺失，同一 item 整组重生 | 禁止通过 CSS left/top、scale、rotate、drawOrder 异常值补锚点 |
| 出现皮肤像素 | forbiddenMask、肤色检测或人工验收发现脸、脖子、手、腿、耳朵、脚踝等皮肤 | 重生并强化负向词 `no skin, no body, no hands, no legs, transparent holes`; 必要时增加 forbiddenMask reference | 禁止用前端遮罩盖皮肤、把皮肤色改成衣物色、把身体片段留作遮挡补丁 |
| 正面衣服出现背面结构 | 正面穿着的衣服在领口、袖口、腋下或透明洞内出现后领口、后袖口、背面衣物结构、内侧管状布料或反面布边 | 大回重试或直接拒绝该候选，强化 `source-pixel preserving`、`no back neckline`、`no back sleeve openings`、`no back garment structure`，只允许保留源图已可见正面衣物像素 | 禁止把背面结构当作立体细节保留，禁止重绘衣服内侧或用补布填透明洞 |
| 姿态漂移 | 中心线、头顶线、脚底线、手腕线、templateAnchors 或可见透视与当前 pose 母版不一致 | 丢弃漂移 pose 候选，使用当前 pose reference 独立重生；若四姿态身份不一致，整组 item 重生 | 禁止把 idle 复制成其他 pose、CSS transform、图像扭曲、局部拉伸 |
| slot 污染 | PNG 中出现非本 slot 的头发、衣物、鞋袜、配饰、UI 或背景 | 重生并拆清 part role，收紧 fitMask/forbiddenMask；跨 slot 单品拆分后分别生成 | 禁止保留污染像素并依赖层级遮挡 |
| seam 断裂或重叠超限 | seam gap/overlap 超过 `2px`，或透明裂缝连续超过 `8px` | 重生相关 part，prompt 明确 seam 名称、相邻 part 和 expected overlap；必要时整组 part 一起重生 | 禁止 CSS 补洞、伪元素盖缝、专属选择器遮挡 |

重试上限和记录：

- 同一 `batchId`、slot、item、part、pose 的同类失败连续 `3` 次后，批次状态改为 `needs-human-production-decision`，记录失败样例和指标，不继续静默生成。
- 每次重生都必须生成新的候选 id、PNG `sha256`、prompt hash、negative prompt hash 和 model config hash；不得覆盖旧候选记录。
- 大回成功后仍需重新跑完整自动门禁和人工验收，不能沿用失败候选的任何通过结论。

## 人工验收门禁

人工验收必须在自动门禁通过后进行。验收材料至少包括：

- contact sheet：同一 item 的四姿态、每个 part 的单层预览、叠加母版预览、fitMask 和 forbiddenMask 叠加预览。
- 默认套装组合：新 item 与默认发型、上衣、下装、袜子、鞋、配饰的组合。
- 至少 `3` 个跨套装组合：每个组合必须包含不同来源的发型、上衣、下装、袜子、鞋和配饰，验证混搭遮挡关系。
- 四视口预览：`1920x1080`、`1366x768`、`390x844`、`414x896`。
- 四姿态预览：`idle`、`correct`、`cheer`、`thinking`。

问题分级：

- `P0`：带身体、脸、背景、阴影、文字水印；路径或 alpha 格式错误；前端无法加载；明显遮挡题卡 UI；整身合并图伪装成单层。
- `P1`：肩颈、腰线、手腕、脚踝、鞋口、帽发关键 seam 错位；跨套装组合露出断层；四姿态风格身份不一致；slot 污染影响混搭。
- `P2`：alpha 边缘脏、材质光照不一致、局部比例轻微漂移、文件体积超预算但可优化、微小配饰锚点偏差。
- `P3`：命名可读性弱、审计说明不完整、contact sheet 排版影响阅读但不影响资产判断。

通过标准：

- 无 `P0` 或 `P1`。
- `P2` 必须有明确处置：清修后重验，或记录为不影响当前 release 的视觉瑕疵并由审核人签名。
- `P3` 不阻塞资产进入生产，但必须在审计记录中闭环。
- 至少 `3` 个跨套装组合在四姿态和四视口下均无穿帮、断层、错位、遮挡题卡 UI 或风格漂移。
- 审核结论必须写入 audit JSON，包含审核人、时间、batch id、item id、pose、组合 id、截图或 contact sheet hash、问题等级和最终结论。

## manifest 接入规则

初始接入状态必须是 draft：

```json
{
  "sourceMode": "draft",
  "approvalStatus": "draft",
  "approvedForMixAndMatch": false
}
```

接入流转：

1. 生图候选进入 `layers-imagegen` 或审稿目录，manifest 仅可记录为 `sourceMode: draft`。
2. 自动门禁通过后，仍保持 `approvalStatus: draft` 或进入内部审核状态，不得出现在用户可选衣柜列表。
3. 人工验收通过后，文件复制到 `layers-production`，manifest 才能改为 `sourceMode: production-png`。
4. 同一批次的 PNG hash、mask hash、prompt hash 和审核记录写入 manifest 或关联 audit 文件后，才能改为 `approvalStatus: approved`。
5. 只有 `sourceMode: production-png`、`approvalStatus: approved`、`approvedForMixAndMatch: true` 同时满足时，前端 render plan 才能把 item 纳入正式混搭。

manifest part 必须包含：

- `id`
- `role`
- `drawOrder`
- `anchorSetId`
- `fitMaskId`
- `forbiddenMaskIds`
- `seamIds`
- `bbox`
- `opaqueBBox`
- `alphaCoverage`
- `imagePattern`
- `contentHash`

manifest 禁止：

- 将 draft 路径写入 production item。
- 将 production 路径用于未通过人工验收的 item。
- 通过 `drawOrder` 填入异常大值来覆盖错位或遮挡问题。
- 在前端用未声明的 slot、part 或 CSS 选择器弥补 manifest 缺失。

## 禁止事项

- 禁止 CSS 位移、缩放、旋转、裁切、滤镜或 z-index 特例修图。
- 禁止把错位图靠前端偏移修正。
- 禁止为某个 item 写专属 CSS 选择器来遮挡 seam、补洞、盖住脏边或调整层级。
- 禁止把整身穿搭、人物底图、脸、身体、头发、背景、投影、题卡 UI、文字水印、预览边框画进衣物层。
- 禁止把 `idle` 文件复制重命名为其他 pose 通过检查。
- 禁止把失败候选移动到 `layers-production` 再等待审核。
- 禁止用不透明白底、灰底、棋盘格底或半透明底假装透明 PNG。
- 禁止在命名中加入临时说明、审核备注、中文空格、随机文件名或模型输出原始序号。
- 禁止为了视觉效果绕过 fitMask、forbiddenMask、seam 或 manifest 审核字段。
- 禁止用前端运行时代码生成、拉远端图、拼 CSS 图层或临时 canvas 合成来代替正式 PNG 生产流水线。
