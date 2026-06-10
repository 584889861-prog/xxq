# UI 组件库

<cite>
**本文引用的文件**   
- [apps/web/src/App.tsx](file://apps/web/src/App.tsx)
- [apps/web/src/main.tsx](file://apps/web/src/main.tsx)
- [apps/web/src/styles.css](file://apps/web/src/styles.css)
- [apps/web/package.json](file://apps/web/package.json)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/core/types.ts](file://apps/server/src/core/types.ts)
</cite>

## 更新摘要
**变更内容**   
- 新增 Ant Design Pro 组件体系：ProLayout、ProCard、StatisticCard、ProForm 等
- 新增 antd-mobile 移动端组件：NavBar、TabBar、Button、Card、Form 等
- 引入响应式桌面/移动端双架构设计
- 更新组件库依赖结构和样式适配

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [新组件体系](#新组件体系)
7. [响应式架构](#响应式架构)
8. [依赖关系分析](#依赖关系分析)
9. [性能考量](#性能考量)
10. [故障排查指南](#故障排查指南)
11. [结论](#结论)
12. [附录](#附录)

## 简介
本文件为 XiaoQiqiao 学习平台的 UI 组件库文档，聚焦于全新的组件化架构设计。平台现已采用 Ant Design Pro 组件体系与 antd-mobile 移动端组件相结合的混合架构，提供桌面端专业工作台与移动端便捷体验的双重支持。文档涵盖核心交互组件（QuestionViewer、AnswerControl、ImageGallery）以及新增的 ProLayout、ProCard、StatisticCard 等专业组件的设计与使用方法。

## 项目结构
Web 前端采用 React + TypeScript 构建，集成 Ant Design Pro 和 antd-mobile 双组件体系。应用通过 main.tsx 挂载 App，App.tsx 实现响应式桌面/移动端双架构，styles.css 统一管理样式，API 类型定义位于 api/client.ts，服务端类型与仓储接口位于 server 侧。

```mermaid
graph TB
subgraph "浏览器"
M["main.tsx<br/>应用入口"]
A["App.tsx<br/>主应用与面板"]
S["styles.css<br/>全局样式"]
end
subgraph "Ant Design Pro 组件"
PL["ProLayout<br/>布局容器"]
PC["ProCard<br/>卡片容器"]
SC["StatisticCard<br/>统计卡片"]
PF["ProForm<br/>表单组件"]
end
subgraph "Ant Design Mobile 组件"
NB["NavBar<br/>导航栏"]
TB["TabBar<br/>底部导航"]
MB["MobileButton<br/>移动按钮"]
MC["MobileCard<br/>移动卡片"]
MF["MobileForm<br/>移动表单"]
end
subgraph "服务端"
R["repository.ts<br/>仓储接口/类型"]
T["types.ts<br/>核心类型"]
end
M --> A
A --> S
A --> PL
A --> PC
A --> SC
A --> PF
A --> NB
A --> TB
A --> MB
A --> MC
A --> MF
A --> R
R --> T
```

**图表来源**
- [apps/web/src/main.tsx:1-18](file://apps/web/src/main.tsx#L1-L18)
- [apps/web/src/App.tsx:1-54](file://apps/web/src/App.tsx#L1-L54)
- [apps/web/src/styles.css:155-200](file://apps/web/src/styles.css#L155-L200)
- [apps/web/package.json:14-25](file://apps/web/package.json#L14-L25)

**章节来源**
- [apps/web/src/main.tsx:1-18](file://apps/web/src/main.tsx#L1-L18)
- [apps/web/src/App.tsx:1-54](file://apps/web/src/App.tsx#L1-L54)
- [apps/web/src/styles.css:155-200](file://apps/web/src/styles.css#L155-L200)
- [apps/web/package.json:14-25](file://apps/web/package.json#L14-L25)

## 核心组件
本节梳理与题干展示、答案选择、图片展示相关的核心组件及其职责与接口。

- QuestionViewer
  - 职责：渲染题目元信息、题干内容（含 HTML 与图片）、答案控件、标签与知识点、以及在"已作答"状态下显示参考答案与解析
  - 关键 props：question、selectedAnswers、answered、displayMode、revealAnswer、revealExplanation、revealOptions、onSelectedAnswersChange
  - 关键行为：根据题型选择渲染 AnswerControl 或文本输入；在 answered 为真时显示参考答案与解析；调用 ImageGallery 展示题干/选项/答案/解析中的图片
- AnswerControl
  - 职责：根据题型渲染不同答案输入方式：单选、多选、判断、填空、拖拽/连线映射
  - 关键 props：question、selectedAnswers、disabled、onChange
  - 关键行为：根据题型切换 input/textarea/checkbox/radio；维护选中值数组；在 disabled 时阻止交互
- ImageGallery
  - 职责：展示与当前上下文相关的图片资源
  - 关键 props：images
  - 关键行为：遍历 images 渲染 img 标签；当 images 为空返回 null

**章节来源**
- [apps/web/src/App.tsx:1367-1425](file://apps/web/src/App.tsx#L1367-L1425)
- [apps/web/src/App.tsx:1477-1544](file://apps/web/src/App.tsx#L1477-L1544)
- [apps/web/src/App.tsx:1459-1471](file://apps/web/src/App.tsx#L1459-L1471)

## 架构总览
下图展示应用主流程：用户登录后进入仪表盘，选择练习/考试模式，进入对应面板；面板内通过 QuestionViewer 展示题目，AnswerControl 处理答案输入，ImageGallery 展示图片；同时支持收藏、标记、AI 辅助、互动记录等功能。新架构采用 ProLayout 作为桌面端主要布局容器，antd-mobile 的 NavBar 和 TabBar 作为移动端导航基础。

```mermaid
graph TB
U["用户"]
L["登录界面<br/>LoginScreen"]
D["仪表盘<br/>Dashboard"]
P["练习面板<br/>PracticePanel"]
E["考试面板<br/>ExamPanel"]
QV["QuestionViewer"]
AC["AnswerControl"]
IG["ImageGallery"]
subgraph "桌面端 ProLayout 架构"
PL["ProLayout<br/>主布局容器"]
PC1["ProCard<br/>统计卡片"]
PC2["ProCard<br/>图表卡片"]
SC["StatisticCard<br/>指标卡片"]
end
subgraph "移动端 Mobile 架构"
NB["NavBar<br/>导航栏"]
TB["TabBar<br/>底部导航"]
MB["MobileButton<br/>移动按钮"]
MC["MobileCard<br/>移动卡片"]
MF["MobileForm<br/>移动表单"]
end
U --> L
L --> D
D --> P
D --> E
P --> QV
E --> QV
QV --> AC
QV --> IG
PL --> PC1
PL --> PC2
SC --> PC1
NB --> MB
NB --> MC
TB --> MF
```

**图表来源**
- [apps/web/src/App.tsx:368-446](file://apps/web/src/App.tsx#L368-L446)
- [apps/web/src/App.tsx:441-484](file://apps/web/src/App.tsx#L441-L484)
- [apps/web/src/App.tsx:2048-2052](file://apps/web/src/App.tsx#L2048-L2052)

## 详细组件分析

### QuestionViewer 组件
- 功能要点
  - 渲染题目元信息（编号、类型、章节、难度）
  - 渲染题干 HTML 与图片
  - 嵌入 AnswerControl 并传递选中答案与变更回调
  - 在 answered 为真时显示参考答案与解析
  - 使用 HtmlContentWithImages 包装题干与答案解析的 HTML 与图片
  - 支持记忆模式下的答案反推功能
- 属性接口
  - question: StudyQuestion
  - selectedAnswers: string[]
  - answered: boolean
  - displayMode: MemorizeDisplayMode
  - revealAnswer: boolean
  - revealExplanation: boolean
  - revealOptions: boolean
  - onSelectedAnswersChange: (answers: string[]) => void
- 事件与状态
  - 通过 onSelectedAnswersChange 将子组件的变更回传给父面板
  - answered 控制是否展示参考答案与解析
- 组件间通信
  - 父组件（PracticePanel/ExamPanel）向 QuestionViewer 传递当前题目、选中答案、是否已作答、变更回调
  - QuestionViewer -> AnswerControl：向下传递题型、选项、禁用状态与变更回调
  - QuestionViewer -> ImageGallery：向下传递题干/答案/解析中的图片

**章节来源**
- [apps/web/src/App.tsx:1367-1425](file://apps/web/src/App.tsx#L1367-L1425)

### AnswerControl 组件
- 功能要点
  - 单选/多选/判断：渲染 radio/checkbox，维护选中集合
  - 填空：单行输入框
  - 拖拽/连线：多行映射输入，按分隔符拆分
  - 选项图片：每个选项可携带图片，随选项一同渲染
- 属性接口
  - question: StudyQuestion
  - selectedAnswers: string[]
  - disabled: boolean
  - onChange: (answers: string[]) => void
- 事件与状态
  - onChange 回调用于向上游同步选中答案
  - disabled 为真时阻止用户交互
- 组件间通信
  - 向 QuestionViewer 回传选中答案
  - 与 ImageGallery 协作展示选项图片

**章节来源**
- [apps/web/src/App.tsx:1477-1544](file://apps/web/src/App.tsx#L1477-L1544)

### ImageGallery 组件
- 功能要点
  - 当 images 非空时渲染图片网格
  - 当 images 为空返回 null，避免无意义渲染
- 属性接口
  - images: QuestionImage[]
- 组件间通信
  - 由 QuestionViewer/HtmlContentWithImages 调用，展示题干/选项/答案/解析中的图片

**章节来源**
- [apps/web/src/App.tsx:1459-1471](file://apps/web/src/App.tsx#L1459-L1471)

### HtmlContentWithImages 组件
- 功能要点
  - 渲染 HTML 文本并自动补充缺失的图片（若 HTML 中未包含某些图片，则通过 ImageGallery 补充展示）
- 属性接口
  - className?: string
  - html: string
  - images: QuestionImage[]
- 关键逻辑
  - 过滤出 HTML 中未包含的图片，交给 ImageGallery 渲染

**章节来源**
- [apps/web/src/App.tsx:1448-1457](file://apps/web/src/App.tsx#L1448-L1457)

## 新组件体系

### ProLayout 组件
- 功能要点
  - 作为桌面端主要布局容器，提供侧边导航、面包屑、内容区域划分
  - 支持主题切换、头像菜单、动作按钮
  - 与 PageContainer 配合实现页面级内容管理
- 属性接口
  - title: string
  - logo: ReactNode
  - route: RouteItem[]
  - location: Location
  - menu: MenuConfig
  - avatarProps: AvatarProps
  - actionsRender: () => ReactNode[]
- 关键特性
  - 响应式布局，支持移动端适配
  - 深色/浅色主题切换
  - 自定义菜单项渲染

**章节来源**
- [apps/web/src/App.tsx:397-436](file://apps/web/src/App.tsx#L397-L436)

### ProCard 组件
- 功能要点
  - 作为专业卡片容器，提供带边框的内容区域
  - 支持标题、边框、内边距等配置
  - 与图表组件配合实现数据可视化展示
- 属性接口
  - title: string
  - bordered: boolean
  - children: ReactNode
- 关键特性
  - 网格布局适配
  - 内容区域自动填充
  - 主题色系支持

**章节来源**
- [apps/web/src/App.tsx:745-758](file://apps/web/src/App.tsx#L745-L758)
- [apps/web/src/App.tsx:773-794](file://apps/web/src/App.tsx#L773-L794)

### StatisticCard 组件
- 功能要点
  - 专门用于展示统计数据的卡片组件
  - 支持标题、数值、单位等统计信息展示
  - 与 ProCard 结合实现仪表盘效果
- 属性接口
  - className: string
  - statistic: StatisticConfig
- 关键特性
  - 数值格式化显示
  - 响应式布局
  - 主题色系适配

**章节来源**
- [apps/web/src/App.tsx:2048-2052](file://apps/web/src/App.tsx#L2048-L2052)

### ProForm 组件
- 功能要点
  - 专业表单组件，支持多种字段类型
  - 提供表单验证、提交控制等功能
  - 与 Ant Design Form 集成
- 属性接口
  - submitter: SubmitterProps
  - layout: FormLayout
  - className: string
  - children: ReactNode
- 关键特性
  - 垂直/水平布局支持
  - 自定义提交器
  - 表单联动

**章节来源**
- [apps/web/src/App.tsx:1696-1722](file://apps/web/src/App.tsx#L1696-L1722)

## 响应式架构

### 桌面端架构（ProLayout）
- 组件结构
  - DesktopAppShell：桌面端应用外壳
  - ProLayout：主布局容器
  - PageContainer：页面内容容器
  - ProCard：卡片内容容器
- 特点
  - 侧边导航菜单
  - 面包屑导航
  - 主题切换
  - 响应式布局

**章节来源**
- [apps/web/src/App.tsx:368-439](file://apps/web/src/App.tsx#L368-L439)

### 移动端架构（antd-mobile）
- 组件结构
  - MobileAppShell：移动端应用外壳
  - NavBar：顶部导航栏
  - TabBar：底部导航栏
  - MobileButton：移动按钮
  - MobileCard：移动卡片
  - MobileForm：移动表单
- 特点
  - 触摸友好的交互设计
  - 底部导航栏
  - 移动端专用组件
  - 响应式断点适配

**章节来源**
- [apps/web/src/App.tsx:441-484](file://apps/web/src/App.tsx#L441-L484)

## 依赖关系分析
- 组件依赖
  - Ant Design Pro：@ant-design/pro-components（ProLayout、ProCard、StatisticCard、ProForm）
  - Ant Design：antd（基础组件库）
  - Ant Design Mobile：antd-mobile（移动端组件库）
  - 图表组件：@ant-design/charts（Gauge、Column、Line）
- 类型依赖
  - Web 前端使用 api/client.ts 中的 StudyQuestion、QuestionImage、QuestionOption 等类型
  - 服务端 repository.ts 定义了 StudyQuestion、PracticeSession、ExamSession、ExamReport、StudyStats 等接口，供前端通过 apiRequest 获取
- 数据模型关系
  - QuestionImage 字段标识图片归属（题干、答案、解析、选项等）
  - StudyQuestion 扩展自 Question，增加 id、章节、知识点、难度、来源、标签、状态等

**章节来源**
- [apps/web/package.json:14-25](file://apps/web/package.json#L14-L25)
- [apps/web/src/api/client.ts:14-55](file://apps/web/src/api/client.ts#L14-L55)
- [apps/server/src/db/repository.ts:35-42](file://apps/server/src/db/repository.ts#L35-L42)

## 性能考量
- 组件懒加载
  - ProLayout、ProCard 等专业组件按需加载
  - antd-mobile 组件仅在移动端环境加载
- 图片渲染优化
  - ImageGallery 仅在 images 非空时渲染，避免空渲染开销
  - 图片最大高度限制，避免大图撑高布局导致重排
- 响应式性能
  - 使用媒体查询动态切换组件
  - 移动端组件轻量化设计
- 状态管理
  - 组件状态隔离，避免全局状态污染
  - 条件渲染减少不必要的组件实例化

**章节来源**
- [apps/web/src/App.tsx:1459-1471](file://apps/web/src/App.tsx#L1459-L1471)
- [apps/web/src/styles.css:430-484](file://apps/web/src/styles.css#L430-L484)

## 故障排查指南
- ProLayout 组件问题
  - 检查路由配置是否正确
  - 确认菜单项渲染函数实现
  - 验证主题切换功能
- antd-mobile 组件问题
  - 检查移动端断点配置
  - 确认组件导入路径正确
  - 验证触摸事件处理
- 图片未显示
  - 检查 QuestionImage 的 field、url、relativePath、publicPath 是否正确设置
  - 确认 HtmlContentWithImages 是否过滤出未包含在 HTML 中的图片
- 答案无法提交
  - 确认 PracticePanel/ExamPanel 的提交逻辑是否被禁用（如考试倒计时结束或已交卷）
  - 检查 AnswerControl 的 disabled 状态
- 交互异常
  - 检查 onSelectedAnswersChange 回调链路是否正确传递
  - 确认父组件状态更新逻辑（如 PracticePanel 的 selectedAnswers/answeredQuestions）

**章节来源**
- [apps/web/src/App.tsx:1367-1425](file://apps/web/src/App.tsx#L1367-L1425)
- [apps/web/src/App.tsx:1477-1544](file://apps/web/src/App.tsx#L1477-L1544)
- [apps/web/src/App.tsx:1459-1471](file://apps/web/src/App.tsx#L1459-L1471)

## 结论
本文档系统梳理了 XiaoQiqiao 学习平台 UI 组件库的全新架构设计，包括原有的 QuestionViewer、AnswerControl、ImageGallery 核心组件，以及新增的 Ant Design Pro 组件体系（ProLayout、ProCard、StatisticCard、ProForm）和 antd-mobile 移动端组件（NavBar、TabBar、MobileButton、MobileCard、MobileForm）。新架构实现了桌面端专业工作台与移动端便捷体验的双重支持，提供了响应式、可扩展的组件化解决方案。遵循本文的最佳实践，前端开发者可以高效地利用这些专业组件，构建高质量的学习平台界面。

## 附录

### 组件复用最佳实践
- Props 设计
  - 明确必要与可选属性，避免过度耦合
  - 使用受控组件模式，统一通过回调回传状态变更
  - 支持主题切换的属性设计
- 样式封装
  - 使用 CSS Grid/Flex 实现响应式布局
  - 为图片容器设置最大高度与边框，保证一致性
  - 移动端样式与桌面端样式分离
- 可访问性支持
  - 为按钮与输入控件提供语义化标签与提示
  - 为图片提供替代文本（alt），确保可读性
  - 支持键盘导航和屏幕阅读器
- 组件组合
  - ProLayout + ProCard + StatisticCard 实现专业仪表盘
  - antd-mobile 组件实现移动端原生体验
  - 条件渲染实现响应式组件切换

**章节来源**
- [apps/web/src/styles.css:430-484](file://apps/web/src/styles.css#L430-L484)
- [apps/web/src/App.tsx:1459-1471](file://apps/web/src/App.tsx#L1459-L1471)
- [apps/web/src/App.tsx:2048-2052](file://apps/web/src/App.tsx#L2048-L2052)