# 看板娘换装系统长期重构规格

日期：2026-07-03

## 背景

当前换装系统已经具备基础分层能力，但衣物与人物对不上的问题不是单张 PNG 缺失导致的，而是资源生产、遮挡层、前端渲染和验收门禁没有形成同一套契约。

现有实现中，前端仍存在大量硬编码衣柜选项和图层顺序；`wardrobe-manifest.json` 只承担部分资源清单职责，没有成为唯一事实源。现有 `layers-imagegen` 资源可以作为视觉草稿和历史参考，但不能作为高质量混搭系统或 Cubism 制模的最终源。

目标水准参考“奇迹暖暖”式纸娃娃换装：同一角色模板、稳定锚点、真实遮挡、可自由组合、可预览、可收藏、可验收。对于本项目，换装体验必须服务刷题产品，默认状态不遮挡题卡、选项、解析和移动端底部操作栏。

## 总目标

1. 全面重构 Web 分层立绘系统，支持发型、上衣、下装、袜子、鞋、配饰等多槽位组合。
2. 所有正式可混搭资源基于统一角色母版、统一姿态锚点、统一导出规范。
3. 前端从 manifest 渲染，不再依赖组件内硬编码 slot、资源路径和 CSS z-index 特例。
4. 建立资产自动门禁和人工视觉验收，保证组合质量，而不是只保证文件存在。
5. 在 Web 分层稳定后，进入真正 Cubism/Live2D 制作，包含 ArtMesh、参数、物理、表情和动作。

## 非目标

1. 不直接把当前错位 PNG 批量塞进 Cubism。
2. 不把换装做成刷题主流程，换装是陪伴增强，不打断答题。
3. 不使用远端动态图片地址、未知版权素材、运行时生成的不可审计图片。
4. 不为了短期视觉效果绕过资源契约或前端路径安全检查。

## 核心原则

### 刷题优先

看板娘默认只提供轻量陪伴、反馈和姿态变化。衣柜编辑必须进入独立编辑态：PC 可使用右侧编辑面板或 Modal，移动端使用底部 Drawer 或全屏衣柜，不能浮在题卡正文上方。

### 单一事实源

`wardrobe-manifest.json` 升级为衣柜系统唯一事实源，负责声明 slot、item、part、drawOrder、遮挡 mask、兼容规则、解锁规则、审核状态、资源路径和 Cubism 映射。前端组件只消费 manifest 解析后的模型。

### 同模板资源

正式资源必须来自同一角色母版。所有衣物、鞋袜、发型、配饰按全画布透明 PNG 导出，不裁切、不偏移、不带身体、脸、文字、水印或阴影污染。

### 质量门禁

组合质量不能靠主观记忆。每次新增正式资源必须通过自动校验、contact sheet 和人工视觉审核。审核重点包括肩颈、腰线、手腕、脚踝、帽发、裙摆、背包前后片和材质风格一致性。

## 目标架构

### 资产层

资产源分为三类：

- `draft`：草稿资源，例如当前 `imagegen-layer`，只用于参考和比对。
- `production-png`：基于统一母版导出的正式 Web 分层 PNG。
- `cubism-source`：可进入 Cubism 的 PSD/源文件分层，包含可变形所需的补画区域。

正式 Web 资源建议路径：

```text
apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-<pose>.png
```

Cubism 源文件建议放入不可直接前端加载的资源目录或制作用归档目录，前端只发布 runtime 所需产物。

### Manifest v2

`wardrobe-manifest.json` 升级到 `schemaVersion: 2`，新增以下结构：

- `templateId`、`templateVersion`、`baseArtVersion`、`styleGuideVersion`
- `canvas`
- `poses`
- `slots`
- `drawOrderBands`
- `anchorSets`
- `masks`
- `seams`
- `items`
- `presets`
- `compatibilityRules`
- `unlockRules`
- `cubismMappings`

每个 item 至少包含：

- `id`
- `slot`
- `label`
- `sourceMode`
- `approvalStatus`
- `qualityTier`
- `approvedForMixAndMatch`
- `requires`
- `conflicts`
- `replacesSlots`
- `parts`
- `review`

每个 part 至少包含：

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
- `cubismPartName`

### Slot 体系

基础 slot：

- `hairBack`
- `bodyBack`
- `accessoryBack`
- `legwear`
- `shoes`
- `bottom`
- `topBack`
- `top`
- `topFront`
- `armFront`
- `handFront`
- `necklace`
- `jewelry`
- `hair`
- `hairFront`
- `headwear`
- `hairAccessory`
- `glasses`
- `expression`
- `accessoryFront`

用户侧可见分组保持简单：

- 发型
- 上衣
- 下装
- 袜子
- 鞋
- 配饰
- 套装

内部 slot 可以比用户看到的更细，保证遮挡正确。

### 前端模块

建议拆出以下边界：

```text
apps/web/src/components/live2d-companion/
  Live2DStudyCompanion.tsx
  CompanionLayeredAvatar.tsx
  CompanionWardrobePanel.tsx
  companionMotion.ts
  companionStorage.ts
  wardrobe/
    types.ts
    manifest.ts
    renderPlan.ts
    compatibility.ts
    preload.ts
```

职责：

- `Live2DStudyCompanion.tsx`：宿主、可见性、对话、羁绊、面板编排。
- `CompanionLayeredAvatar.tsx`：纯渲染，只消费 render plan。
- `CompanionWardrobePanel.tsx`：衣柜 UI、套装、单品、锁定、冲突提示。
- `manifest.ts`：加载、解析、白名单校验、approved 过滤。
- `renderPlan.ts`：`selection + pose -> sorted parts`。
- `compatibility.ts`：冲突、依赖、占用、推荐搭配。
- `preload.ts`：当前姿态和当前选择的低并发预加载。
- `companionStorage.ts`：localStorage 读写和旧 selection 迁移。
- `companionMotion.ts`：姿态和动作状态映射。

## 产品体验

### 刷题默认态

- 看板娘保持小体积悬浮，不主动展开衣柜。
- 答对、答错、连对、互动动作只影响姿态、台词和轻量动效。
- 所有图层 `pointer-events: none`，互动热区和按钮使用 Ant Design 组件承载。

### 衣柜编辑态

PC：

- 使用右侧编辑面板或 Modal。
- 左侧固定真实合成预览，右侧为套装和单品控件。

移动端：

- 使用底部 Drawer 或全屏衣柜。
- 关闭后回到原滚动位置。
- 不覆盖底部答题操作栏，或进入全屏后明确退出再继续答题。

### 单品与套装

- 套装以卡片展示：缩略图、风格标签、解锁状态、适用场景。
- 单品按可见分组展示，优先 Tabs 或 Segmented + 缩略图网格。
- Select 只保留为轻量 fallback，不作为长期主交互。
- 套装应用先预览，确认后保存。

### 收藏与解锁

- 支持保存搭配：完整 selection、预览姿态、命名、最近使用时间。
- 支持收藏单品。
- 解锁项可以查看缩略图和获取方式，但不能误导为可立即应用。
- 羁绊等级继续作为学习奖励来源，后续可扩展账号同步。

### 冲突提示

规则系统处理：

- 连衣裙占用上衣和下装。
- 兜帽影响发型和发饰。
- 背包拆成前后层。
- 鞋与袜子存在兼容推荐。
- 手持配饰需要对应手部前层。

交互结果分为：

- 自动替换
- 保留个性搭配
- 取消

不能静默覆盖用户手动选择。

## 资产生产流水线

### 母版

每个姿态一套 PSD 或一个 PSD 多 artboard，固定 `1024x1024`。分组建议：

```text
00_guides
10_base_body
20_occlusion_masks
30_wardrobe_slots
40_expression
50_hair
60_review_overlays
90_export
```

所有导出层保留全画布坐标，不 trim。

### Mask

至少包含：

- `body-front`
- `body-back`
- `arm-left-front`
- `arm-right-front`
- `hand-left-front`
- `hand-right-front`
- `hair-front`
- `hair-back`
- `neck-seam`
- `waist-seam`
- `wrist-seam`
- `ankle-seam`
- `shoe-opening-seam`
- 每个 slot 的 `fitMask`
- 每个 slot 的 `forbiddenMask`

### 自动门禁

验证脚本检查：

- manifest schema
- id 唯一
- slot 引用合法
- anchorSet 引用合法
- mask 引用合法
- drawOrder 落在 band 内
- 图片路径只在 `/live2d/study-companion/` 下
- 禁止 `http`、`//`、`..`
- PNG 存在
- PNG 尺寸为 `1024x1024`
- PNG 带 alpha
- 四角透明
- 可见 alpha 在合理范围
- bbox 在 fitMask 内
- forbiddenMask 无泄漏
- seam gap/overlap 在阈值内
- 文件体积在预算内

### 人工门禁

每批资源至少验收：

- 默认套装
- 3 个跨套装混搭
- 新资源参与的全部套装
- 移动端 `390x844` 和 `414x896`
- 桌面端 `1366x768` 和 `1920x1080`

审核结论写入 audit JSON。未通过资源不得进入可选列表。

## Cubism/Live2D 路线

### 阶段 1：Cubism-ready PSD

基于稳定母版拆出：

- 头
- 脸
- 眼
- 眉
- 嘴
- 头发前后
- 身体
- 手臂
- 手
- 腿
- 默认衣装
- 可动饰品

遮挡下方必须补画 bleed，不能只切可见边缘。

### 阶段 2：默认模型

先做一个默认套装模型：

- 呼吸
- 眨眼
- 头部角度
- 身体摆动
- 答对
- 思考
- 鼓励
- 安慰

前端保留 Web 分层作为 fallback。

### 阶段 3：动作库

接入现有互动语义：

- `feed`
- `pet`
- `sleep`
- `coax`
- `encourage`
- `celebrate`
- `comfort`

为头发、袖口、裙摆、挂件添加物理。

### 阶段 4：受控换装

先支持少量 outfit variant 或材质/可见性切换。待 slot、part、命名、mask 和动作参数稳定后，再推进真正模块化衣物 ArtMesh。

## 子智能体分工

### 可并行

- 资产审计：扫描现有 PNG 的 bbox、alpha、透明角、缺图和体积。
- Mask 设计：为每个 slot 起草 fitMask、forbiddenMask 和 seam band。
- 前端内核：设计 manifest parser、renderPlan、compatibility、preload。
- 衣柜 UI：设计 PC/移动编辑态、缩略图网格、收藏、解锁、冲突提示。
- QA 工具：生成 contact sheet、浏览器验收脚本、视口清单。
- Cubism 准备：整理 PSD 分层命名、ArtMesh 分组、参数表和动作状态表。

### 必须串行

- 角色比例、四姿态锚点、slot taxonomy 和 drawOrder band 冻结。
- manifest v2 字段和 validator gate 冻结。
- 第一套 golden outfit 从源文件到 PNG 到前端完整跑通。
- 前端切到 manifest 单一事实源。
- 人工审核标准冻结。
- Cubism 默认模型导入与 runtime 集成。

## 里程碑

### M0：安全可用

目标：衣柜不遮挡刷题。

验收：

- 移动端衣柜不遮挡题干、选项和底部答题栏。
- 当前资源请求 200。
- 分层图片失败不破坏刷题。

### M1：Manifest v2

目标：资源契约成为单一事实源。

验收：

- 前端不再硬编码可选 item 和图层顺序。
- validator 能拒绝非法 slot、非法路径、缺 mask、缺 drawOrder、未审核资源。

### M2：Golden Outfit

目标：第一套高质量正式套装贯通全链路。

验收：

- 同一母版导出。
- 多 part 遮挡正确。
- 通过自动门禁和人工 contact sheet。
- 前端真实渲染该套装。

### M3：专业衣柜

目标：达到可用的换装产品体验。

验收：

- 套装卡、单品网格、真实预览、收藏搭配、解锁说明可用。
- 冲突规则有可见提示。
- PC 和移动端交互不遮挡刷题主流程。

### M4：批量资源扩展

目标：形成稳定的高质量单品库。

验收：

- 发型、上衣、下装、袜子、鞋、配饰均有正式 approved 资源。
- 默认套装和至少 10 个跨套装组合通过四视口验收。

### M5：Cubism 默认模型

目标：真正 Live2D 制作落地。

验收：

- 默认套装 Cubism 模型可加载。
- 呼吸、眨眼、头部角度、答题反馈动作可用。
- Web 分层 fallback 保持可用。

### M6：Cubism 换装扩展

目标：受控 Live2D 换装。

验收：

- 至少 2 套 outfit variant 可切换。
- 物理和动作不穿帮。
- Web 分层和 Cubism 的 selection 语义一致。

## 验证策略

### 自动验证

建议命令：

```powershell
node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
npx vitest run apps/web/src/styles.test.ts
npm run design:check -w apps/web
```

重构后新增：

```powershell
npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts
npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts
npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts
```

### 浏览器验收

视口：

- `1920x1080`
- `1366x768`
- `390x844`
- `414x896`
- `375x667`

场景：

- 刷题默认状态
- 衣柜打开状态
- 长题干
- 长选项
- 图片题
- 解析展开
- AI loading
- 答题卡 Drawer
- 移动端底部操作栏
- 减少动效模式
- 资源加载失败

## 风险

- 资源源头不统一时，前端重构无法解决错位。
- PNG 数量增加会带来首屏请求和内存压力。
- localStorage 中旧 selection 需要迁移，否则可能导致衣柜不可用。
- 只靠字符串测试无法证明不遮挡、不误点，需要浏览器验收。
- Cubism 制作如果过早开始，会被后续 slot 和命名变化返工。

## 决策

本项目按“Web 高质量纸娃娃系统优先，Cubism/Live2D 后置”的路线推进。当前资源全部视为草稿或历史资产，只有经过 manifest v2、统一母版、自动门禁和人工审核的资源才能进入正式可混搭衣柜。
