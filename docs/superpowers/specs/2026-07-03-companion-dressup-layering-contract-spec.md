# 看板娘分层渲染契约与 CSS 禁区

## 核心原则

- PNG 全画布坐标负责对齐：正式衣物、鞋袜、发型、配饰都必须按统一角色母版导出为透明全画布 PNG；画布内像素位置就是最终贴合位置，不能依赖运行时偏移来修正。
- manifest `drawOrder` 负责层级：每个可渲染 part 的前后遮挡关系只来自 manifest 中的 `drawOrder`，同一 item 的前片、后片、遮挡片也必须拆成不同 part 并声明各自 `drawOrder`。
- renderPlan 负责排序和路径解析：`createWardrobeRenderPlan` 必须把 `selection + pose + manifest + baseImagePath` 转换为稳定的 `renderPlan.layers`；图片路径解析只走 manifest 路径规则，排序只走 `drawOrder`。
- base 图层固定第一：base layer 是角色底图，必须在 `renderPlan.layers` 中固定排第一，不参与 item 层级竞争。
- CSS 只负责容器尺寸、`absolute inset`、`object-fit`、`pointer-events`，不负责修图。
- `slot`、`itemId`、`optionId`、`partId` 等 DOM data attribute 只能作为语义、调试或测试钩子，不能成为视觉层级或位置修正依据。
- 修复错位的唯一入口是资产或 manifest：PNG 坐标错就修 PNG，层级错就修 `drawOrder`，路径错就修 manifest 或资源目录。

## 允许的 CSS

- `.live2dStudyCompanionWardrobeLayer` 可以声明通用图层定位和渲染盒模型：
  - `position: absolute`
  - `inset: 0`
  - `width: 100%`
  - `height: 100%`
  - `object-fit: contain`
  - `pointer-events: none`
  - `user-select: none`
- `.live2dStudyCompanionLayeredBase` 可以使用同一套通用定位、尺寸和不可交互规则。
- 可以按加载状态隐藏失败 layer，例如图片加载失败后由统一状态标记隐藏该 layer，避免破图图标干扰界面。
- 状态隐藏必须满足两个条件：
  - 选择器只表达状态，例如 `data-layer-load-state='failed'`。
  - 声明只用于隐藏或非布局反馈，不能按 item、option、part 或 slot 移动、缩放、叠放。
- 容器级 hover、focus、pose、action 动效可以作用于整体看板娘容器，但不能只作用于某个衣物 layer 来修正位置或遮挡。

## 禁止的 CSS

- 禁止使用 `[data-companion-layer-item='...']`、`[data-companion-layer-option='...']` 写任何视觉修图规则。
- 禁止对 item-specific、option-specific、part-specific selector 写以下属性来修图：
  - `z-index`
  - `transform`
  - `translate`
  - `scale`
  - `rotate`
  - `top`
  - `right`
  - `bottom`
  - `left`
  - `inset`
  - `margin`
  - `padding`
  - `width`
  - `height`
  - `object-position`
  - `filter`
  - `opacity`
  - `clip-path`
  - `mask`
- 禁止用 `[data-companion-layer-slot='...']` 改变位置、尺寸、层级、滤镜、透明度、裁剪或遮罩。
- slot-specific selector 只能用于语义或测试钩子，不能改变位置和层级。
- 禁止在 CSS 中为某个具体衣物补偿像素偏差，例如“某手套上移 6px”“某鞋子 z-index 提高”“某裙子加 drop-shadow 遮住错位”。
- 禁止新增硬编码 layer sequence 来绕过 `renderPlan.layers`，也禁止让 CSS 的级联顺序决定图层前后关系。

## 必须有的自动测试

- source test 检查 `createWardrobeRenderPlan`：
  - 看板娘分层渲染入口必须消费 `createWardrobeRenderPlan` 的返回值。
  - DOM 渲染 wardrobe layer 必须来自 `renderPlan.layers.map`。
  - 不允许回退到硬编码 slot sequence、option sequence 或 CSS selector 层级表。
  - 渲染 img 时可以输出 `data-companion-layer-slot`、`data-companion-layer-item`、`data-companion-layer-part` 作为测试钩子，但不能把它们作为视觉规则来源。
- styles test 禁止 item-specific layer selectors：
  - 扫描 `apps/web/src/styles.css` 中的 wardrobe layer selector。
  - 出现 `[data-companion-layer-item='...']` 或 `[data-companion-layer-option='...']` 时失败。
  - 出现 `[data-companion-layer-slot='...']` 且声明包含层级、位置、尺寸、滤镜、透明度、裁剪、遮罩相关属性时失败。
  - 出现 `.live2dStudyCompanionWardrobeLayer` 的 item、option、part 级别 `z-index`、`transform`、`top`、`left`、`margin`、`filter` 修图时失败。
- renderPlan test 覆盖：
  - `drawOrder` 排序：不同 slot、同一 item 的多个 part 都按 `drawOrder` 升序输出。
  - base 固定第一：无论 selected layer 的 `drawOrder` 如何，base layer 都是 `renderPlan.layers[0]`。
  - 未 approved item 跳过：`approvedForMixAndMatch !== true` 的 item 不进入 `renderPlan.layers`。
  - 无 `imagePattern` part 跳过：没有图片路径模板的 part 不生成 layer。
  - 安全路径拒绝：`http`、`//`、`..`、反斜杠、非法 URI 编码都必须抛错，不能进入 img `src`。
  - pose token 展开：`{pose}` 必须被当前姿态替换，生成路径仍保持在 `/live2d/study-companion/` 下。

## 资产不合格时的处理

- 发现衣物错位、遮挡错误、比例错误、裁切错误、阴影污染或边缘脏像素时，回到生图、PSD 或美术修图流程处理，不允许 CSS hack。
- PNG 坐标问题由资产重导出解决；遮挡问题由拆 part 和 manifest `drawOrder` 解决；路径问题由 manifest 和资源目录解决。
- 不合格 manifest item 必须保持 `draft`、`reviewing` 或 `rejected`，不能进入 `approved`。
- 不合格 item 的 `approvedForMixAndMatch` 必须为 `false`，不能出现在正式搭配选择中。
- 临时预览可以单独走草稿入口，但不能污染正式 renderPlan、正式 manifest 或正式 CSS。

## 验收清单

- 文件级：
  - 新规格文件存在于 `docs/superpowers/specs/2026-07-03-companion-dressup-layering-contract-spec.md`。
  - 文档明确声明 PNG 全画布坐标、manifest `drawOrder`、renderPlan 排序和路径解析是唯一图层依据。
  - 文档明确列出 CSS 禁区，并覆盖 item-specific、option-specific、slot-specific selector 的边界。
  - 文档没有空占位、未决措辞或需要读者猜测的执行口径。
- 测试级：
  - source test 能阻止渲染入口绕过 `createWardrobeRenderPlan`。
  - source test 能确认 wardrobe layer 渲染来自 `renderPlan.layers.map`。
  - styles test 能阻止 item-specific 和 option-specific layer selector。
  - styles test 能阻止 slot-specific selector 改变位置和层级。
  - renderPlan test 覆盖 `drawOrder` 排序、base 固定第一、未 approved item 跳过、无 `imagePattern` part 跳过、安全路径拒绝。
- 浏览器级：
  - 切换衣物时每个 PNG 在同一画布盒内渲染，无单品级 CSS 位移。
  - 多 slot 混搭时前后遮挡与 manifest `drawOrder` 一致。
  - 图片加载失败时失败 layer 被状态规则隐藏，其他 layer 不偏移、不重排。
  - PC 与移动端视口下图层位置一致，差异只来自容器缩放，不来自 item-specific CSS。

## 示例

允许的 CSS：

```css
.live2dStudyCompanionLayeredBase,
.live2dStudyCompanionWardrobeLayer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
}

.live2dStudyCompanionWardrobeLayer[data-layer-load-state='failed'] {
  display: none;
}
```

禁止的 CSS：

```css
.live2dStudyCompanionWardrobeLayer[data-companion-layer-option='oven-mitt'] {
  z-index: 12;
  transform: translateY(-6px);
}

.live2dStudyCompanionWardrobeLayer[data-companion-layer-item='formal-shoes'] {
  left: 4px;
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.2));
}

.live2dStudyCompanionWardrobeLayer[data-companion-layer-slot='top'] {
  z-index: 5;
}
```
