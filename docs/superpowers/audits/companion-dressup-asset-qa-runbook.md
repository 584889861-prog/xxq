# 看板娘换装资产人工验收手册

日期：2026-07-03

## 目标

本手册用于 QA 对单个 wardrobe item 做人工验收，并给出 `approved` 或 `rejected` 结论。QA 只需要查看资产包、自动门禁结果、预览图和审计记录，不需要阅读前端代码。

人工验收只在自动门禁已通过后进行。自动门禁失败的资产不能进入本手册的 approved 流程，只能记录为 `rejected` 或退回清修。

## 硬性原则

- 不得用 CSS 位移、缩放、旋转、裁切、滤镜、z-index 特例或运行时 canvas 合成作为通过条件。
- 不得把 CSS 修图、前端专属兼容逻辑或截图中临时看起来正常的结果当作资产合格证据。
- 只验收正式的透明 `PNG RGBA` 分层资产、mask 证据、contact sheet、混搭预览、四视口预览和 hash 记录。
- 单个 wardrobe item 必须按 `pose` 覆盖 `idle`、`correct`、`cheer`、`thinking`，任一 pose 缺失或复制冒充其他 pose 都不能 approved。
- 同一 item 的 PNG hash、contact sheet hash、fit mask hash、forbidden mask hash 或模板参考 hash 发生变化后，必须重新验收。

## QA 输入材料

每个待验收 item 至少需要以下材料：

| 材料 | 最低要求 |
| --- | --- |
| item 信息 | `batchId`、`itemId`、`slot`、`part` 列表、四个 `pose`、审核时间和提交人 |
| PNG 清单 | 每个 part 的 `idle`、`correct`、`cheer`、`thinking` 文件路径、文件体积和 PNG hash |
| 自动门禁结果 | 尺寸、alpha、透明角、bbox、fit mask、forbidden mask、seam、文件体积、hash 全部通过或带明确豁免 |
| contact sheet | 单层预览、叠加母版预览、fit mask 叠加、forbidden mask 叠加、bbox 框、hash 标注 |
| 默认套装预览 | 新 item 与默认 hair、top、bottom、legwear、shoes、accessories 的组合 |
| 跨套装混搭预览 | 至少 3 组不同来源的 hair、top、bottom、legwear、shoes、accessories 混搭 |
| 四视口预览 | `1920x1080`、`1366x768`、`390x844`、`414x896` |

缺少任一关键材料时，结论为 `rejected` 或 `blocked by missing QA evidence`，不能 approved。

## 分级与处理

| 等级 | 定义 | approved 影响 | 处理要求 |
| --- | --- | --- | --- |
| P0 | 资产不可用、污染严重或破坏安全边界 | 阻塞 approved | 直接 `rejected`，修复后从自动门禁重新开始 |
| P1 | 关键视觉契约失败，影响混搭或四姿态一致性 | 阻塞 approved | 退回清修，修复后重新人工验收 |
| P2 | 局部质量问题，可清修或在有限范围内豁免 | 未处理前阻塞 approved | 必须清修后重验，或记录明确豁免、影响范围和审核人 |
| P3 | 轻微审计或展示问题，不影响资产可用性 | 不阻塞 approved | 可随 approved 记录闭环，但必须有责任人和处理状态 |

### P0 示例

- PNG 不是 `RGBA alpha`，背景为白底、灰底、棋盘格或不透明底。
- 画入身体、脸、眼睛、嘴、皮肤、背景、投影、文字、水印、预览边框或整身角色。
- 文件路径、hash 或自动门禁证据缺失，无法确认资产来源。
- 资产无法加载，或明显遮挡题卡 UI。
- 整身合并图伪装成单个 slot 或 part。

### P1 示例

- `seam` 关键点明显错位：肩颈、腰线、手腕、脚踝、鞋口、帽发任一处出现穿帮。
- 跨套装混搭时出现透明断层、前后遮挡错误或 slot 污染。
- 四个 `pose` 的发色、材质、比例、线条风格或单品身份不一致。
- fit mask 外出现可见主体像素，或 forbidden mask 内出现脸、皮肤、非本 slot 头发等明显污染。
- bbox 明显偏移、触边或不符合该 part 的允许范围。

### P2 示例

- alpha edge 有轻微脏边、锯齿、白边、黑边或半透明残影。
- 材质光照与母版轻微不一致，但不影响识别和混搭。
- 小配饰 anchor 轻微偏移，局部 occlusion 不够自然。
- 文件体积超过预算但视觉可接受，需要无损或近无损优化。
- seam gap 或 overlap 接近阈值，需清修或记录豁免原因。

### P3 示例

- contact sheet 排版可读性弱，但所有判断证据仍完整。
- 审计说明文字不够清晰，但字段、hash 和截图证据齐全。
- 命名可读性一般，但未违反稳定 id、路径和 manifest 约束。

## 通用检查清单

| 检查项 | 验收方法 | 不通过判定 |
| --- | --- | --- |
| alpha | 确认 PNG 为 `RGBA alpha`，背景真实透明 | RGB、索引色、外部 alpha mask、白底、灰底、棋盘格底 |
| edge | 放大检查轮廓边缘、细线和半透明区域 | 脏边、白边、黑边、锯齿、模糊、残影影响混搭 |
| occlusion | 查看母版叠加、默认套装和跨套装混搭 | 遮脸、遮题卡 UI、覆盖手掌或皮肤、前后层级反常 |
| pose | 对比 `idle`、`correct`、`cheer`、`thinking` | 缺失、复制冒充、风格漂移、比例漂移、锚点漂移 |
| 透明角 | 检查四角 `16x16` 区域 alpha 全为 `0` | 任一角存在可见像素或半透明残留 |
| fit mask | 查看 fit mask 叠加预览 | 主体像素越界，抗锯齿溢出超过允许范围 |
| forbidden mask | 查看 forbidden mask 叠加预览 | 脸、眼、嘴、皮肤、背景、非本 slot 像素可见 |
| seam | 检查肩颈、腰线、手腕、脚踝、鞋口、帽发接缝 | gap、overlap、透明裂缝或错位影响自然贴合 |
| bbox | 查看非透明 bbox 与允许 bbox | bbox 偏移、触边、异常过大、异常过小或和 slot 不符 |
| 文件体积 | 对照预算和优化记录 | 普通 part 超 `1.2MB`、复杂 part 超 `2MB` 且无合理记录 |
| hash | 对照 PNG、prompt、mask、template、contact sheet hash | hash 缺失、变更未重验、证据与文件不匹配 |

## 按 pose 复核

四个 pose 必须逐一查看单层、母版叠加、mask 叠加和混搭预览。

| pose | 重点检查 |
| --- | --- |
| `idle` | 默认站姿下的中心线、肩颈、腰线、脚底落点和整体风格基准 |
| `correct` | 表情或动作变化时，领口、发前片、手腕、配饰不遮挡脸部或题卡 UI |
| `cheer` | 动作幅度较大时，袖口、手持物、裙摆、发饰和鞋口不穿帮 |
| `thinking` | 头部和手部附近的 occlusion 正确，发型、帽子、项链和手腕 seam 不漂移 |

任一 pose 出现 P0 或 P1，整个 item 结论为 `rejected`。任一 pose 出现 P2，必须清修或记录豁免后才能继续 approved 判定。

## 按 slot 复核

| slot 分组 | 覆盖范围 | 必查点 |
| --- | --- | --- |
| hair | `hairBack`、`hair`、`hairFront` | 发色、发量、分缝、刘海数量四姿态一致；不得画入脸、眼、嘴、皮肤或服装纹理；帽发 seam 与发饰 occlusion 正确 |
| top | `topBack`、`top`、`topFront` | 肩颈、袖口、腰线 seam 稳定；不得画入手掌、颈部皮肤、下装主体或首饰；领口、飘带、前襟不遮脸 |
| bottom | `bottom` | 裙腰或裤腰贴合 waist seam；裙摆、裤脚和腿部透视一致；不得画入上衣、鞋面、腿部皮肤或背景 |
| legwear | `legwear` | 袜口高度、左右腿长度、脚踝 seam 和鞋口遮挡一致；不得烘焙皮肤颜色或包含鞋层像素 |
| shoes | `shoes` | 鞋口、鞋头、鞋底厚度、左右脚落点一致；不得包含脚踝皮肤、袜口以上腿部或地面投影 |
| accessories | `headwear`、`hairAccessory`、`necklace`、`jewelry`、`accessoryBack`、`accessoryFront` | 锚点稳定，细线 alpha 清晰；不得 repaint 头发、耳朵、手指或皮肤；前后 accessory occlusion 与袖口、发型、身体轮廓一致 |

## contact sheet 复核

contact sheet 必须让 QA 不读前端代码也能判断资产质量。每个 item 的 contact sheet 应至少包含：

- 每个 part 的单层 PNG，按 `idle`、`correct`、`cheer`、`thinking` 排列。
- 单层叠加母版预览，能看出 pose、anchor、seam 和 bbox。
- fit mask 叠加预览，标出越界像素。
- forbidden mask 叠加预览，标出 forbidden 区域命中情况。
- bbox 框、文件体积、PNG hash 和 contact sheet hash。
- 自动门禁结论，以及 P0/P1/P2/P3 问题标注区。

contact sheet 自身排版问题最多按 P3 处理；如果排版导致无法判断 alpha、edge、occlusion、pose、fit mask、forbidden mask、seam、bbox 或 hash，则升级为 P1 证据缺失。

## 跨套装混搭复核

QA 至少检查 4 组组合：

1. 默认套装组合：新 item 与默认 hair、top、bottom、legwear、shoes、accessories 搭配。
2. 跨套装组合 A：不同来源的 hair、top、bottom、legwear、shoes、accessories。
3. 跨套装组合 B：更换发型、上衣和配饰，覆盖帽发、领口和手腕遮挡。
4. 跨套装组合 C：更换下装、袜子和鞋，覆盖腰线、脚踝和鞋口 seam。

每组组合必须覆盖 `idle`、`correct`、`cheer`、`thinking`。检查重点：

- 新 item 不依赖某一套固定搭配才看起来正确。
- hair/top/bottom/legwear/shoes/accessories 任意混搭时没有透明断层、错位、穿帮或污染。
- accessoryBack 和 accessoryFront 的前后 occlusion 正确，不遮挡题卡 UI。
- 宽袖、长发、帽子、项链、手持物等高风险组合没有互相覆盖错误。
- 不允许以 CSS 修图或前端特例说明替代真实资产通过。

## 四视口复核

每个待验收 item 必须在以下视口复核：

| 视口 | 重点 |
| --- | --- |
| `1920x1080` | 桌面宽屏下线条、edge、bbox 和题卡 UI 遮挡 |
| `1366x768` | 常见笔记本高度下角色位置、底部区域和操作区遮挡 |
| `390x844` | 移动端窄屏下头部、手部、鞋部和底部操作栏 |
| `414x896` | 移动端常见宽度下混搭层级、缩放后 alpha 和 seam |

四视口复核只判断资产在正式渲染环境中的表现，不得把临时缩放、浏览器插件、开发者工具样式覆盖或 CSS 修图作为通过条件。

## approved 准入表

QA 在给出 `approved` 前必须逐项填写：

| 准入项 | 通过条件 | 证据 | QA 结论 |
| --- | --- | --- | --- |
| 四 pose 完整 | `idle`、`correct`、`cheer`、`thinking` 均存在且不是复制冒充 | PNG 清单和 contact sheet | pass/fail |
| alpha 与透明角 | `RGBA alpha`，四角透明，无底色 | 自动门禁结果和放大截图 | pass/fail |
| edge 质量 | 无影响混搭的脏边、锯齿、残影或模糊 | contact sheet 放大区 | pass/fail |
| occlusion | 默认套装和跨套装组合遮挡自然，不遮脸、不遮题卡 UI | 混搭预览截图 | pass/fail |
| fit mask | 主体像素在 fit mask 内 | mask 叠加预览 | pass/fail |
| forbidden mask | forbidden 区域无可见污染 | mask 叠加预览 | pass/fail |
| seam | 肩颈、腰线、手腕、脚踝、鞋口、帽发相关 seam 无穿帮 | 母版叠加和混搭预览 | pass/fail |
| bbox | bbox 位于允许范围，不触边、不异常偏移 | bbox 叠加图 | pass/fail |
| 文件体积 | 普通 part 不超过 `1.2MB`，复杂 part 不超过 `2MB`，或有已批准豁免 | 文件清单 | pass/fail |
| hash | PNG、mask、template、contact sheet hash 齐全且匹配当前资产 | 审计记录 | pass/fail |
| P0/P1 | 无 P0、无 P1 | 问题清单 | pass/fail |
| P2 | 无未处理 P2；清修完成或豁免已签名 | 问题清单和豁免记录 | pass/fail |
| P3 | P3 已记录责任人和闭环状态 | 问题清单 | pass/fail |

只有全部准入项为 `pass`，最终结论才能写为 `approved`。

## rejected 记录格式

发生 P0、P1，或 P2 未清修且无豁免时，使用以下格式记录 `rejected`：

```json
{
  "status": "rejected",
  "reviewedAt": "2026-07-03T00:00:00+08:00",
  "qaReviewer": "<name>",
  "batchId": "<batch-id>",
  "itemId": "<item-id>",
  "slot": "<hair|top|bottom|legwear|shoes|accessories>",
  "parts": ["<part-id>"],
  "posesReviewed": ["idle", "correct", "cheer", "thinking"],
  "hashes": {
    "png": {
      "<part-id>/idle": "sha256:<hash>",
      "<part-id>/correct": "sha256:<hash>",
      "<part-id>/cheer": "sha256:<hash>",
      "<part-id>/thinking": "sha256:<hash>"
    },
    "contactSheet": "sha256:<hash>",
    "fitMask": "sha256:<hash>",
    "forbiddenMask": "sha256:<hash>",
    "templateReference": "sha256:<hash>"
  },
  "evidence": {
    "contactSheetPath": "<path-or-url>",
    "mixAndMatchPreviewIds": ["default", "combo-a", "combo-b", "combo-c"],
    "viewports": ["1920x1080", "1366x768", "390x844", "414x896"]
  },
  "findings": [
    {
      "severity": "P1",
      "category": "seam",
      "pose": "cheer",
      "slot": "top",
      "part": "front",
      "actual": "袖口与手腕 seam 错位，混搭组合 B 出现透明断层",
      "expected": "袖口贴合 wrist seam，跨套装组合无断层",
      "requiredAction": "清修该 pose 的 front part，更新 PNG hash 后重新自动门禁和人工验收"
    }
  ],
  "finalDecision": "rejected"
}
```

## P2 豁免记录格式

P2 只有在不影响当前发布、混搭和四视口表现时才能豁免：

```json
{
  "severity": "P2",
  "category": "edge",
  "pose": "idle",
  "slot": "accessories",
  "part": "necklace",
  "impact": "移动端和桌面混搭中不可感知，仅 contact sheet 400% 放大可见",
  "reasonForWaiver": "不影响当前 release 的视觉质量和 occlusion",
  "approvedBy": "<qa-or-art-owner>",
  "expiresAtOrFollowUp": "<release-or-ticket-id>"
}
```

## 最终结论规则

- `approved`：全部准入项通过，无 P0/P1，无未处理 P2，P3 已闭环记录。
- `rejected`：存在任一 P0/P1，或存在未清修且无豁免的 P2。
- `blocked by missing QA evidence`：缺少 contact sheet、mask 叠加、跨套装预览、四视口预览或 hash 证据，导致无法判断。

结论一旦写入后，如果 PNG、mask、template reference、contact sheet 或 manifest 关联 hash 变化，原结论自动失效，必须重新验收。
