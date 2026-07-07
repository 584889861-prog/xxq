# Cubism Runtime Fallback Contract

## 范围与阶段门槛

- 本文定义看板娘 Cubism runtime、Web layered 衣柜和静态 PNG 之间的 fallback 契约。
- Cubism runtime 只能作为渐进增强：练习、对话、换装、答题反馈和基础可见性不能依赖 Cubism 成功加载。
- Web layered fallback 始终可用；当 Cubism 未启用、初始化失败、用户关闭动效或资源缺失时，必须回到 Web layered 或更低级的本地 PNG 回退。
- Do not start real Cubism model production before Web layered wardrobe is stable.
- 本文只约束运行时行为和验收口径，不要求修改 runtime 代码、不新增依赖、不触发真实 Cubism 模型生产。

## 术语

- `Cubism runtime`：可选的 Live2D/Cubism 渲染层，负责加载本地模型、纹理、动作和物理配置。
- `Web layered`：基于 Web DOM/IMG 的分层衣柜渲染路径，由 manifest v2、`renderPlan` 和本地透明 PNG 资产组成。
- `manifest v2`：衣柜分层资产、part、`drawOrder`、路径模板和审批状态的唯一数据契约。
- `renderPlan`：由 `selection + pose + manifest + baseImagePath` 生成的稳定图层列表，只负责排序和安全路径解析。
- `production-png`：通过正式验收的全画布透明 PNG 资产，是 Web layered fallback 的生产级图像来源。
- `runtime load failure`：Cubism runtime 任一必要条件失败后的统一错误类别，不向用户暴露内部细节。

## runtime 状态机

运行时状态只能使用以下固定 id，便于测试、日志和 UI 降级保持一致：

- `disabled`：用户设置、`prefers-reduced-motion`、模型未启用或运行时不可用；必须直接使用 Web layered 或静态 PNG。
- `loading`：Cubism 模块、model key、manifest version、纹理和动作资源仍在受控加载中；Web layered 必须保持可见，不显示空白等待区。
- `ready`：Cubism 首帧可见、资源路径全部通过校验，且卸载清理函数已经注册。
- `failed`：出现 `runtime_load_failure` 或更具体的受控错误类别；必须停止当前 Cubism 渲染尝试。
- `fallbackWebLayered`：Cubism 被禁用或失败后进入 Web layered 渲染，优先使用 manifest v2 + `renderPlan` + `production-png`，再按顺序回到本地 idle PNG。

`failed` 到 `fallbackWebLayered` 必须是单向降级，不允许循环重试导致练习页面闪烁或遮挡操作区。

## Cubism 初始化成功条件

Cubism 只有在以下条件全部成立时才算初始化成功：

1. 用户未关闭动效，且当前环境没有要求 `reduced motion` 优先回退。
2. 本地 runtime 模块加载成功，且没有使用远端脚本、远端图像或运行时注入地址。
3. 模型 key 已知、manifest version 可识别，且 manifest v2 与当前前端契约兼容。
4. 模型 JSON、纹理、动作、物理配置和必需贴图均来自允许的本地公开资源路径。
5. 资源路径通过安全校验：拒绝 `http`、`https`、协议相对路径 `//`、`..`、反斜杠、非法 URI 编码和携带敏感查询的路径。
6. Canvas 或 runtime 容器成功挂载到看板娘宿主区域，首帧在约定超时内可见。
7. 指针事件、清理函数和卸载流程不影响练习页面主要交互。
8. Web layered fallback 在 Cubism 成功前、运行中异常后和卸载后都能恢复。

任一条件不成立时，必须按 `runtime load failure` 处理。

## runtime load failure fallback

- `runtime load failure` 包括但不限于：模块 import 失败、manifest version 不支持、manifest v2 校验失败、模型资源缺失、纹理解码失败、首帧超时、Canvas 初始化失败、资源路径被拒绝、用户设置或系统 `reduced motion` 要求关闭动效。
- 失败后不能阻塞练习流、不能显示破损运行时 UI、不能要求刷新页面才能恢复。
- fallback 顺序固定如下：
  1. 优先渲染 `Web layered`：使用当前语义衣柜选择、manifest v2、`renderPlan.layers` 和通过验收的 `production-png`。
  2. 如果部分 layer 资源缺失，仅跳过失败 layer 或隐藏失败 layer；不得用 CSS 位移、层级 hack 或远端占位图修复。
  3. 如果 manifest v2 或 `renderPlan` 不可用，回退到本地已批准的静态姿态 PNG。
  4. 如果当前姿态 PNG 缺失，回退到默认本地 idle PNG。
- runtime 失败产生的 fallback 是运行时临时状态，不应静默覆盖用户已选择的语义 outfit 或 wardrobe 设置。
- Cubism 失败后再次尝试只能由显式用户行为、页面生命周期或受控重试触发，不能无限循环加载。

## reduced motion 优先级

- `reduced motion` 优先级高于 Cubism 选择、高于换装选择、高于互动动作。
- 用户关闭动效时，必须优先使用 Web layered 静态或低动效渲染；不应初始化完整 Cubism runtime。
- 浏览器或系统 `prefers-reduced-motion: reduce` 生效时，即使用户曾选择 Cubism，也应优先进入 Web layered 静态或低动效路径。
- 低动效模式只允许整体级别的轻量可访问反馈，例如静态 pose 切换、非循环的短暂状态标记或无位移动画；不能播放呼吸、物理摆动、循环动作或大幅位移。
- 用户重新开启动效前，答题反馈、点击互动和陪伴提醒都应保持语义可用，但视觉表现必须降级为静态或低动效。

## 资源路径安全

- Cubism runtime 与 Web layered fallback 都只能读取项目公开目录下的本地资源。
- runtime 不拉远端图，不从用户输入、URL query、Cookie、localStorage 或服务端返回的敏感配置拼接资源路径。
- 日志和 UI 不能泄露内部文件系统路径、部署路径、构建机器路径、上游服务地址或完整资源 URL query。
- manifest v2 中的路径只允许表达公开资源相对路径或受控公开根路径；不允许把 token、签名、Cookie、用户标识或一次性凭据编码进路径。
- 资源缺失时只记录受控错误类别并执行 fallback，不能把失败 URL 原样写入日志。

## no sensitive logs

- `no sensitive logs` 是强制要求，不区分开发、测试和生产环境。
- Cubism 与 fallback 相关日志只允许包含三个字段：model key、manifest version、错误类别。
- 错误类别必须是枚举值，例如 `runtime_load_failure`、`manifest_version_unsupported`、`resource_missing`、`resource_path_rejected`、`first_frame_timeout`、`reduced_motion_fallback`。
- 日志不能包含用户数据、答题内容、学习进度明细、Cookie、token、Authorization header、完整 URL query、localStorage 原文、堆栈中可见的内部路径或第三方 license 文本。
- 捕获到原始异常时，必须先映射为受控错误类别，再记录允许字段。

## 用户设置持久化边界

- localStorage 只能保存用户可解释的语义状态：显示/隐藏、选中的 outfit id、wardrobe item id、dialog 开关、random prompt 开关、motion 开关，以及必要的轻量版本标记。
- localStorage 不保存 Cubism 模型内部路径、纹理路径、物理配置路径、第三方 license 细节、运行时错误原文、远端地址、敏感配置、token、Cookie 或用户隐私数据。
- Cubism runtime 的加载状态、失败详情、重试次数和首帧计时属于会话内状态；除非后续有明确隐私评审和产品需求，否则不持久化。
- 当 runtime 临时 fallback 到 Web layered 时，不应把失败后的技术状态写成用户永久选择。

## manifest v2 / renderPlan / production-png fallback 关系

- manifest v2 是 Web layered 衣柜的资产契约：只有 `approvedForMixAndMatch === true` 且路径安全的 item 才能进入正式渲染。
- `renderPlan` 是 Web layered 的唯一图层执行计划：base 固定第一，其他 layer 只按 manifest v2 的 `drawOrder` 排序。
- `production-png` 是 `renderPlan.layers` 的生产级图像来源；PNG 全画布坐标负责对齐，CSS 不能为 Cubism 或 Web layered 做单品级修图。
- Cubism runtime 可以复用 manifest v2 的语义 outfit、pose 和 wardrobe id，但不能绕过 manifest v2 的审批状态、路径安全或 `renderPlan` 的层级约束。
- fallback 关系如下：
  - Cubism 成功：可展示 Cubism，但 Web layered 仍是可恢复后备路径。
  - Cubism 失败：立即回到 manifest v2 + `renderPlan` + `production-png`。
  - `production-png` 局部缺失：跳过或隐藏失败 layer，保留 base 和其他已批准 layer。
  - manifest v2 或 `renderPlan` 整体不可用：回到本地静态 PNG。
- 真实 Cubism 模型制作不能成为修复 Web layered 衣柜不稳定、PNG 错位、manifest v2 层级错误或资源路径不安全的替代方案。

## 验收清单

- runtime load failure 场景下，练习页面仍显示本地 Web layered 或静态 PNG，不出现空白看板娘。
- 用户关闭动效或 `prefers-reduced-motion` 生效时，优先进入 Web layered 静态或低动效路径。
- 断开远端网络不影响已打包的 Web layered fallback；runtime 不拉远端图。
- 缺失单个 wardrobe layer 时，其他 layer 不重排、不位移、不使用 CSS hack。
- 日志满足 no sensitive logs，只出现 model key、manifest version、错误类别。
- localStorage 审计不出现模型内部路径、license 细节、敏感配置、Cookie、token 或完整 URL query。
- manifest v2、`renderPlan` 和 production-png 的职责边界清晰，Cubism 不能绕过这些边界。
