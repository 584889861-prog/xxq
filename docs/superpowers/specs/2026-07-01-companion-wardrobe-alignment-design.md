# 看板娘换装同模板对齐规格

日期：2026-07-01

## 问题

当前换装资源来自“完整套装图与基础图做像素差分后按区域裁层”。这个办法只能提取视觉差异，不能保证衣服、手臂、头发、腿部和鞋袜来自同一角色模板；即使所有 PNG 都是 1024x1024，同画布也不等于同骨架、同锚点、同绘制顺序。因此切换服饰时会出现人物比例、肢体边界、衣物接缝和画风不一致。

## 目标

1. 保留原看板娘人设，不再用新的 CSS 拼装底模替代。
2. 衣物和配饰必须是可独立组合的 PNG 层，而不是只能整套切换的人物图。
3. 所有可选择资源必须基于同一角色模板、同一画布、同一姿态锚点。
4. 前端只展示通过资源契约验证的服饰选项，旧差分资源只能作为参考或隔离资源。
5. 所有图层必须 `pointer-events: none`，不能再遮挡题卡、按钮或选择控件。

## 非目标

1. 本阶段不重做完整 Cubism/Live2D 骨骼与物理绑定。
2. 本阶段不支持任意姿态自动变形；只支持现有 `idle`、`correct`、`cheer`、`thinking` 四个姿态。
3. 不使用远端动态图片地址、运行时代码生成图片或不透明来源资源。

## 方案

采用纸娃娃式同模板图层系统。每个姿态有一张原人设基础模板，所有衣物、鞋袜、头饰、配饰都在这张模板上绘制，然后导出透明 PNG。前端按 manifest 中的 slot、part 和 drawOrder 叠图。

成熟换装系统通常依赖固定 slot / attachment / draw order / anchor；本项目先落到可审计的 PNG manifest。后续如需要，可以把同一套 manifest 迁移到 Spine、Unity Sprite Library 或 Cubism ArtMesh，但当前实现不能再从不同完整人物图做差分拼接。

## 资源契约

- 画布：所有 PNG 必须为 1024x1024。
- 格式：透明 PNG，建议 RGBA；图片四角不应有不透明像素。
- 姿态：每个可选 item 必须覆盖 `idle`、`correct`、`cheer`、`thinking`。
- 模板：所有可混搭 item 的 `sourceMode` 必须是 `canonical-template`。
- 禁用：`legacy-diff`、`diff-from-full-outfit` 资源不得标记为 `approvedForMixAndMatch: true`。
- 拆层：一个 item 可以包含多个 part，例如 `top-back`、`top-front`、`sleeve-front`，用于处理手臂前后遮挡。
- 绘制顺序：每个 part 必须声明稳定的 `drawOrder`，前端按数值升序绘制。
- 锚点：模板至少声明 head、neck、shoulderLeft、shoulderRight、waist、hip、handLeft、handRight、kneeLeft、kneeRight、ankleLeft、ankleRight、footLeft、footRight。

## Slot

- `accessoryBack`：身体后方配饰，例如背包后片。
- `legwear`：袜子、裤袜、腿部覆盖物。
- `shoes`：鞋。
- `bottom`：裙、裤、围裙下摆。
- `topBack`：上衣后片或被手臂遮挡的后层。
- `top`：主体上衣。
- `topFront`：领结、袖口、前襟等前层。
- `necklace`：项链、颈饰。
- `jewelry`：手链等贴近肢体的装饰。
- `headwear`：帽子、兜帽、发箍。
- `hairAccessory`：蝴蝶结、发饰。
- `accessoryFront`：身体前方配饰，例如挎包前片。

## 验证门禁

1. manifest JSON 结构有效，item id 唯一。
2. 每个声明的图片文件存在。
3. 图片 PNG 头合法，尺寸为 1024x1024。
4. `approvedForMixAndMatch` item 不能使用差分来源。
5. 每个 approved item 覆盖全部姿态。
6. approved part 必须有 drawOrder、anchorSetId 和 maskId。
7. 前端只读取 approved item；legacy item 只允许用于迁移对照。
8. 生成组合预览 contact sheet，至少人工验收默认套装和 3 个混搭组合。

## 分阶段实现

1. 建立 manifest、验证脚本和测试，先让项目能识别“哪些资源不合格”。
2. 建立原人设基础模板的锚点、遮挡 mask 和 draw order。
3. 生成第一套同模板 approved 资源，作为默认可用套装。
4. 扩展拆出更多上衣、下装、鞋袜、头饰和配饰；未验证资源不进下拉选项。
5. 改前端从 manifest 渲染，并保留图层不拦截点击。
6. 通过本地 UI 验证、构建、生产验证后再部署。

## 验收标准

- 选择上衣、下装、鞋袜、头饰、配饰时，画面能即时变化。
- 默认套装和至少 3 个跨套装混搭组合在 `390x844`、`414x896`、`1366x768`、`1920x1080` 下不出现明显错位。
- 所有按钮、题号、收藏、换装控件都可点击。
- 生产环境资源请求 200，manifest 与 PNG 版本一致。
