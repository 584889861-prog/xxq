# 看板娘换装 Task 5+ 并行执行计划

> 面向 agentic workers：执行本计划时使用 `superpowers:subagent-driven-development` 或 `superpowers:executing-plans`。本文件只描述 Task 5 起的并行矩阵；实际实现不得跳过 RED 验证、不得把临时素材标记为 approved、不得并行抢占 `apps/web/src/components/Live2DStudyCompanion.tsx` 或 `apps/web/src/styles.css`。

**目标：** 把 Task 5 起的看板娘换装工作拆成可并行派发的小任务，明确每项的文件所有权、验收、验证命令和阻塞条件。

**并行总览：**

- Wave 1、Wave 2、Wave 3 可同时启动；每个子任务写不同文件，按文件所有权隔离。
- Wave 4 进入 manifest 与 validator 契约，涉及同一 validator 文件的任务串行。
- Wave 5 是真实 golden outfit 生产链路，必须按 README、blocked placeholder、真实 PNG、validator/contact sheet 的顺序推进。
- Wave 6 是 UI 集成串行段，涉及 `Live2DStudyCompanion.tsx` 和 `styles.css` 的修改必须独占。
- Wave 7 在 Wave 6 可运行后验收；只读验收可并行，故障层处理改代码时串行。
- Wave 8 只做 Cubism 准备文档和契约，不开始真实模型制作。

---

## Task 5+ 可派发执行板

以下 Task 5+ 是当前派发用的权威执行板；下方 Wave 章节保留为详细背景、测试线索和旧任务映射。worker 只领取一个 Task，严格按“写入文件范围”编辑，不跨 Task 抢文件。

### 并发与串行拓扑

- **可并发启动：** Task 6、Task 7、Task 8、Task 9、Task 10、Task 11 是按 slot 拆分的 profile worker，分别负责 `hair`、`top`、`bottom`、`legwear`、`shoes`、`accessoryBack/accessoryFront`，只写各自 slot 文件。
- **可并发启动：** Task 12 资产覆盖审计、Task 13 prompt pack 生成、Task 14 contact sheet 计划、Task 18 浏览器验收 smoke、Task 19 Cubism/Live2D PSD 规范，均以只读输入或独立文档为边界。
- **局部并发：** Task 15 fit pass 可以按 slot 分批并行记录 `fit-checked` 与 `visually-reviewed`，但不得写 manifest approved，也不得复制 production。
- **必须串行：** Task 16 production 复制必须等 Task 15 QA pass；Task 17 manifest approved 标记必须等 fit pass、QA pass、production 文件存在且 validator 通过。
- **必须串行：** 涉及 `apps/web/src/components/Live2DStudyCompanion.tsx`、`apps/web/src/styles.css`、`apps/web/public/live2d/study-companion/wardrobe-manifest.json` 的真实写入不得与其他 worker 并发抢占。

### 2026-07-04 状态校正

- 当前 fit summary 已刷新为 `44/44` pass，`top/golden-placeholder-top` 已有四姿态 `layers-imagegen` 候选并通过 fit。
- `pink-sailor` 与 `chef-hat` 只做边界外 alpha 清理；`retro-garden`、`frilled-headband`、`rabbit-hood` 用 canonical 四姿态候选替换当前 draft 路径。它们只能进入 `fit-checked` 和视觉复核队列，不允许跳到 Task 16/17。
- `golden-placeholder-top` 当前证据来自 fit-safe `hoodie-backpack` 上衣的金色调色派生，审计文件为 `docs/superpowers/audits/2026-07-04-golden-placeholder-top-derived-candidate.json`；它可能继承 `hoodie-backpack` cheer 抬手袖子不随动作的视觉拒绝风险，这不是 production copy，也不是 manifest approval。
- Task 9 后续统一使用正式 slot 名 `legwear`；旧文档里的 `socks` 只作为用户口语/兼容别名，新增 profile 和 prompt pack 不再创建 `socks.json`。
- Task 11 不再把所有配饰塞进单一 `accessory`：背包、披风、尾巴等走 `accessoryBack`；手持物、前景包带、前景装饰走 `accessoryFront`；旧 `accessory` 只保留当前 manifest 兼容。
- `golden-placeholder-top` 后续仍必须经过视觉复核、production copy、manifest approval 和 production evidence；若视觉复核确认袖子动作风险，则按 rejected-regenerate 大回重试；已有内置生图探针连续失败，不能继续用失败样本 resize、padding、CSS 位移或生产批准。

### 批次状态机

每个衣物候选项必须按同一状态机推进，直到所有衣物完全匹配当前看板娘身体、pose、透明通道、遮挡关系和 UI 约束：

```text
candidate
  -> generated
  -> alpha-cleaned
  -> fit-checked
  -> visually-reviewed
  -> production-approved
       or rejected-regenerate -> candidate
```

- `candidate`：只有 slot profile、prompt、目标 drawOrder、覆盖范围和风险记录，没有可用图片。
- `generated`：已有草稿图片，仍只能进入 `layers-imagegen` 或审计目录，禁止出现在 production manifest approved 路径。
- `alpha-cleaned`：透明通道、边缘、画布尺寸、命名和敏感水印检查通过。
- `fit-checked`：与 base avatar 在所有目标 pose 上对齐，遮挡顺序符合 slot profile。
- `visually-reviewed`：人工或浏览器视图审核通过，记录 Pass/Fail、证据路径和问题级别。
- `production-approved`：只允许 Task 17 在 Task 16 完成后写入 approved manifest 标记。
- `rejected-regenerate`：任一阶段失败即回到 `candidate`，保留失败原因；同一 item 连续 3 轮失败触发大回重试，先改 slot profile 或 prompt pack，再重新生成。

### Task 5：批次状态机与 slot profile 基线

- **目标：** 建立 Task 6-17 共用的批次状态字段、slot profile 文件结构、命名规范和回退规则，避免后续 worker 用不同术语推进资产。
- **写入文件范围：**
  - Create/Modify: `docs/superpowers/audits/companion-dressup-batch-state.md`
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/README.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `apps/web/public/live2d/study-companion/layers-imagegen/**`
- **输入：** 本计划文件、现有 `wardrobe-manifest.json`、现有 validator 脚本、资产 QA runbook。
- **输出：** 一个可被 slot worker 引用的状态表；一个包含 `slotId`、`itemId`、`poseSet`、`drawOrderBand`、`coverageBox`、`state`、`failureReason`、`retryCount` 字段的 profile 约定。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('candidate', 'generated', 'alpha-cleaned', 'fit-checked', 'visually-reviewed', 'production-approved', 'rejected-regenerate', 'retryCount')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-batch-state.md','scripts/companion-wardrobe/slot-profiles/README.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing state/profile pattern: $requiredPattern"
    }
  }
  git diff --check -- docs/superpowers/audits/companion-dressup-batch-state.md scripts/companion-wardrobe/slot-profiles/README.md
  ```
- **失败回滚/大回重试条件：** 如果字段与 manifest validator 不兼容，只回滚本 Task 两个文件并重写字段表；如果下游两个以上 slot worker 反馈同一字段无法表达资产状态，进入大回重试，先冻结 Task 6-17，重开 Task 5 字段修订。

### Task 6：hair slot profile worker

- **目标：** 为 `hair` slot 拆出独立 profile，明确发型、刘海、后发、头顶装饰与 face/body 的遮挡关系。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/hair.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/hair.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `scripts/companion-wardrobe/slot-profiles/top.json`, `scripts/companion-wardrobe/slot-profiles/bottom.json`, `scripts/companion-wardrobe/slot-profiles/socks.json`, `scripts/companion-wardrobe/slot-profiles/shoes.json`, `scripts/companion-wardrobe/slot-profiles/accessory.json`
- **输入：** Task 5 profile 约定、base avatar 截图、现有 hair 类资产或候选描述、drawOrder band。
- **输出：** `slot: "hair"` 的 JSON profile；一份 hair QA 备注，列出发际线、耳侧、肩部、头顶边缘、四 pose 适配检查点。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); const profile=JSON.parse(fs.readFileSync('scripts/companion-wardrobe/slot-profiles/hair.json','utf8')); if(profile.slotId!=='hair') throw new Error('hair slotId mismatch'); if(!Array.isArray(profile.poseSet)||profile.poseSet.length===0) throw new Error('hair poseSet missing'); if(!profile.drawOrderBand) throw new Error('hair drawOrderBand missing');"
  $requiredPatterns = @('hair', 'candidate', 'fit-checked', 'visually-reviewed', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-slots/hair.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing hair audit pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/slot-profiles/hair.json docs/superpowers/audits/companion-dressup-slots/hair.md
  ```
- **失败回滚/大回重试条件：** 如果 hair profile 覆盖到 face/body 导致无法分层，只回滚 hair 两个输出文件；同一发型连续 3 轮 `rejected-regenerate` 时停止出图，先重写 hair `coverageBox`、negative prompt 和 drawOrder band。

### Task 7：top slot profile worker

- **目标：** 为 `top` slot 拆出独立 profile，覆盖上衣、袖子、领口、肩线和手臂遮挡关系。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/top.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/top.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `scripts/companion-wardrobe/slot-profiles/hair.json`, `scripts/companion-wardrobe/slot-profiles/bottom.json`, `scripts/companion-wardrobe/slot-profiles/socks.json`, `scripts/companion-wardrobe/slot-profiles/shoes.json`, `scripts/companion-wardrobe/slot-profiles/accessory.json`
- **输入：** Task 5 profile 约定、base avatar 上半身尺寸、现有 top 候选描述、与 accessory 的冲突清单。
- **输出：** `slot: "top"` 的 JSON profile；一份 top QA 备注，列出袖口、领口、腰线、手臂前后层级、四 pose 拉伸风险。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); const profile=JSON.parse(fs.readFileSync('scripts/companion-wardrobe/slot-profiles/top.json','utf8')); if(profile.slotId!=='top') throw new Error('top slotId mismatch'); if(!profile.coverageBox) throw new Error('top coverageBox missing'); if(!profile.drawOrderBand) throw new Error('top drawOrderBand missing');"
  $requiredPatterns = @('top', 'sleeve', 'collar', 'candidate', 'fit-checked', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-slots/top.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing top audit pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/slot-profiles/top.json docs/superpowers/audits/companion-dressup-slots/top.md
  ```
- **失败回滚/大回重试条件：** 如果 top 与 body base 混入不可分割像素，只回滚 top 输出；同一上衣连续 3 轮失败时暂停生成，重新拆 `sleeve`、`torso`、`collar` part 再回到 `candidate`。

### Task 8：bottom slot profile worker

- **目标：** 为 `bottom` slot 拆出独立 profile，覆盖裙装、裤装、腰部、腿部前后遮挡和坐标边界。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/bottom.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/bottom.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `scripts/companion-wardrobe/slot-profiles/hair.json`, `scripts/companion-wardrobe/slot-profiles/top.json`, `scripts/companion-wardrobe/slot-profiles/legwear.json`, `scripts/companion-wardrobe/slot-profiles/shoes.json`, `scripts/companion-wardrobe/slot-profiles/accessory-back.json`, `scripts/companion-wardrobe/slot-profiles/accessory-front.json`
- **输入：** Task 5 profile 约定、base avatar 下半身尺寸、top/bottom 接缝风险、legwear/shoes 层级范围。
- **输出：** `slot: "bottom"` 的 JSON profile；一份 bottom QA 备注，列出腰线、裙摆、裤脚、腿部遮挡、四 pose 变形风险。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); const profile=JSON.parse(fs.readFileSync('scripts/companion-wardrobe/slot-profiles/bottom.json','utf8')); if(profile.slotId!=='bottom') throw new Error('bottom slotId mismatch'); if(!profile.coverageBox) throw new Error('bottom coverageBox missing'); if(!profile.drawOrderBand) throw new Error('bottom drawOrderBand missing');"
  $requiredPatterns = @('bottom', 'waist', 'hem', 'candidate', 'alpha-cleaned', 'fit-checked', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-slots/bottom.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing bottom audit pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/slot-profiles/bottom.json docs/superpowers/audits/companion-dressup-slots/bottom.md
  ```
- **失败回滚/大回重试条件：** 如果 bottom 影响 legwear/shoes 可见性且无法通过 drawOrder 修正，只回滚 bottom 输出；连续 3 轮失败时拆分 skirt/pants 与 leg-occlusion part 后重试。

### Task 9：legwear slot profile worker

- **目标：** 为 `legwear` slot 拆出独立 profile，覆盖袜子、裤袜、袜口、腿部贴合、鞋口遮挡和透明边缘；`socks` 只作为旧口语别名，不创建正式 slot。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/legwear.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/legwear.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `scripts/companion-wardrobe/slot-profiles/hair.json`, `scripts/companion-wardrobe/slot-profiles/top.json`, `scripts/companion-wardrobe/slot-profiles/bottom.json`, `scripts/companion-wardrobe/slot-profiles/shoes.json`, `scripts/companion-wardrobe/slot-profiles/accessory-back.json`, `scripts/companion-wardrobe/slot-profiles/accessory-front.json`
- **输入：** Task 5 profile 约定、base avatar leg bounds、bottom 与 shoes profile 的只读版本。
- **输出：** `slot: "legwear"` 的 JSON profile；一份 legwear QA 备注，列出袜口高度、左右脚对称、鞋口遮挡和移动端缩放可见性。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); const profile=JSON.parse(fs.readFileSync('scripts/companion-wardrobe/slot-profiles/legwear.json','utf8')); if(profile.slotId!=='legwear') throw new Error('legwear slotId mismatch'); if(!profile.coverageBox) throw new Error('legwear coverageBox missing'); if(!profile.drawOrderBand) throw new Error('legwear drawOrderBand missing');"
  $requiredPatterns = @('legwear', 'socks alias', 'alpha', 'shoe', 'candidate', 'fit-checked', 'visually-reviewed', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-slots/legwear.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing legwear audit pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/slot-profiles/legwear.json docs/superpowers/audits/companion-dressup-slots/legwear.md
  ```
- **失败回滚/大回重试条件：** 如果 legwear 被 bottom 或 shoes 完全遮挡导致无有效展示，只回滚 legwear 输出；连续 3 轮失败时调整袜口高度和 shoes overlap 策略后回到 `candidate`。

### Task 10：shoes slot profile worker

- **目标：** 为 `shoes` slot 拆出独立 profile，覆盖鞋型、鞋底、左右脚落点、legwear 重叠和画布底部边界。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/shoes.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/shoes.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `scripts/companion-wardrobe/slot-profiles/hair.json`, `scripts/companion-wardrobe/slot-profiles/top.json`, `scripts/companion-wardrobe/slot-profiles/bottom.json`, `scripts/companion-wardrobe/slot-profiles/legwear.json`, `scripts/companion-wardrobe/slot-profiles/accessory-back.json`, `scripts/companion-wardrobe/slot-profiles/accessory-front.json`
- **输入：** Task 5 profile 约定、base avatar foot bounds、legwear profile 的只读版本、移动端最小可见尺寸要求。
- **输出：** `slot: "shoes"` 的 JSON profile；一份 shoes QA 备注，列出鞋底不裁切、鞋口遮挡、左右脚比例和四 pose 底部安全边距。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); const profile=JSON.parse(fs.readFileSync('scripts/companion-wardrobe/slot-profiles/shoes.json','utf8')); if(profile.slotId!=='shoes') throw new Error('shoes slotId mismatch'); if(!profile.coverageBox) throw new Error('shoes coverageBox missing'); if(!profile.drawOrderBand) throw new Error('shoes drawOrderBand missing');"
  $requiredPatterns = @('shoes', 'foot', 'legwear', 'candidate', 'alpha-cleaned', 'fit-checked', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-slots/shoes.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing shoes audit pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/slot-profiles/shoes.json docs/superpowers/audits/companion-dressup-slots/shoes.md
  ```
- **失败回滚/大回重试条件：** 如果 shoes 触底裁切或左右脚比例无法修正，只回滚 shoes 输出；连续 3 轮失败时降低鞋底厚度、扩大底部 bleed，再回到 `candidate`。

### Task 11：accessoryBack/accessoryFront slot profile workers

- **目标：** 为 `accessoryBack` 与 `accessoryFront` 拆出独立 profile，覆盖背包后片、披风、尾巴、手持物、前景包带和前景装饰与其他 slot 的冲突规则；旧 `accessory` 只作为当前 manifest 兼容层。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/accessory-back.json`
  - Create/Modify: `scripts/companion-wardrobe/slot-profiles/accessory-front.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/accessory-back.md`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-slots/accessory-front.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `scripts/companion-wardrobe/slot-profiles/hair.json`, `scripts/companion-wardrobe/slot-profiles/top.json`, `scripts/companion-wardrobe/slot-profiles/bottom.json`, `scripts/companion-wardrobe/slot-profiles/legwear.json`, `scripts/companion-wardrobe/slot-profiles/shoes.json`
- **输入：** Task 5 profile 约定、现有 accessory 候选描述、hair/top/body 冲突清单、`requires/conflicts/replacesSlots` 规则。
- **输出：** `slot: "accessoryBack"` 与 `slot: "accessoryFront"` 两份 JSON profile；两份 QA 备注分别列出冲突、依赖、替换槽位、手持物遮挡和安全路径约束。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); for (const slotId of ['accessoryBack','accessoryFront']) { const fileName=slotId==='accessoryBack'?'accessory-back.json':'accessory-front.json'; const profile=JSON.parse(fs.readFileSync(`scripts/companion-wardrobe/slot-profiles/${fileName}`,'utf8')); if(profile.slotId!==slotId) throw new Error(`${slotId} slotId mismatch`); if(!profile.drawOrderBand) throw new Error(`${slotId} drawOrderBand missing`); if(!Array.isArray(profile.compatibilityRules)) throw new Error(`${slotId} compatibilityRules missing`); }"
  $accessoryProfileFiles = @(
    'docs/superpowers/audits/companion-dressup-slots/accessory-back.md',
    'docs/superpowers/audits/companion-dressup-slots/accessory-front.md'
  )
  $requiredPatterns = @('accessory', 'conflicts', 'requires', 'candidate', 'fit-checked', 'visually-reviewed', 'rejected-regenerate')
  foreach ($accessoryProfileFile in $accessoryProfileFiles) {
    foreach ($requiredPattern in $requiredPatterns) {
      if (-not (Select-String -Path $accessoryProfileFile -Pattern $requiredPattern -SimpleMatch -Quiet)) {
        throw "Missing accessory audit pattern in ${accessoryProfileFile}: $requiredPattern"
      }
    }
  }
  git diff --check -- scripts/companion-wardrobe/slot-profiles/accessory-back.json scripts/companion-wardrobe/slot-profiles/accessory-front.json docs/superpowers/audits/companion-dressup-slots/accessory-back.md docs/superpowers/audits/companion-dressup-slots/accessory-front.md
  ```
- **失败回滚/大回重试条件：** 如果 accessoryBack 或 accessoryFront 需要覆盖多个 slot 且规则无法表达，只回滚对应输出；连续 3 轮失败时拆成更小 accessory subtype，重新定义 conflicts/replacesSlots 后回到 `candidate`。

### Task 12：资产覆盖审计 worker

- **目标：** 审计现有 manifest、imagegen、production、slot profile 草案的覆盖缺口，输出可派发的缺图清单。
- **写入文件范围：**
  - Create/Modify: `docs/superpowers/audits/companion-dressup-asset-coverage.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/**/*.png`, `scripts/companion-wardrobe/slot-profiles/*.json`
- **输入：** 现有 `wardrobe-manifest.json`、`layers-imagegen` 文件列表、`layers-production` 文件列表、Task 6-11 slot profiles 的当前可用版本。
- **输出：** 按 slot/pose/item/state 分组的覆盖矩阵；每个缺口标记 `candidate`、`generated`、`alpha-cleaned`、`fit-checked`、`visually-reviewed`、`production-approved` 或 `rejected-regenerate`。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('hair', 'top', 'bottom', 'legwear', 'shoes', 'accessoryBack', 'accessoryFront', 'candidate', 'generated', 'alpha-cleaned', 'fit-checked', 'visually-reviewed', 'production-approved', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-asset-coverage.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing coverage pattern: $requiredPattern"
    }
  }
  git diff --check -- docs/superpowers/audits/companion-dressup-asset-coverage.md
  ```
- **失败回滚/大回重试条件：** 如果审计发现 manifest 与文件系统状态不一致，只更新审计报告，不改 manifest；如果 30% 以上条目无法归类，停止下游 production 复制并要求 Task 5 状态字段大回重试。

### Task 13：prompt pack 生成 worker

- **目标：** 基于 Task 6-11 slot profiles 生成可复用 prompt pack，保证每个 slot 的生成输入可追溯、可重试。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json`
  - Create/Modify: `scripts/companion-wardrobe/prompt-packs/README.md`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-prompt-pack-review.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/**/*.png`, `scripts/companion-wardrobe/slot-profiles/*.json`
- **输入：** Task 5 profile 约定、Task 6-11 slot profile 当前版本、image generation spec、negative prompt 安全约束。
- **输出：** 包含 `hair/top/bottom/legwear/shoes/accessoryBack/accessoryFront` 的 prompt pack；每条 prompt 输出路径只允许指向 `layers-imagegen` 或审计草稿路径，默认状态为 `candidate` 或 `generated`。
- **验证命令：**
  ```powershell
  node -e "const fs=require('node:fs'); const pack=JSON.parse(fs.readFileSync('scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json','utf8')); for (const slotId of ['hair','top','bottom','legwear','shoes','accessoryBack','accessoryFront']) { if (!pack.slots?.[slotId]) throw new Error('Missing prompt slot: '+slotId); } if (JSON.stringify(pack).includes('layers-production')) throw new Error('Prompt pack must not target layers-production');"
  $requiredPatterns = @('negativePrompt', 'transparent', 'full canvas', 'candidate', 'generated', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'scripts/companion-wardrobe/prompt-packs/README.md','docs/superpowers/audits/companion-dressup-prompt-pack-review.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing prompt pack pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json scripts/companion-wardrobe/prompt-packs/README.md docs/superpowers/audits/companion-dressup-prompt-pack-review.md
  ```
- **失败回滚/大回重试条件：** 如果 prompt pack 直接指向 production 或省略 negative prompt，只回滚本 Task 输出；如果两个以上 slot 生成结果连续 3 轮进入 `rejected-regenerate`，先大回重试 prompt 模板，不继续消耗生成批次。

### Task 14：contact sheet worker

- **目标：** 生成或更新 contact sheet 计划与索引，让 fit pass 和视觉审核能按批次对比所有 slot/pose/item。
- **写入文件范围：**
  - Create/Modify: `scripts/companion-wardrobe/generate-companion-contact-sheet.mjs`
  - Create/Modify: `scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-contact-sheet-index.md`
  - Create/Modify: `docs/superpowers/audits/contact-sheets/**`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `apps/web/public/live2d/study-companion/layers-imagegen/**`
- **输入：** Task 12 覆盖矩阵、`generated` 或 `alpha-cleaned` 资产路径、base avatar 参考图、slot profile drawOrder。
- **输出：** 稳定排序的 contact sheet plan；按 slot/pose/item 记录的索引；可用于视觉审核的 contact sheet 文件或占位索引。
- **验证命令：**
  ```powershell
  node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs
  $requiredPatterns = @('contact sheet', 'hair', 'top', 'bottom', 'legwear', 'shoes', 'accessoryBack', 'accessoryFront', 'generated', 'alpha-cleaned', 'fit-checked')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-contact-sheet-index.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing contact sheet pattern: $requiredPattern"
    }
  }
  git diff --check -- scripts/companion-wardrobe/generate-companion-contact-sheet.mjs scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs docs/superpowers/audits/companion-dressup-contact-sheet-index.md docs/superpowers/audits/contact-sheets
  ```
- **失败回滚/大回重试条件：** 如果 contact sheet 排序不稳定或无法复现，只回滚本 Task 脚本和索引；如果源图尺寸/alpha 问题导致 contact sheet 无法判断，退回 Task 12 标记为 `rejected-regenerate`，不得跳过审核。

### Task 15：fit pass 与视觉审核 worker

- **目标：** 对每个 slot 的 `alpha-cleaned` 候选进行 fit check 和视觉审核，产出可用于 Task 16/17 的 QA pass 证据。
- **写入文件范围：**
  - Create/Modify: `docs/superpowers/audits/companion-dressup-fit-pass.md`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-visual-review.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-production/**`, `apps/web/public/live2d/study-companion/layers-imagegen/**`
- **输入：** Task 12 覆盖矩阵、Task 14 contact sheets、slot profiles、base avatar、alpha-cleaned 候选。
- **输出：** 每个 item 的 `fit-checked` 结果、`visually-reviewed` Pass/Fail、P0/P1/P2/P3 问题、是否允许进入 Task 16 production copy。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('fit-checked', 'visually-reviewed', 'P0', 'P1', 'P2', 'P3', 'hair', 'top', 'bottom', 'legwear', 'shoes', 'accessoryBack', 'accessoryFront', 'rejected-regenerate')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-fit-pass.md','docs/superpowers/audits/companion-dressup-visual-review.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing fit/visual review pattern: $requiredPattern"
    }
  }
  git diff --check -- docs/superpowers/audits/companion-dressup-fit-pass.md docs/superpowers/audits/companion-dressup-visual-review.md
  ```
- **失败回滚/大回重试条件：** 如果发现 P0/P1 视觉问题，只在审核文档标记 `rejected-regenerate`，不改图片和 manifest；同一 slot 超过 3 个 item 失败时停止该 slot 后续 QA，回到对应 Task 6-11 重新定义 profile。

### Task 15-G：golden-placeholder-top 原生透明 PNG 生成 worker

- **目标：** 补齐 `golden-placeholder-top` 的 `idle/correct/cheer/thinking` 四姿态 `1024x1024` 透明 `PNG RGBA` 上衣层，让唯一剩余 fit blocker 进入可审核状态。
- **写入文件范围：**
  - Create/Modify: `apps/web/public/live2d/study-companion/layers-imagegen/top/golden-placeholder-top/q-companion-idle.png`
  - Create/Modify: `apps/web/public/live2d/study-companion/layers-imagegen/top/golden-placeholder-top/q-companion-correct.png`
  - Create/Modify: `apps/web/public/live2d/study-companion/layers-imagegen/top/golden-placeholder-top/q-companion-cheer.png`
  - Create/Modify: `apps/web/public/live2d/study-companion/layers-imagegen/top/golden-placeholder-top/q-companion-thinking.png`
  - Create/Modify: `docs/superpowers/audits/fit-top-golden-placeholder-top.json`
  - Create/Modify: `docs/superpowers/audits/<batch-id>-golden-placeholder-top-native-transparent-qa.json`
- **不得触碰的文件：** `apps/web/public/live2d/study-companion/layers-production/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/src/**`
- **输入：** `docs/superpowers/audits/regeneration-batches/2026-07-03-top-golden-placeholder-top-regenerate-v001.json`、`docs/superpowers/audits/2026-07-04-top-golden-placeholder-top-v006-generator-failure.json`、base 四姿态、top slot fit bounds。
- **生成方式硬约束：**
  - 必须使用可输出原生透明 PNG 的授权 CLI/API 或人工美术交付；当前内置生图探针已连续输出 `1254x1254` RGB 或缺 alpha，不能继续同路径重试。
  - 输出必须是 isolated top layer：无身体、无皮肤、无脸、无手、无腿、无裙裤、无背景、无阴影、无棋盘格。
  - 不允许把失败样本 resize、pad、crop、CSS 位移或手动塞入 production。
  - 若需要参考人体几何，只能使用 `base/q-companion-base-<pose>.png` 和 manifest anchors；不得生成裸、透明人体或无衣身体补全图。
- **验证命令：**
  ```powershell
  node scripts/companion-wardrobe/verify-companion-wardrobe-fit.mjs --slot top --asset-dir apps/web/public/live2d/study-companion/layers-imagegen/top/golden-placeholder-top --out docs/superpowers/audits/fit-top-golden-placeholder-top.json
  node scripts/companion-wardrobe/create-companion-candidate-evidence.mjs --item golden-placeholder-top
  node scripts/companion-wardrobe/validate-companion-production-readiness.mjs --out docs/superpowers/audits/companion-dressup-production-readiness.json
  git diff --check -- apps/web/public/live2d/study-companion/layers-imagegen/top/golden-placeholder-top docs/superpowers/audits/fit-top-golden-placeholder-top.json docs/superpowers/audits/companion-dressup-production-readiness.json
  ```
- **失败回滚/大回重试条件：** 任一 pose 出现非 `1024x1024`、缺 alpha、背景、身体皮肤、canvas edge、bbox outside、hand/knee/face contamination 或四姿态风格不一致，整批 `rejected-regenerate`；同一生成方式连续 2 次失败时停止，先重写 prompt pack 和 top slot profile。

### Task 16：QA pass 后 production 复制 worker

- **目标：** 只把 Task 15 明确 QA pass 的真实 PNG 复制到 `layers-production`，不做 manifest approved 标记。
- **写入文件范围：**
  - Create/Modify: `apps/web/public/live2d/study-companion/layers-production/**`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-production-copy-log.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-imagegen/**`, `scripts/companion-wardrobe/slot-profiles/**`
- **输入：** Task 15 QA pass 清单、alpha-cleaned 源图、production README、命名规范。
- **输出：** production PNG 文件；复制日志，逐项记录来源、目标、checksum、slot、pose、QA pass 证据。
- **验证命令：**
  ```powershell
  python scripts/companion-wardrobe/validate-imagegen-wardrobe-layers.py
  $requiredPatterns = @('QA pass', 'checksum', 'layers-production', 'hair', 'top', 'bottom', 'legwear', 'shoes', 'accessoryBack', 'accessoryFront')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-production-copy-log.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing production copy log pattern: $requiredPattern"
    }
  }
  git diff --check -- apps/web/public/live2d/study-companion/layers-production docs/superpowers/audits/companion-dressup-production-copy-log.md
  ```
- **失败回滚/大回重试条件：** 如果 production 目录出现未通过 QA 的文件，删除仅本 Task 新增的 production 文件并回滚复制日志对应项；如果 validator 连续两次因同类 alpha/尺寸问题失败，停止复制并回到 Task 13/14/15 大回重试。

### Task 17：manifest approved 标记 worker

- **目标：** 在 production 文件存在且 validator 通过后，才把 manifest item 标记为 approved 和 production-png。
- **写入文件范围：**
  - Create/Modify: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-manifest-approval-log.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/layers-production/**`, `apps/web/public/live2d/study-companion/layers-imagegen/**`, `scripts/companion-wardrobe/slot-profiles/**`
- **输入：** Task 15 `fit-checked`/`visually-reviewed` pass 证据、Task 16 production copy log、validator 输出、manifest 契约。
- **输出：** manifest 中对应 item 的 `approvalStatus: "approved"`、`sourceMode: "production-png"`、`approvedForMixAndMatch: true`；审批日志记录每个字段变化和证据链接。
- **验证命令：**
  ```powershell
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  $requiredPatterns = @('approvalStatus', 'approved', 'production-png', 'approvedForMixAndMatch', 'fit-checked', 'visually-reviewed', 'layers-production')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-manifest-approval-log.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing manifest approval log pattern: $requiredPattern"
    }
  }
  git diff --check -- apps/web/public/live2d/study-companion/wardrobe-manifest.json docs/superpowers/audits/companion-dressup-manifest-approval-log.md
  ```
- **失败回滚/大回重试条件：** 如果任何 approved item 缺少 production 文件或 QA 证据，只回滚该 item 的 manifest 字段和日志项；如果 manifest schema 变更导致 validator 失败，停止审批并转交 manifest contract worker，不手写绕过。

### Task 18：浏览器验收 worker

- **目标：** 用真实页面验证衣柜、看板娘图层、练习流和移动端布局；smoke 可并发，最终 production 验收必须等 Task 17。
- **写入文件范围：**
  - Create/Modify: `docs/superpowers/audits/companion-dressup-browser-acceptance.md`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-browser-screenshots/**`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/**`, `scripts/**`
- **输入：** 当前可运行前端、Task 15/16/17 当前状态、常用视口要求、`/practice` 关键流程。
- **输出：** `1920x1080`、`1366x768`、`390x844`、`414x896`、`375x667` 的 Pass/Fail 记录；默认状态、衣柜打开、切题、答题卡、解析、AI loading、资源失败的结果。
- **验证命令：**
  ```powershell
  npm run dev:web
  $requiredPatterns = @('1920x1080', '1366x768', '390x844', '414x896', '375x667', '/practice', 'P0', 'P1', 'P2', 'P3', 'Pass', 'Fail')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-browser-acceptance.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing browser acceptance pattern: $requiredPattern"
    }
  }
  git diff --check -- docs/superpowers/audits/companion-dressup-browser-acceptance.md docs/superpowers/audits/companion-dressup-browser-screenshots
  ```
- **失败回滚/大回重试条件：** 如果 smoke 失败，只记录问题并分派到对应 UI/asset worker，不直接改代码；如果最终 production 验收出现 P0/P1，冻结 Task 17 approved 扩大范围，相关 item 回到 `rejected-regenerate` 或 UI 串行修复。

### Task 19：Cubism/Live2D PSD 规范 worker

- **目标：** 并行产出 Cubism/Live2D PSD 分层、命名、fallback 和停止门规范，不开始真实模型制作。
- **写入文件范围：**
  - Create/Modify: `docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md`
  - Create/Modify: `docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md`
  - Create/Modify: `docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**`, `apps/web/public/live2d/shizuku/**`, `package.json`, `package-lock.json`, `*.psd`, `*.moc3`, `*.model3.json`
- **输入：** 当前 manifest slot/part、Task 6-11 slot profiles、Web layered fallback 约束、第三方资源授权边界。
- **输出：** PSD layer tree、manifest slot 到 Cubism part/parameter 的映射表、runtime fallback 契约、真实 Cubism 制作停止门。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('PSD', 'Cubism', 'Live2D', 'fallback', 'hair', 'top', 'bottom', 'socks', 'shoes', 'accessory', 'Do not start real Cubism model production before Web layered wardrobe is stable.')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md','docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md','docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing Cubism spec pattern: $requiredPattern"
    }
  }
  $forbiddenCubismFiles = @(git status --porcelain --untracked-files=all | Where-Object { $_ -match '\.(psd|moc3)$|\.model3\.json$|package-lock\.json|package\.json' })
  if ($forbiddenCubismFiles.Count -gt 0) {
    $forbiddenCubismFiles
    throw 'Forbidden Cubism runtime/model/dependency file changed'
  }
  git diff --check -- docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md
  ```
- **失败回滚/大回重试条件：** 如果规范暗示可立即接入 Cubism runtime 或新增模型文件，回滚本 Task 输出并重写停止门；如果 slot profile 仍不稳定，只保留 fallback 契约，不进入 PSD 制作细节。

### Task 20：outfits 动作母源与 source-pixel extraction worker

- **目标：** 以 `apps/web/public/live2d/study-companion/outfits/**/q-companion-<pose>.png` 为动作、服装纹理、表情气质和材质母源，重做更灵动、可爱、俏皮的非性化 Q 版学习伙伴四姿态；避免所有套装动作过于一致或呆板。
- **写入文件范围：**
  - Create/Modify: `docs/superpowers/audits/companion-dressup-outfit-action-regeneration-plan.md`
  - Create/Modify: `docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json`
  - Create/Modify: `docs/superpowers/audits/imagegen-request-packages/**`
  - Create/Modify: `scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs`
  - Create/Modify: `scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.test.mjs`
  - Create/Modify: `scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs`
  - Create/Modify: `scripts/companion-wardrobe/create-companion-regeneration-request-package.test.mjs`
- **不得触碰的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/layers-production/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `*.psd`, `*.moc3`, `*.model3.json`
- **输入：** `apps/web/public/live2d/study-companion/outfits/**`、`apps/web/public/live2d/study-companion/base/q-companion-base-<pose>.png`、`wardrobe-manifest.templateAnchors`、PS 剥离/overlay 证据、`companion-dressup-outfit-extraction-source-map.json`。
- **输出：** 每个 item 的 full outfit source、PS extraction reference、safe base pose、anchors、fit mask 和 imagegen request package；request package 必须把 `outfits/**` 标记为 source-image-edit target 和可见衣物像素权威，不得作为 loose reference、style sample 或 redraw target。
- **动作要求：**
  - `idle`：轻微侧身、小幅摆手、眨眼感或自然重心变化。
  - `correct`：轻快肯定动作，例如小拳头、点头、开心前倾，不遮挡题目。
  - `cheer`：明确高举、跳跃感或元气庆祝；袖子、裙摆、背包和发饰必须跟随动作。
  - `thinking`：歪头、托腮、小步内扣或认真思考感；动作不能影响答题输入区域。
- **PS 拆解规则：**
  - PS 只负责从 full outfit 剥离衣物、饰品、纹理、边缘和遮挡参考，输出 reference-only 切片、mask、overlay、PSD 审图证据。
  - PS 剥离图不得直接复制进 `layers-production`，不得通过缩放、平移、裁切、CSS 或 manifest 偏移冒充修复。
- **source-pixel 提取规则：**
  - 输入必须包含逐 pose 匹配的 full outfit source、PS extraction reference、safe base pose、anchors、fit mask、PS overlay rejection evidence。
  - 输出必须是 `1024x1024` transparent PNG isolated wardrobe layer，不能是整身合成图、商品衣物图或完整可穿戴空衣服。
  - `outfits/**` 是可见衣物像素权威；非透明输出像素必须来自 full outfit source 的同坐标采样。
  - 几何权威只来自 `base/q-companion-base-<pose>.png` 和 `wardrobe-manifest.templateAnchors`；PS 剥离图只提供 mask、overlay 和人工审图证据。
  - 删除人物主体后的透明洞必须保持透明；禁止补画后领口、后袖口、袖筒内侧、反面布料或任何被身体遮挡的隐藏衣物。
  - 如果源图不匹配 pose、缺少目标衣物可见像素，或执行器不能做真正 source-image edit，必须返回 `source-image-mismatch` 或 `source-edit-not-supported`，不得生成替代衣物。
- **安全边界：**
  - 禁止生成裸、无衣、内衣态、透明人体、皮肤细节人体或脱衣后的身体补全。
  - “补充人体框架”只能写作 `neutral opaque base`、`opaque bodysuit reference` 或已有 base art 的安全姿态框架；该框架只作为 geometry authority，不进入 production 衣物层。
- **验证命令：**
  ```powershell
  node --check scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs
  node --check scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs
  node --test scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.test.mjs scripts/companion-wardrobe/create-companion-regeneration-request-package.test.mjs
  node scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs
  node scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs
  $requiredPatterns = @('outfits', 'texture-reference-only', 'neutral opaque base', 'nudeOrUndressedBaseGenerationAllowed', 'photoshop-overlay-rejection-evidence', 'geometryAuthority')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json','docs/superpowers/audits/imagegen-request-packages/**/*.json' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing outfit action regeneration pattern: $requiredPattern"
    }
  }
  git diff --check -- docs/superpowers/audits/companion-dressup-outfit-extraction-source-map.json docs/superpowers/audits/imagegen-request-packages scripts/companion-wardrobe/create-companion-outfit-extraction-source-map.mjs scripts/companion-wardrobe/create-companion-regeneration-request-package.mjs
  ```
- **失败回滚/大回重试条件：** 如果候选仍复用呆板站姿、衣物不跟随动作、带身体/皮肤、整身合成、依赖 PS/CSS 位移修补、补画后领口/后袖口或存在非源像素衣物，标记 `source-image-mismatch` 或 `source-edit-not-supported`；同一 item 连续失败时先检查母源、fit mask、source-edit policy 和删除 mask，不得以 prompt 重写授权重绘、重生或补全衣物。

---

## Wave 1：前端纯内核并行

本 wave 的子任务写不同前端内核文件，可与 Wave 2、Wave 3 同时派发。

### W1-A：renderPlan core 追加强化

- **目标：** 强化 `createWardrobeRenderPlan`，确保只渲染 approved production item，base layer 固定最底层，`drawOrder` 是唯一排序来源，并覆盖缺失 part image 的边界。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
  - Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/types.ts`, `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 在 `renderPlan.test.ts` 增加用例：draft item、reviewing item、missing imagePattern 均不进入 `layers`；同 slot 多 part 按 `drawOrder` 升序；base layer 始终第一项且 `drawOrder` 为 `0`。运行 `npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts` 应先失败。
- **GREEN 实现内容：** 在 `renderPlan.ts` 内提取 `isRenderableWardrobeItem`、`sortWardrobeLayersByDrawOrder` 两个具名函数；只允许 `sourceMode === 'production-png'`、`approvalStatus === 'approved'`、`approvedForMixAndMatch === true` 的 item 生成 layer；缺少 `imagePattern` 的 part 直接跳过。
- **验收：** 测试断言不依赖数组原始插入顺序；测试中出现乱序 part fixture，最终 layer 顺序仍由 `drawOrder` 决定。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** `renderPlan.ts` 已被 Wave 6 integration worker 修改；此时暂停并交给 coordinator 合并。

### W1-B：compatibility core

- **目标：** 新增纯函数解析 wardrobe selection 的依赖、冲突、替换槽位，并返回可展示的冲突原因。
- **文件所有权：**
  - Create: `apps/web/src/components/live2d-companion/wardrobe/compatibility.ts`
  - Modify: 无
  - Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/types.ts`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 新增 `compatibility.test.ts`，覆盖 `requires` 未满足、`conflicts` 命中、`replacesSlots` 清理被替换槽位、无冲突时返回原 selection。运行 `npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts` 应先失败。
- **GREEN 实现内容：** 导出 `resolveWardrobeSelectionCompatibility({ manifest, selection })`，返回 `{ selection, conflicts, removedSlotIds }`；使用描述性字段名，不写 UI 文案拼接。
- **验收：** 一个 item 同时包含 `requires` 与 `conflicts` 时，结果包含两类 conflict code；函数不修改传入对象。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** `types.ts` 中 `WardrobeItemDefinition` 字段发生不兼容改名。

### W1-C：preload queue

- **目标：** 新增确定性的图片预加载队列，当前 pose 优先，idle fallback 第二，去重并过滤非法路径。
- **文件所有权：**
  - Create: `apps/web/src/components/live2d-companion/wardrobe/preload.ts`
  - Modify: 无
  - Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`, `apps/web/src/components/live2d-companion/wardrobe/types.ts`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- **RED 测试或文档校验：** 新增 `preload.test.ts`，覆盖重复 imagePattern、当前 pose 等于 idle、非法远端 URL 抛错、空数组返回空队列。运行 `npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts` 应先失败。
- **GREEN 实现内容：** 导出 `createWardrobePreloadQueue({ currentPose, imagePatterns })`；复用 `resolveWardrobeImagePath`；用 `Set` 保持稳定去重顺序。
- **验收：** 对 `cheer` 输入输出顺序为 `cheer` 后 `idle`；对 `idle` 输入只输出一次 idle。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** `resolveWardrobeImagePath` 改名或移动；先同步 import。

### W1-D：manifest loader/cache

- **目标：** 新增 manifest 加载与内存缓存层，避免 UI 组件直接 fetch 与重复解析 manifest。
- **文件所有权：**
  - Create: `apps/web/src/components/live2d-companion/wardrobe/manifestLoader.ts`
  - Modify: 无
  - Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- **RED 测试或文档校验：** 新增 `manifestLoader.test.ts`，mock `fetch` 两次调用，断言同一 URL 只 fetch 一次；返回非 2xx 时抛出包含 status 的错误；JSON 结构非法时抛出 normalize 错误。运行 `npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts` 应先失败。
- **GREEN 实现内容：** 导出 `loadWardrobeManifest({ manifestUrl, fetchImpl })` 与 `clearWardrobeManifestCache()`；缓存 key 使用 manifest URL；错误信息不包含 Cookie、token 或完整请求头。
- **验收：** 并发两次加载同一 URL 共享同一个 Promise；失败请求不污染缓存。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** 项目测试环境缺少 fetch mock；先在测试内提供局部 `fetchImpl`，不改全局测试配置。

---

## Wave 2：资产生产规范与工具并行

本 wave 与 Wave 1 前端纯内核可并行；写 docs、脚本和 public README，不触碰前端组件。

### W2-A：image generation spec 落地

- **目标：** 固化 AI 出图规格，禁止把 imagegen 图直接当 production approved 资产。
- **文件所有权：**
  - Create: `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`
  - Modify: 无
  - Test: 无
  - Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `scripts/companion-wardrobe/validate-imagegen-wardrobe-layers.py`
- **不允许修改的文件：** `apps/web/src/**`, `scripts/companion-wardrobe/*.mjs`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 文档创建后运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** 文档写明 1024x1024、透明背景、完整画布、不裁切、四 pose、命名规则、草稿状态、人工审核门槛、不得写入 `layers-production` 的条件。
- **验收：** 文档明确 `layers-imagegen` 是 draft 来源，`layers-production` 只接收人工审核通过的 PNG。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('1024', 'transparent', 'full canvas', 'draft', 'not approved', 'layers-imagegen', 'layers-production')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** explorer
- **阻塞条件：** `docs/superpowers/specs` 不存在；先创建目录，不修改其他文件。

### W2-B：prompt pack JSON/Markdown 模板

- **目标：** 建立可复用 prompt pack，分别给机器可读 JSON 和人工可读 Markdown 模板。
- **文件所有权：**
  - Create: `scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json`, `scripts/companion-wardrobe/prompt-packs/README.md`
  - Modify: 无
  - Test: 无
  - Read: `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
- **RED 测试或文档校验：** 创建 JSON 后运行 `node -e "JSON.parse(require('node:fs').readFileSync('scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json','utf8')); console.log('json ok')"`；Markdown 运行验证命令中的逐项关键词脚本，任一关键词缺失必须失败。
- **GREEN 实现内容：** JSON 包含 `version`、`canvas`、`poses`、`slots`、`positivePromptTemplate`、`negativePrompt`、`outputPathPattern`；README 给出每个字段用途和一条完整生成样例。
- **验收：** `outputPathPattern` 只能指向 `/live2d/study-companion/layers-imagegen/`；README 明确生成结果进入 draft 审核。
- **验证命令：**
  ```powershell
  node -e "JSON.parse(require('node:fs').readFileSync('scripts/companion-wardrobe/prompt-packs/companion-wardrobe-prompts.json','utf8')); console.log('json ok')"
  $requiredPatterns = @('negativePrompt', 'pose', 'slot', 'transparent', 'full canvas')
  $promptPackFiles = @(Get-ChildItem -LiteralPath 'scripts/companion-wardrobe/prompt-packs' -File -Recurse)
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not ($promptPackFiles | Select-String -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W2-A spec 未创建时，先从本计划字段生成模板；W2-A 合并后再校验术语一致。

### W2-C：production README

- **目标：** 为 `layers-production` 建立准入规则，避免草稿图或占位图混入正式目录。
- **文件所有权：**
  - Create: `apps/web/public/live2d/study-companion/layers-production/README.md`
  - Modify: 无
  - Test: 无
  - Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **不允许修改的文件：** `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/layers-imagegen/**`, `apps/web/src/**`
- **RED 测试或文档校验：** 运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** README 写明完整画布、透明 PNG、四 pose、不得裁切、不得含 body/face/watermark/UI、必须通过 validator/contact sheet/人工审核。
- **验收：** README 明确只有 `approvalStatus: "approved"` 且 `sourceMode: "production-png"` 的真实 PNG 可被 UI 选择。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('1024x1024', 'Do not trim', 'approved', 'validator', 'contact sheet', 'manual review')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'apps/web/public/live2d/study-companion/layers-production/README.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** 目标目录不存在；只创建该目录和 README，不添加 PNG。

### W2-D：contact sheet plan generator

- **目标：** 新增 deterministic contact sheet plan 生成器，先输出组合计划，不在此任务合成图片。
- **文件所有权：**
  - Create: `scripts/companion-wardrobe/generate-companion-contact-sheet.mjs`, `scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs`
  - Modify: 无
  - Test: `scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs`
  - Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**/*.png`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 测试 `createContactSheetPlan({ poses, combinations })` 输出稳定 id 顺序：`default-idle`、`default-correct`、`mix-1-idle`、`mix-1-correct`。运行 `node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs` 应先失败。
- **GREEN 实现内容：** 导出 `createContactSheetPlan`；CLI 可读 manifest 与组合 JSON，输出到 stdout；不写临时图片。
- **验收：** 同样输入连续运行输出完全一致；组合 id 与 pose 拼接稳定。
- **验证命令：**
  ```powershell
  node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** implementation
- **阻塞条件：** 需要真实图片合成时转交 Wave 5-D，不扩张本任务范围。

### W2-E：asset QA runbook

- **目标：** 建立资产人工验收手册，覆盖遮挡、边缘、透明通道、pose 一致性和失败记录格式。
- **文件所有权：**
  - Create: `docs/superpowers/audits/companion-dressup-asset-qa-runbook.md`
  - Modify: 无
  - Test: 无
  - Read: `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`, `apps/web/public/live2d/study-companion/layers-production/README.md`
- **不允许修改的文件：** `apps/web/src/**`, `scripts/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** runbook 给出按严重级别记录问题、按 pose 检查、按 slot 检查、contact sheet 复核、rejected 处理、approved 准入表。
- **验收：** 手册能直接指导 QA 对单个 item 产出 approve/reject 结论，且不需要查看前端代码。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('P0', 'P1', 'P2', 'P3', 'alpha', 'edge', 'occlusion', 'pose', 'contact sheet', 'rejected')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-asset-qa-runbook.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** W2-A 与 W2-C 均未创建时，先写独立 QA 条目；合并后只做术语校验。

---

## Wave 3：防 CSS 图层回退门禁

本 wave 写测试门禁，可与 Wave 1、Wave 2 并行启动。目标是防止系统退回按单品写 CSS 修图。

### W3-A：source tests 禁止 layer selector CSS 修图特例

- **目标：** 在组件源测试中禁止按 item、option、part 或 slot selector 写图层位置、层级、尺寸、滤镜、透明度、裁剪、遮罩特例。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/components/Live2DStudyCompanion.test.ts`
  - Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
  - Read: `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- **RED 测试或文档校验：** 新增测试扫描 `styles.css`，逐条解析 CSS rule。selector 包含 `data-companion-layer-item`、`data-companion-layer-option`、`data-companion-layer-part` 时，声明中出现 `z-index|transform|translate|scale|rotate|top|right|bottom|left|inset|margin|padding|width|height|object-position|filter|opacity|clip-path|mask` 必须失败；selector 包含 `data-companion-layer-slot` 时允许存在，但声明中出现上述视觉修图属性也必须失败。运行 `npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts` 应先失败或证明当前无特例。
- **GREEN 实现内容：** 只提交测试门禁；如当前已有 item、option、part 或 slot 视觉修图特例，不在本任务删代码，记录为 Wave 6-D 的阻塞。
- **验收：** 测试失败信息包含命中特例的 selector 和 forbidden property，便于集成 worker 定位。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** `Live2DStudyCompanion.test.ts` 正被 Wave 6 worker 独占；等待串行窗口。

### W3-B：styles tests 保留通用 layer 样式

- **目标：** 在样式测试中保留通用 layer 定位规则，同时禁止按 item、option、part 或 slot selector 修图。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/styles.test.ts`
  - Test: `apps/web/src/styles.test.ts`
  - Read: `apps/web/src/styles.css`
- **不允许修改的文件：** `apps/web/src/styles.css`, `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/components/Live2DStudyCompanion.test.ts`
- **RED 测试或文档校验：** 新增测试断言 `.live2dStudyCompanionWardrobeLayer` 通用 rule 包含 `position: absolute`、`inset: 0`、`object-fit: contain`；逐条解析包含 `data-companion-layer-item`、`data-companion-layer-option`、`data-companion-layer-part`、`data-companion-layer-slot` 的 rule，声明中出现 `z-index|transform|translate|scale|rotate|top|right|bottom|left|inset|margin|padding|width|height|object-position|filter|opacity|clip-path|mask` 必须失败。运行 `npx vitest run apps/web/src/styles.test.ts` 应先失败或证明当前无特例。
- **GREEN 实现内容：** 只提交样式测试；不在本任务修改 CSS。
- **验收：** 测试允许 slot/role data attribute 用于语义，不允许 slot-specific selector 承载位置、层级、尺寸、滤镜、透明度、裁剪、遮罩补丁。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/styles.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** `styles.test.ts` 同时被其他门禁 worker 修改；由 coordinator 合并断言。

### W3-C：renderPlan tests 确认 drawOrder 唯一排序来源

- **目标：** 防止 renderPlan 引入 slot 优先级、item id 排序或 role 排序。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts`
  - Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- **不允许修改的文件：** `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`, `apps/web/src/styles.css`, `apps/web/src/components/Live2DStudyCompanion.tsx`
- **RED 测试或文档校验：** 增加 fixture：`shoes` 的 `drawOrder` 小于 `top` 时应排在 `top` 前；同 drawOrder 使用原生成顺序稳定处理。运行 `npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts` 应先失败或证明已满足。
- **GREEN 实现内容：** 本任务只加测试；实现修复归 W1-A。
- **验收：** 测试名称包含 `drawOrder is the only ordering source`，失败时不会建议 CSS 兜底。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/renderPlan.test.ts
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** W1-A 正在修改同一测试文件；合并时保留两边 fixture。

---

## Wave 4：Manifest v2 草稿迁移和 draft 隔离

本 wave 从契约层隔离 draft 与 approved。`validate-companion-wardrobe-assets.mjs` 同一时间只允许一个 worker 修改。

### W4-A：当前 imagegen 资源迁成 draft

- **目标：** 把现有 imagegen 资源迁移到 manifest v2 draft 项，禁止进入可选生产列表。
- **文件所有权：**
  - Create: `apps/web/public/live2d/study-companion/wardrobe-manifest.v1.backup.json`
  - Modify: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
  - Test: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
  - Read: `apps/web/public/live2d/study-companion/layers-imagegen/**`, `apps/web/public/live2d/study-companion/layers-canonical/**`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**/*.png`, `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
- **RED 测试或文档校验：** 增加测试读取真实 manifest，断言 `schemaVersion === 2`，所有 `layers-imagegen` item 均为 `sourceMode: "draft"`、`approvalStatus: "draft"`、`approvedForMixAndMatch: false`。运行 `node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs` 应先失败。
- **GREEN 实现内容：** 备份 v1 manifest；迁移 v2 字段；保留 labels、slots、imagePattern、drawOrder 审计信息；不把草稿 item 写成 approved。
- **验收：** 真实 manifest 中 `layers-imagegen` 路径没有 approved item；validator summary 的 approved 数量不因草稿迁移增加。
- **验证命令：**
  ```powershell
  node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W4-B/W4-C validator 约束未合入；先完成 validator，避免迁移后缺少自动门禁。

### W4-B：production-png 只允许 layers-production

- **目标：** validator 拒绝 `sourceMode: "production-png"` 指向 `layers-imagegen`、`layers`、`layers-canonical` 或远端路径。
- **文件所有权：**
  - Create: 无
  - Modify: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
  - Test: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
  - Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/**/*.png`
- **RED 测试或文档校验：** 增加 fixture：approved production item 的 `imagePattern` 指向 `/live2d/study-companion/layers-imagegen/...` 时，validator errors 包含 `production-png must use /live2d/study-companion/layers-production/`。运行 node test 应先失败。
- **GREEN 实现内容：** 在 validator 中定义 `PRODUCTION_LAYER_PATH_PREFIX` 常量；仅当 item 为 production-png 时强制匹配；draft 可引用 imagegen 路径但不得 approved。
- **验收：** 同一 fixture 改成 `/layers-production/` 后通过路径前缀校验；远端 URL 仍失败。
- **验证命令：**
  ```powershell
  node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W4-C 正在修改同一 validator 文件；按 W4-B 后 W4-C 排队。

### W4-C：validator summary 增加 draftItemCount / approvedItemCount

- **目标：** validator 输出 summary 中的 draft 与 approved 数量，供 MR 和流水线快速判断资产状态。
- **文件所有权：**
  - Create: 无
  - Modify: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
  - Test: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
  - Read: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/**/*.png`
- **RED 测试或文档校验：** 增加 fixture，断言 `validationResult.summary.draftItemCount === 1`、`approvedItemCount === 1`。运行 node test 应先失败。
- **GREEN 实现内容：** 在 summary 初始化与最终输出中加入 `draftItemCount`、`approvedItemCount`；approved 只统计 `sourceMode: "production-png"`、`approvalStatus: "approved"`、`approvedForMixAndMatch === true`。
- **验收：** CLI 成功输出的 JSON summary 包含两个新字段；无 approved item 时不报错，但 warnings 保留。
- **验证命令：**
  ```powershell
  node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W4-B 未完成；先确保 production-png 路径规则存在。

---

## Wave 5：Golden outfit 真实生产链路

本 wave 按顺序推进。没有真实 PNG 时只允许 blocked placeholder，不允许假 approved。

### W5-A：layers-production README 先行

- **目标：** 在正式素材目录写入生产准入说明，作为 golden 资产进入 manifest 的前置门槛。
- **文件所有权：**
  - Create: `apps/web/public/live2d/study-companion/layers-production/README.md`
  - Modify: 无
  - Test: 无
  - Read: `docs/superpowers/audits/companion-dressup-asset-qa-runbook.md`
- **不允许修改的文件：** `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `apps/web/public/live2d/study-companion/**/*.png`, `apps/web/src/**`
- **RED 测试或文档校验：** 运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** README 记录目录准入、命名、导出、人工审核、validator/contact sheet 命令。
- **验收：** README 中明确未通过 QA 的 PNG 不能被 manifest 标为 approved。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('approved', 'validator', 'contact sheet', '1024x1024', 'Do not trim', 'manual review')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'apps/web/public/live2d/study-companion/layers-production/README.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W2-C 已创建同名 README；此任务改为复核内容，不创建第二份。

### W5-B：manifest golden placeholder 只允许 blocked

- **目标：** 为 golden item 建立 blocked placeholder，让 UI 和 validator 知道资产尚未就绪，但绝不进入 approved 列表。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/components/live2d-companion/wardrobe/types.ts`, `apps/web/src/components/live2d-companion/wardrobe/manifest.ts`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs`
  - Test: `apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts`, `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`
  - Read: `apps/web/public/live2d/study-companion/layers-production/README.md`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/**/*.png`
- **RED 测试或文档校验：** 测试断言 `approvalStatus: "blocked"` 的 item 不会被 `filterApprovedWardrobeItems` 返回；validator 接受 blocked placeholder 缺少 PNG，但 summary 不把它计入 `approvedItemCount`。运行 `npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts` 与 node validator test 应先失败。
- **GREEN 实现内容：** 将 `WardrobeApprovalStatus` 扩展为包含 `blocked`；manifest placeholder 写入 `approvalStatus: "blocked"`、`sourceMode: "production-png"`、`approvedForMixAndMatch: false`、`blockedReason: "missing-production-png"`；validator 对 blocked item 跳过文件存在性检查但记录 warning。
- **验收：** 搜索真实 manifest，`golden` item 没有 `approvalStatus: "approved"`；UI 过滤函数不返回 blocked item。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifest.test.ts
  node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
  $requiredPatterns = @('"approvalStatus": "blocked"', '"approvedForMixAndMatch": false', 'missing-production-png')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'apps/web/public/live2d/study-companion/wardrobe-manifest.json' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W5-A README 未完成；先写目录准入，避免 placeholder 被误解为正式资产。

### W5-C：真实 PNG 入库

- **目标：** 接收经过人工审核的四 pose golden PNG，放入 `layers-production` 的固定路径。
- **文件所有权：**
  - Create: `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-idle.png`, `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-correct.png`, `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-cheer.png`, `apps/web/public/live2d/study-companion/layers-production/<slot>/<item>/<part>/q-companion-thinking.png`
  - Modify: 无
  - Test: 无
  - Read: `apps/web/public/live2d/study-companion/layers-production/README.md`, `docs/superpowers/audits/companion-dressup-asset-qa-runbook.md`
- **不允许修改的文件：** `apps/web/src/**`, `scripts/**`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 文件写入前运行 `Test-Path` 检查四个目标 PNG，任一不存在即记录 blocked；不得创建空 PNG 占位。
- **GREEN 实现内容：** 仅复制或导入真实审核 PNG；保持 1024x1024 画布与透明通道；文件名严格匹配 manifest pattern。
- **验收：** 四个 PNG 均存在且文件大小大于 0；人工 QA 记录为 approved。
- **验证命令：**
  ```powershell
  Get-ChildItem apps/web/public/live2d/study-companion/layers-production -Recurse -Filter q-companion-*.png | Select-Object FullName,Length
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** 真实 PNG 未交付；停止在 blocked placeholder，不改 approved。

### W5-D：真实 PNG 后跑 validator + contact sheet

- **目标：** 真实 PNG 到位后，把 golden item 从 blocked 转为 approved，并生成 contact sheet 计划供浏览器验收。
- **文件所有权：**
  - Create: `tmp/companion-wardrobe-contact-sheets/` 内运行产物，默认不纳入版本控制
  - Modify: `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
  - Test: `scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs`, `scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs`
  - Read: `apps/web/public/live2d/study-companion/layers-production/**`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/layers-imagegen/**`
- **RED 测试或文档校验：** 在 PNG 缺失时运行 validator 必须失败或保持 blocked；contact sheet plan 对 approved golden item 生成四 pose 条目。
- **GREEN 实现内容：** PNG 完整后，把 placeholder 改为 `approvalStatus: "approved"`、`approvedForMixAndMatch: true`；运行 validator；运行 contact sheet plan generator。
- **验收：** validator summary 的 `approvedItemCount` 增加；contact sheet 覆盖 idle/correct/cheer/thinking。
- **验证命令：**
  ```powershell
  node --test scripts/companion-wardrobe/validate-companion-wardrobe-assets.test.mjs
  node scripts/companion-wardrobe/validate-companion-wardrobe-assets.mjs
  node --test scripts/companion-wardrobe/generate-companion-contact-sheet.test.mjs
  node scripts/companion-wardrobe/generate-companion-contact-sheet.mjs --manifest apps/web/public/live2d/study-companion/wardrobe-manifest.json
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** review
- **阻塞条件：** W5-C 未提供四 pose 真实 PNG；继续保持 blocked。

---

## Wave 6：UI 集成串行段

本 wave 必须串行执行。`CompanionLayeredAvatar`、`CompanionWardrobePanel`、`Live2DStudyCompanion integration`、`CSS 去 item 特例` 会共同影响 `Live2DStudyCompanion.tsx` 和 `styles.css`，不得由多个 worker 同时修改这两个文件。

### W6-A：CompanionLayeredAvatar

- **目标：** 创建纯展示头像组件，按 renderPlan 渲染 img layer，不在组件内计算业务选择。
- **文件所有权：**
  - Create: `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`
  - Modify: 无
  - Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 在 `Live2DStudyCompanion.test.ts` 增加源测试，断言组件文件存在并包含 `renderPlan.layers.map`、`data-companion-layer-slot`、`data-companion-layer-role`、`style={{ zIndex: layer.drawOrder }}`。运行 `npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts` 应先失败。
- **GREEN 实现内容：** 组件只接收 `renderPlan`；每层 `<img>` 使用空 alt、不可交互 class、data attribute；不读取 localStorage、manifest 或 CSS 特例。
- **验收：** 组件源码中没有 item id 判断，没有 slot z-index map。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** Wave 1 renderPlan 类型未稳定；先合入 W1-A。

### W6-B：CompanionWardrobePanel

- **目标：** 创建衣橱面板组件，承接 preset、slot、冲突提示和保存动作的 UI。
- **文件所有权：**
  - Create: `apps/web/src/components/live2d-companion/CompanionWardrobePanel.tsx`
  - Modify: 无
  - Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
  - Read: `apps/web/src/components/Live2DStudyCompanion.tsx`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 增加源测试，断言面板组件包含 `aria-label="看板娘衣柜预览"`、`aria-label="看板娘套装卡片"`、`aria-label="看板娘单品分组"`、`aria-label="看板娘搭配冲突提示"`。运行 `npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts` 应先失败。
- **GREEN 实现内容：** 使用 Ant Design 或 Ant Design Mobile 控件；props 显式传入 selection、presets、items、conflicts、callbacks；不写原生 `<button>`、`<input>`、`<select>`、`<textarea>`。
- **验收：** 面板组件不直接修改外部状态；所有动作经 props 回调。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  npm run design:check -w apps/web
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** 现有衣柜状态字段未梳理；先由 integration worker列出 props 契约后再写组件。

### W6-C：Live2DStudyCompanion integration

- **目标：** 在宿主组件中接入 manifest loader、compatibility、renderPlan、preload、CompanionLayeredAvatar、CompanionWardrobePanel。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/components/Live2DStudyCompanion.tsx`
  - Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`
  - Read: `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`, `apps/web/src/components/live2d-companion/CompanionWardrobePanel.tsx`, `apps/web/src/components/live2d-companion/wardrobe/*.ts`
- **不允许修改的文件：** `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`, `scripts/**`
- **RED 测试或文档校验：** 源测试断言 `Live2DStudyCompanion.tsx` import 并调用 `loadWardrobeManifest`、`createWardrobeRenderPlan`、`resolveWardrobeSelectionCompatibility`、`createWardrobePreloadQueue`，并渲染 `CompanionLayeredAvatar` 和 `CompanionWardrobePanel`。运行组件测试应先失败。
- **GREEN 实现内容：** 保留现有学习/喂食/陪伴交互；manifest 加载失败时回落到现有默认形象；预加载失败只影响对应 layer，不阻断答题。
- **验收：** 打开衣柜、切换 pose、切换单品、保存选择的旧有流程仍有反馈；没有新增敏感日志。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/manifestLoader.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/compatibility.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts
  npm run design:check -w apps/web
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W6-A 或 W6-B 未完成；不得在宿主内临时塞回重复 UI。

### W6-D：CSS 去 layer selector 特例

- **目标：** 删除 item、option、part-specific CSS 图层修图，保留通用 layer 样式和响应式衣柜布局。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/styles.css`
  - Test: `apps/web/src/styles.test.ts`, `apps/web/src/components/Live2DStudyCompanion.test.ts`
  - Read: `apps/web/src/components/Live2DStudyCompanion.tsx`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** W3-A/W3-B 的门禁测试必须能抓到旧 item、option、part 与 slot 视觉修图特例；运行两个测试确认失败或已覆盖。
- **GREEN 实现内容：** CSS 只保留 `.live2dStudyCompanionWardrobeLayer` 通用定位、尺寸、pointer-events、user-select；移动端衣柜布局走现有响应式规则；不按 item、option、part 或 slot selector 设置 `z-index|transform|translate|scale|rotate|top|right|bottom|left|inset|margin|padding|width|height|object-position|filter|opacity|clip-path|mask`。
- **验收：** `rg -n "data-companion-layer-item|data-companion-layer-option|data-companion-layer-part|oven-mitt|school-bag|yellow-cloche" apps/web/src/styles.css` 无旧图层特例线索；门禁测试通过。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/styles.test.ts
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  npm run design:check -w apps/web
  $legacyCompanionLayerMatches = rg -n 'data-companion-layer-item|data-companion-layer-option|data-companion-layer-part|oven-mitt|school-bag|yellow-cloche' apps/web/src/styles.css
  if ($legacyCompanionLayerMatches) {
    $legacyCompanionLayerMatches
    throw 'Legacy companion layer CSS selector remains in styles.css'
  }
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W6-C 未完成；先让宿主改用 renderPlan，再移除 CSS 特例。

---

## Wave 7：浏览器验收与回归

本 wave 用真实页面验证。只读验收可并行；故障层代码处理需独占对应组件文件。

### W7-A：Playwright/浏览器视口验收

- **目标：** 覆盖桌面与移动端视口，确认看板娘与衣柜不遮挡刷题核心流程。
- **文件所有权：**
  - Create: `docs/superpowers/audits/companion-dressup-browser-acceptance.md`
  - Modify: 无
  - Test: 无
  - Read: `AGENTS.md`, `docs/frontend-design-spec.md`, `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/**`, `scripts/**`
- **RED 测试或文档校验：** 验收文档必须列出 `1920x1080`、`1366x768`、`390x844`、`414x896`、`375x667` 与 `/practice`；运行验证命令中的逐项关键词脚本，任一关键词缺失必须失败。
- **GREEN 实现内容：** 启动前端，使用浏览器工具逐视口打开 `/practice`，记录默认状态、衣柜打开、长题干、图片题、解析展开、AI loading、答题卡 Drawer、移动端底部栏、减少动效、资源失败。
- **验收：** 文档中每个视口都有 Pass/Fail、复现步骤、实际结果、期望结果；发现问题按 P0/P1/P2/P3 标级。
- **验证命令：**
  ```powershell
  npm run dev:web
  $requiredPatterns = @('1920x1080', '1366x768', '390x844', '414x896', '375x667', '/practice', 'P0', 'P1', 'P2', 'P3')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/audits/companion-dressup-browser-acceptance.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** 前端无法启动；改用已有 dev server URL，并在文档记录端口与启动命令输出关键错误。

### W7-B：design:check

- **目标：** 运行前端设计检查，确认 UI 控件、响应式和禁用原生控件约束未被破坏。
- **文件所有权：**
  - Create: 无
  - Modify: 无
  - Test: 无
  - Read: `apps/web/src/components/live2d-companion/CompanionWardrobePanel.tsx`, `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/**`, `scripts/**`
- **RED 测试或文档校验：** 运行 `npm run design:check -w apps/web`；失败即进入问题清单，不在本任务改代码。
- **GREEN 实现内容：** 保存命令输出要点到验收记录；把需要修改的条目分配给 Wave 6 或专门修复 worker。
- **验收：** design:check 通过，或失败条目有明确文件、规则和修复 owner。
- **验证命令：**
  ```powershell
  npm run design:check -w apps/web
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** W6 尚未完成；先等待 UI 集成可运行。

### W7-C：failure layer handling

- **目标：** 图片层加载失败时只隐藏失败 layer，展示可追踪错误状态，不影响答题和衣柜交互。
- **文件所有权：**
  - Create: 无
  - Modify: `apps/web/src/components/live2d-companion/CompanionLayeredAvatar.tsx`
  - Test: `apps/web/src/components/Live2DStudyCompanion.test.ts`, `apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts`
  - Read: `apps/web/src/components/live2d-companion/wardrobe/preload.ts`, `apps/web/src/styles.css`
- **不允许修改的文件：** `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/styles.css`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **RED 测试或文档校验：** 源测试断言 `CompanionLayeredAvatar.tsx` 有 `onError`、`data-companion-layer-error`、不抛出全局异常；preload 测试覆盖非法路径抛错。运行相关测试应先失败。
- **GREEN 实现内容：** 在 avatar 内维护失败 layer key 集合；失败 img 加 `data-companion-layer-error="true"` 并隐藏；console logging 只包含 layer key 和 path 前缀，不输出用户数据。
- **验收：** 手动阻断一张 PNG 后，页面仍可提交答案、切题、关闭衣柜。
- **验证命令：**
  ```powershell
  npx vitest run apps/web/src/components/Live2DStudyCompanion.test.ts
  npx vitest run apps/web/src/components/live2d-companion/wardrobe/__tests__/preload.test.ts
  npm run design:check -w apps/web
  git diff --check
  ```
- **可并行性：** `serial-only`
- **推荐 worker 类型：** implementation
- **阻塞条件：** W6-A/W6-C 未完成；先完成 avatar 与宿主集成。

---

## Wave 8：Cubism 准备但不抢跑

本 wave 只产出规格、映射和 fallback 契约。Web 分层未稳定、golden outfit 未通过验收前，不开始 PSD 切图、`.moc3`、`model3.json` 或真实 Cubism runtime 接入。

### W8-A：Cubism PSD spec

- **目标：** 写明未来 PSD 分层、命名、补画 bleed、参数和物理要求。
- **文件所有权：**
  - Create: `docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md`
  - Modify: 无
  - Test: 无
  - Read: `docs/superpowers/specs/2026-07-03-companion-dressup-image-generation-spec.md`, `apps/web/public/live2d/shizuku/LICENSE.md`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**`, `apps/web/public/live2d/shizuku/**`
- **RED 测试或文档校验：** 运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** 文档列出 PSD layer tree、命名规范、补画区域、参数、动作、物理分组、授权边界；不得宣称第三方 Shizuku 资源属于本项目原创。
- **验收：** 文档含明确前置门槛：Web 分层 manifest v2 稳定、至少一套 golden outfit 通过验收。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('PSD', 'bleed', 'ParamAngleX', 'ParamEyeLOpen', 'ParamMouthOpenY', 'hair', 'sleeve', 'skirt', 'fallback')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** explorer
- **阻塞条件：** Web 分层验收未通过；本任务仍可写文档，但不得生成模型文件。

### W8-B：Cubism mapping table

- **目标：** 建立 manifest slot/part 到 Cubism part/parameter 的映射表，为未来模型制作对齐接口。
- **文件所有权：**
  - Create: `docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md`
  - Modify: 无
  - Test: 无
  - Read: `apps/web/src/components/live2d-companion/wardrobe/types.ts`, `apps/web/public/live2d/study-companion/wardrobe-manifest.json`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**`, `scripts/**`
- **RED 测试或文档校验：** 运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** 表格包含 manifest slot、part role、drawOrder band、Cubism part name、parameter、fallback PNG 策略、缺失处理。
- **验收：** 每个当前 wardrobe slot 都能在表中找到对应 Cubism 目标或 fallback 原因。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('slot', 'part', 'cubismPartName', 'Param', 'drawOrder', 'fallback', 'production-png')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** explorer
- **阻塞条件：** manifest slot 列表仍在迁移；使用当前 manifest 与 types 记录版本日期。

### W8-C：runtime fallback contract

- **目标：** 定义 Cubism runtime 加载失败、用户关闭动效或资源缺失时回落到 Web 分层的契约。
- **文件所有权：**
  - Create: `docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md`
  - Modify: 无
  - Test: 无
  - Read: `apps/web/src/components/Live2DStudyCompanion.tsx`, `apps/web/src/components/live2d-companion/wardrobe/renderPlan.ts`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**`, `apps/web/public/live2d/shizuku/**`
- **RED 测试或文档校验：** 运行验证命令中的逐项关键词脚本；任一关键词缺失必须失败。
- **GREEN 实现内容：** 文档规定 Cubism 初始化成功条件、失败回退、减少动效优先级、日志安全、资源路径安全、用户设置持久化边界。
- **验收：** 文档明确 Web 分层始终是 fallback；Cubism 不能成为答题页面可用性的单点故障。
- **验证命令：**
  ```powershell
  $requiredPatterns = @('fallback', 'runtime load failure', 'reduced motion', 'Web layered', 'no sensitive logs', 'manifest v2')
  foreach ($requiredPattern in $requiredPatterns) {
    if (-not (Select-String -Path 'docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md' -Pattern $requiredPattern -SimpleMatch -Quiet)) {
      throw "Missing required pattern: $requiredPattern"
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** explorer
- **阻塞条件：** W6/W7 未通过时只能写契约，不允许改 runtime 代码。

### W8-D：真实模型制作停止门

- **目标：** 在计划层声明真实 Cubism 模型制作的启动条件，防止抢跑。
- **文件所有权：**
  - Create: 无
  - Modify: `docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md`, `docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md`
  - Test: 无
  - Read: `docs/superpowers/audits/companion-dressup-browser-acceptance.md`, `docs/superpowers/audits/companion-dressup-asset-qa-runbook.md`
- **不允许修改的文件：** `apps/web/src/**`, `apps/web/public/live2d/study-companion/**`, `apps/web/public/live2d/shizuku/**`, `scripts/**`
- **RED 测试或文档校验：** 两份 Cubism 文档都必须包含 `Do not start real Cubism model production before Web layered wardrobe is stable.`；验证命令必须逐文件检查，任一文件缺失该句即失败。
- **GREEN 实现内容：** 写入启动条件：manifest v2 通过、golden outfit approved、浏览器验收通过、PSD 源文件准备好、用户明确授权。
- **验收：** 搜索仓库本轮 diff，不存在新增 `.psd`、`.moc3`、`.model3.json`、Cubism runtime 依赖。
- **验证命令：**
  ```powershell
  $cubismStopGateFiles = @(
    'docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md',
    'docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md'
  )
  foreach ($cubismStopGateFile in $cubismStopGateFiles) {
    if (-not (Select-String -Path $cubismStopGateFile -Pattern 'Do not start real Cubism model production before Web layered wardrobe is stable.' -SimpleMatch -Quiet)) {
      throw "Missing Cubism stop gate in: $cubismStopGateFile"
    }
  }
  $allowedCubismDocumentationPaths = @(
    'docs/superpowers/specs/2026-07-03-companion-cubism-psd-spec.md',
    'docs/superpowers/specs/2026-07-03-companion-cubism-mapping-table.md',
    'docs/superpowers/specs/2026-07-03-companion-cubism-runtime-fallback-contract.md'
  )
  $changedPaths = @(
    git status --porcelain --untracked-files=all | ForEach-Object {
      $changedPath = $_.Substring(3)
      if ($changedPath -match ' -> ') {
        $changedPath = ($changedPath -split ' -> ')[-1]
      }
      $changedPath
    }
  )
  $forbiddenCubismPaths = @(
    $changedPaths | Where-Object {
      ($_ -match '\.(psd|moc3)$') -or
      ($_ -match '\.model3\.json$') -or
      (($_ -match 'cubism') -and ($allowedCubismDocumentationPaths -notcontains $_))
    }
  )
  if ($forbiddenCubismPaths.Count -gt 0) {
    throw "Forbidden Cubism model/runtime files changed: $($forbiddenCubismPaths -join ', ')"
  }
  $dependencyFiles = @(
    $changedPaths | Where-Object {
      $_ -match '(^|/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$'
    }
  )
  $forbiddenRuntimePatterns = @('cubism', 'live2dcubism', 'live2d-cubism', '@cubism', 'pixi-live2d', 'live2d-framework')
  foreach ($dependencyFile in $dependencyFiles) {
    $dependencyTextToCheck = @(
      git diff -- $dependencyFile
      git diff --cached -- $dependencyFile
    )
    if ((git status --porcelain --untracked-files=all -- $dependencyFile) -match '^\?\?') {
      $dependencyTextToCheck += Get-Content -Raw $dependencyFile
    }
    foreach ($forbiddenRuntimePattern in $forbiddenRuntimePatterns) {
      if (($dependencyTextToCheck -join "`n") -match $forbiddenRuntimePattern) {
        throw "Forbidden Cubism runtime dependency detected in: $dependencyFile"
      }
    }
  }
  git diff --check
  ```
- **可并行性：** `parallel-safe`
- **推荐 worker 类型：** review
- **阻塞条件：** W8-A 或 W8-C 文档不存在；先完成对应文档。

---

## 派发建议

- 第一批可同时派发：W1-A、W1-B、W1-C、W1-D、W2-A、W2-B、W2-C、W2-D、W2-E、W3-A、W3-B、W3-C。
- 第二批串行队列：W4-B、W4-C、W4-A。
- 第三批串行队列：W5-A、W5-B、W5-C、W5-D。
- 第四批串行队列：W6-A、W6-B、W6-C、W6-D。
- 第五批验收队列：W7-A 与 W7-B 可并行；W7-C 在 W6 之后独占修复。
- 第六批准备队列：W8-A、W8-B、W8-C 可并行；W8-D 在 W8-A 与 W8-C 之后复核。

## 全局验证

完成任一 wave 后都运行：

```powershell
git diff --check
```

期望：用户指定的禁词扫描命令无输出；`git diff --check` 无 whitespace error。
