# 前端设计规范

本项目的前端体验以 Ant Design 5 设计模式为基础，并结合当前技术栈固定为：

- 脚手架与路由：Umi.js / `umi`
- PC 端：Ant Design Pro / `@ant-design/pro-components`
- 移动端：Ant Design Mobile / `antd-mobile`
- 轻量可视化：优先使用 Ant Design `Progress` 和本地 `ProgressRailList`；复杂交互图表才引入图表库
- 动效：`apps/web/src/motion.tsx` 封装的 CSS transition
- 响应式：Ant Design Grid / `Grid.useBreakpoint`

参考来源：

- Ant Design 设计模式概览：https://4x-ant-design.antgroup.com/docs/spec/overview-cn
- 设计价值观：https://4x-ant-design.antgroup.com/docs/spec/values-cn
- 设计原则：https://4x-ant-design.antgroup.com/docs/spec/proximity-cn
- 数据录入、数据展示、按钮、反馈、空状态：https://4x-ant-design.antgroup.com/docs/spec/data-entry-cn

## 设计价值观

1. 自然：界面要贴合刷题、复习、考试、统计的真实工作流，减少刻意装饰和营销式表达。
2. 确定：所有操作必须给出清晰反馈；登录过期、提交失败、AI 生成失败等状态不能沉默。
3. 意义感：优先展示对学习决策有用的信息，如正确率、待复习、弱项、趋势，而不是堆叠装饰性指标。
4. 生长性：新增页面必须复用同一套布局、表单、按钮、反馈和图表模式，避免重新发明局部 UI。

## 设计原则落地

1. 亲密性：题干、选项、解析、AI 辅助、笔记等相关内容在视觉上归组；无关动作不要放进同一个操作区。
2. 对齐：列表、表单、指标、图表统一使用网格或组件库布局，不用临时 margin 拼接页面。
3. 对比：主操作只保留一个 `type="primary"`；危险操作使用 `danger`；次要操作使用默认按钮或轻量按钮。
4. 重复：页面标题、指标卡、操作区、空状态、图表容器使用固定组件模式。
5. 直截了当：常用任务入口直接可达；练习、考试、题库管理、学习计划不要经过说明页或营销页。
6. 足不出户：编辑、筛选、AI 生成、答案查看优先在当前页面完成；移动端用底部栏或抽屉承接关键操作。
7. 简化交互：减少不必要步骤；选择题、表单、筛选、保存必须使用成熟组件，保留键盘与可访问性行为。
8. 巧用过渡：仅对抽屉、状态揭示等必要场景使用轻量过渡，不添加干扰刷题节奏的动画。
9. 即时反应：异步操作必须有 loading、disabled、消息提示或内容占位，避免用户重复提交。

## 组件使用约束

1. PC 外壳必须使用 `ProLayout` 和 `PageContainer`，页面内容使用 `ProCard`、`StatisticCard`、`ProForm` 系列组件组织。
2. 移动端外壳必须使用 `NavBar` 和 `TabBar`，移动登录与移动表单使用 `antd-mobile` 的 `Card`、`Form`、`Input`、`Button`。
3. 普通进度、正确率、趋势和章节对比优先使用 Ant Design `Progress` 或本地 `ProgressRailList`，避免为小型刷题页面加载重图表运行时；复杂交互图表才允许按页面懒加载图表库。
4. 表单输入、选择器、按钮、分段控制、反馈提示必须使用 Ant Design 或 Ant Design Mobile 组件。
5. 禁止在 `apps/web/src/RootApp.tsx` 和页面组件中新增原生 `<button>`、`<input>`、`<select>`、`<textarea>`。
6. 禁止恢复旧的自研 `shell`、`sidebar`、`main`、`brand`、`mobileMorePanel` 导航壳层。
7. 图标按钮优先使用组件库按钮承载 `@ant-design/icons` 图标，并提供清晰文本或 `title`。
8. 空状态使用统一 `EmptyPanel` 或组件库空状态，不在页面内写临时说明块。
9. 动效必须通过 `apps/web/src/motion.tsx` 的 `MotionPage`、`MotionList`、`MotionValue` 封装使用。
10. 禁止在业务页面直接散落底层动画参数；新增动效先扩展封装。
11. 响应式判断使用 `Grid.useBreakpoint` 封装；键盘事件、事件监听等通用能力必须进入 hooks 层，业务页面不得直接手写 `matchMedia`、`addEventListener`、`removeEventListener`。
12. 移动端断点必须通过 `apps/web/src/responsive.ts` 暴露，禁止在页面组件中重复维护媒体查询字符串。

## 页面模式

1. 工作台：指标用 `StatisticCard`，进度、正确率、章节与考试趋势使用轻量可视化组件，避免首屏加载重图表库。
2. 练习与考试：题面区域保持聚焦，提交、翻页、收藏、掌握度、解析查看分别归组；移动端关键操作固定在底部。
3. 题库管理：筛选区使用 `Input` / `Select` / `Button`，编辑区使用 `ProFormText` / `ProFormTextArea`，图片行使用组件库输入控件。
4. 学习计划：计划编辑和 AI 计划参数使用 `ProForm`，生成结果使用统一反馈区。
5. 统计页：分析入口与刷新入口放在标题操作区，趋势和掌握度优先使用轻量可视化组件；确需复杂图表时按页面懒加载。

## 动效模式

1. 页面切换使用 `MotionPage`，仅做短时长透明度和轻微位移过渡。
2. 指标、操作入口、章节列表、图表卡片使用 `MotionList`，按 CSS transition 的轻量入场模式呈现。
3. 数值刷新使用 `MotionValue`，表达状态变化即可，不做循环动画。
4. 尊重系统 `prefers-reduced-motion` 设置；用户偏好减少动画时必须直接渲染静态内容。
5. 动画不得阻塞表单输入、答题提交、登录过期拦截、考试计时等关键流程。
6. 动效相关事件监听必须收敛在 `motion.tsx`，避免业务组件内手写订阅和清理逻辑。

## 变更检查

新增或改造前端功能时至少运行：

```bash
npm run design:check -w apps/web
npm run build -w apps/web
```

`design:check` 会拦截原生控件、旧壳层样式、旧手写图表样式、业务层手写媒体查询和事件订阅的回归。若确有例外，必须先更新本规范并说明为什么组件库或 hooks 封装不能覆盖该场景。
