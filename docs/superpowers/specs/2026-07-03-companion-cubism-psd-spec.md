# 未来 Cubism PSD 制作规格

日期：2026-07-03

## 目标和非目标

目标：

- 为未来原创 Cubism/Live2D 模型制作定义 PSD source art 规格、图层结构、命名、可动部件切分、参数、motion、表情、物理和验收前置门槛。
- 让美术、绑定、前端和授权审核对同一套源文件边界达成一致，避免把 Web 分层 PNG 直接误用为 Cubism 生产源。
- 明确 fallback 策略：在真实原创 Cubism 模型未完成前，Web 继续使用已验收的 Web layered wardrobe，不以半成品 PSD 或模型产物替代线上资产。

非目标：

- 不新增、导出或生成任何 `.psd`、`.moc3`、`.model3.json`、贴图 atlas、物理文件或运行时依赖。
- 不修改 Web 渲染代码、Live2D 运行时配置、Shizuku 第三方模型目录或 `study-companion` 生产资产目录。
- 不把当前 Web production PNG 反向声明为 Cubism source art。

Do not start real Cubism model production before Web layered wardrobe is stable.

## 前置门槛

开始真实原创 Cubism 模型制作前必须全部满足：

- Web layered manifest v2 已稳定，slot、part、drawOrder、fitMask、forbiddenMask、seam 和 content hash 契约不再频繁变动。
- 至少一套 golden outfit approved，覆盖发型、上衣、下装、袜子、鞋和前后配饰，并通过四姿态混搭验收。
- 浏览器验收通过，至少覆盖 `1920x1080`、`1366x768`、`390x844`、`414x896`，确认默认衣柜、换装、fallback、加载和空态链路稳定。
- Web layered wardrobe 的 `idle`、`correct`、`cheer`、`thinking` 视觉标准已经冻结，可作为 Cubism 美术风格参考。
- 已完成原创角色授权、制作排期、验收人和交付物清单确认。

## PSD 交付边界

- Cubism PSD 是绑定用 source art，不等于 Web production PNG；PSD 可以包含补画 bleed、被遮挡区域、分层阴影和 ArtMesh 预留边缘，Web production PNG 只能是已验收的前端分层透明图。
- PSD 每个可动部件必须保留被相邻部件遮挡的补画区域，bleed 建议至少 `8-16px`；大幅摆动部件如 hair、sleeve、skirt 可按动作幅度提高到 `24px`。
- PSD 不得依赖前端 CSS、Web manifest drawOrder 或运行时 PNG 裁切来修补 Cubism 绑定问题。
- 任何导出给 Cubism 的 source art 必须由原创源文件或合法授权素材制作，不能从 GPL 第三方模型或未授权参考图描摹成原创。

## PSD Layer Tree

建议根结构如下，实际制作可按 Cubism 导入习惯增加编号前缀，但不得改变语义：

```text
PSD
├─ meta
│  ├─ canvasGuide
│  ├─ centerLine
│  ├─ headGuide
│  ├─ waistGuide
│  └─ footGuide
├─ body
│  ├─ neck
│  ├─ torso
│  ├─ armLeftUpper
│  ├─ armLeftLower
│  ├─ handLeft
│  ├─ armRightUpper
│  ├─ armRightLower
│  └─ handRight
├─ head
│  ├─ headBase
│  ├─ earLeft
│  └─ earRight
├─ face
│  ├─ eyeLeft
│  ├─ eyeRight
│  ├─ browLeft
│  ├─ browRight
│  ├─ nose
│  ├─ mouth
│  └─ blush
├─ hairBack
│  ├─ hairBackBase
│  ├─ hairBackLeft
│  └─ hairBackRight
├─ top sleeves
│  ├─ sleeveLeftBack
│  ├─ sleeveLeftFront
│  ├─ sleeveRightBack
│  └─ sleeveRightFront
├─ accessoryBack
│  ├─ bagBack
│  └─ propBack
├─ bottom
│  ├─ skirtBack
│  ├─ pantsBack
│  └─ hemBack
├─ legwear
│  ├─ legwearLeft
│  └─ legwearRight
├─ shoes
│  ├─ shoeLeft
│  └─ shoeRight
├─ hair
│  ├─ hairBase
│  ├─ hairSideLeft
│  └─ hairSideRight
├─ skirt
│  ├─ skirtBase
│  ├─ skirtPleatLeft
│  ├─ skirtPleatCenter
│  └─ skirtPleatRight
├─ top
│  ├─ topBackPanel
│  ├─ topBase
│  ├─ collar
│  ├─ ribbon
│  └─ hemFront
├─ hairFront
│  ├─ bangLeft
│  ├─ bangCenter
│  └─ bangRight
└─ accessoryFront
   ├─ strapFront
   ├─ handheldProp
   └─ jewelryFront
```

## 命名规范

- 图层组使用稳定英文 camelCase 或 kebab-case，不使用中文、空格、随机号、审稿备注或软件自动生成名。
- 可动部件命名必须包含位置和语义，例如 `bangLeft`、`sleeveRightFront`、`skirtPleatCenter`，避免 `layer1`、`left2` 等含糊名称。
- 左右以角色自身左右为准，不以观众视角命名；必要时在 `meta` 组添加说明图层。
- 同一部件的线稿、底色、阴影、高光可用后缀：`Line`、`Base`、`Shadow`、`Highlight`，导入 Cubism 前由绑定师决定是否合并。
- 需要替换或换装的衣物不与身体、手、脸、头发合并；top、sleeve、skirt、bottom、legwear、shoes、accessoryBack、accessoryFront 均保持独立组。

## 补画、遮挡和切分

- head 覆盖 neck 前缘，hairBack 在 body 后方，hair 和 hairFront 在 face 前后按表情可见性拆分。
- top sleeves 必须拆成前后片，手臂摆动时袖口不能露出透明洞；袖口内侧需要 bleed。
- skirt 至少拆出左、中、右褶片；大摆裙按褶片增加独立 ArtMesh，避免用单张大图做全部摆动。
- bottom 与 skirt 不同时承担同一视觉职责；裙装使用 skirt 主组，裤装使用 bottom 主组。
- legwear 在 shoes 后方但在腿部皮肤前方；鞋口遮挡袜口时 shoes 保持前层。
- accessoryBack 位于 body、hairBack 或 topBack 的指定遮挡层后方；accessoryFront 位于手、袖口或前发关系确认后的前层。
- 可动部件切分优先保证变形质量和性能：大面积静态面可合并，小幅摆动边缘必须独立。
- 被遮挡区域必须补画完整，不允许只画当前静态视角可见像素。

## Cubism 参数规划

基础参数：

| 参数 | 用途 | 备注 |
| --- | --- | --- |
| `ParamAngleX` | 头部左右转动 | 驱动 head、face、hairFront、hair、hairBack 的横向视差。 |
| `ParamAngleY` | 头部上下转动 | 驱动眼鼻嘴位置、刘海压缩和下巴遮挡。 |
| `ParamAngleZ` | 头部倾斜 | 驱动头发、耳朵和前发跟随旋转。 |
| `ParamEyeLOpen` | 左眼开合 | 支持眨眼、困惑和笑眼表情。 |
| `ParamEyeROpen` | 右眼开合 | 支持独立眨眼和表情不对称。 |
| `ParamMouthOpenY` | 嘴巴纵向开合 | 口型、提示语和鼓励语音同步的基础参数。 |
| `ParamBodyAngleX` | 身体左右转动 | 驱动 torso、top、bottom、skirt、legwear、accessoryBack 的轻微视差。 |

建议扩展参数：

- `ParamMouthForm`：微笑、平口、困惑口型。
- `ParamBrowLY`、`ParamBrowRY`：眉毛上下变化。
- `ParamArmLAngle`、`ParamArmRAngle`：手臂或袖口轻动作。
- `ParamBreath`：呼吸起伏，影响 body、top、hair、sleeve。

物理分组至少包含：

- `PhysicsHair`：覆盖 hairBack、hair、hairFront，按发束长度设置不同阻尼。
- `PhysicsSleeve`：覆盖 `sleeveLeftFront`、`sleeveLeftBack`、`sleeveRightFront`、`sleeveRightBack`，跟随身体和手臂动作。
- `PhysicsSkirt`：覆盖 skirt 褶片和 hem，跟随 `ParamBodyAngleX`、呼吸和 idle 轻摆。

## Motion 和表情规划

motion 先定义意图，不提前产出真实 `.motion3.json`：

- `idle`：轻呼吸、轻眨眼、头部微动、hair/sleeve/skirt 低幅物理响应，保持学习陪伴的安静状态。
- `correct`：答对反馈，眼睛变亮、微笑、头部轻点、accessoryFront 可轻微跟随。
- `cheer` / 鼓励：较明显笑脸、袖口和发梢有更高幅度跟随，动作时间短且不遮挡题目 UI。
- `thinking` / 思考：视线轻微偏移、眉毛下压或上扬、嘴巴小幅变化，头部和身体保持低频晃动。
- `口型`：以 `ParamMouthOpenY` 为主、`ParamMouthForm` 为辅，支持无音频时的轻量提示口型；不得让口型驱动脸部整体漂移。
- `表情`：至少规划 neutral、smile、encourage、thinking、surprised、blink；表情只改变 face 相关参数和必要的 brow/mouth，不改变衣物层。
- `物理`：物理只响应动作和参数，不承担修图职责；hair、sleeve、skirt 的摆动幅度需有上限，避免穿过 face、body 或 accessoryFront。

## Cubism 导出验收

- PSD 导入 Cubism 前必须检查图层命名、透明边缘、bleed、遮挡顺序和可动部件拆分。
- Cubism 贴图 atlas、ArtMesh、参数、物理、motion 的制作必须在另一个明确授权任务中进行，本规格不创建这些产物。
- 导出链路必须保留 source art hash、授权记录、制作人、审核人和版本号。
- Web fallback 仍使用已稳定的 Web layered wardrobe；Cubism 资源未通过授权与浏览器验收前，不接入生产入口。

## 授权边界

- `apps/web/public/live2d/shizuku` 中的 Shizuku 是 `live2d-widget-model-shizuku@1.0.5` 第三方模型资产，包授权为 GPL-2.0。
- Shizuku 不得宣称为本项目原创角色、原创模型或原创 Cubism 制作成果。
- 真实原创 Cubism 模型必须另行授权、另行制作，并保留从角色设定、PSD source art、绑定工程到导出文件的完整权利链。
- 不得从 Shizuku 的模型、贴图、动作或 Cubism 工程派生出“原创”交付物；如使用其作为运行时兼容参考，只能在授权边界内进行技术验证。
