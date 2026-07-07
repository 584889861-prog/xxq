# layers-production 准入说明

`layers-production` 只存放已经通过生产门禁的正式分层素材。这里的 PNG 会被当作 Web 混搭候选源处理，因此任何草稿、占位图、预览图或未审稿都不得放入本目录。

## PNG 硬性规格

- 正式 PNG 必须是 `1024x1024` transparent PNG，导出格式为 PNG RGBA，并保留完整画布坐标。
- 必须遵守：Do not trim、Do not crop、Do not resize、Do not shift coordinates。
- 导出后不得再次裁切、缩放、平移、重采样，或用任何方式改变原始画布坐标。
- 每个 item 的每个 part 必须同时提供 `idle`、`correct`、`cheer`、`thinking` 四姿态；不得用任一姿态复制改名冒充其他姿态。
- PNG 只能包含当前 item/part 的有效像素，不得含 body、face、skin、background、watermark、UI、shadow、preview frame、checkerboard。

## UI 可选门禁

只有真实 PNG 且 manifest 同时满足以下条件时，UI 才能选择该素材：

- `sourceMode: production-png`
- `approvalStatus: approved`
- `approvedForMixAndMatch: true`

任一条件缺失、为草稿状态或指向非正式路径时，都不得进入正式衣柜、混搭列表或默认装扮组合。

## QA 流程

进入 `approved` 前必须全部通过以下检查：

- validator：校验尺寸、透明通道、路径、四姿态完整性、坐标、mask、forbidden 区域、seam、hash 和文件体积。
- contact sheet：展示四姿态、单层预览、叠加母版预览、fitMask 和 forbiddenMask 预览，便于集中检查。
- manual review：人工检查混搭遮挡、边缘质量、坐标稳定性、风格一致性和题卡 UI 避让。

未通过 QA 的 PNG 不能标为 `approved`，也不能设置 `approvedForMixAndMatch: true`。validator、contact sheet 或 manual review 任一环节失败时，素材必须回到 draft 或清修状态。

## draft 与 production 分界

`layers-imagegen` 是 draft 区域，只用于候选生成、风格比较、局部参考和审稿流转。不得把 `layers-imagegen` 中未通过 QA 的 PNG 直接复制到 `layers-production`，也不得复制未审稿后冒充 production。

正式素材必须从草稿候选开始，完成清修、validator、contact sheet 和 manual review 后，再进入 `layers-production` 并同步 manifest 的生产状态。
