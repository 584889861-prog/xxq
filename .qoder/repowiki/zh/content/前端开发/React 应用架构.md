# React 应用架构

<cite>
**本文引用的文件**
- [apps/web/src/App.tsx](file://apps/web/src/App.tsx)
- [apps/web/src/main.tsx](file://apps/web/src/main.tsx)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/web/src/styles.css](file://apps/web/src/styles.css)
- [apps/web/vite.config.ts](file://apps/web/vite.config.ts)
- [apps/web/package.json](file://apps/web/package.json)
- [apps/web/tsconfig.json](file://apps/web/tsconfig.json)
- [apps/web/index.html](file://apps/web/index.html)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [依赖分析](#依赖分析)
7. [性能考虑](#性能考虑)
8. [故障排查指南](#故障排查指南)
9. [结论](#结论)
10. [附录](#附录)

## 简介
本文件为 XiaoQiqiao 学习平台的 React Web 应用架构文档，聚焦于主组件 App.tsx 的设计模式与实现细节，涵盖状态管理策略、视图切换机制、用户认证流程；同时梳理组件层次结构、路由系统设计原理（基于视图状态而非外部路由库）、导航逻辑与页面切换动画；并提供组件生命周期管理最佳实践（副作用处理、状态同步、错误边界）。文档面向 React 开发者，既提供高层概览也包含代码级可视化图表与源码路径指引，便于理解与扩展。

## 项目结构
该应用采用 Vite + React 19 构建，前端入口在 main.tsx 中挂载根组件 App，样式集中于 styles.css，API 客户端封装在 api/client.ts 中，开发服务器通过 vite.config.ts 配置代理到后端服务。

```mermaid
graph TB
A["浏览器"] --> B["index.html"]
B --> C["main.tsx"]
C --> D["App.tsx"]
D --> E["各功能面板组件<br/>Dashboard/PracticePanel/ExamPanel/..."]
D --> F["apiRequest 封装<br/>/api 前缀代理"]
F --> G["后端服务<br/>/api/* 与 /question-images/*"]
```

图表来源
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/App.tsx:67-219](file://apps/web/src/App.tsx#L67-L219)
- [apps/web/vite.config.ts:1-17](file://apps/web/vite.config.ts#L1-L17)

章节来源
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/styles.css:1-826](file://apps/web/src/styles.css#L1-L826)
- [apps/web/vite.config.ts:1-17](file://apps/web/vite.config.ts#L1-L17)
- [apps/web/package.json:1-24](file://apps/web/package.json#L1-L24)
- [apps/web/tsconfig.json:1-17](file://apps/web/tsconfig.json#L1-L17)
- [apps/web/index.html:1-13](file://apps/web/index.html#L1-L13)

## 核心组件
- 根组件 App：负责全局状态、视图切换、用户认证、侧边栏导航、主题切换、以及各功能面板的渲染调度。
- 登录屏 LoginScreen：处理用户名/密码输入与登录提交，统一错误提示。
- 视图容器：
  - Dashboard：学习工作台，聚合统计数据、章节练习、薄弱知识点等。
  - PracticePanel：练习面板，支持多种练习模式、即时/批量看答案、交互式笔记/纠错/评论、AI 辅助讲解等。
  - ExamPanel：模拟考试，倒计时、答题页签、交卷与报告展示。
  - StatsPanel：数据统计，章节正确率、考试趋势等。
  - QuestionBankPanel：题库管理，筛选、编辑、图片管理、按知识点练习。
  - StudyPlanPanel：学习计划，目标设定、提醒、阶段化任务。
- 通用组件：
  - PageHeader、Metric、IconButton、ProgressPill、Segmented、EmptyPanel 等。

章节来源
- [apps/web/src/App.tsx:67-219](file://apps/web/src/App.tsx#L67-L219)
- [apps/web/src/App.tsx:221-273](file://apps/web/src/App.tsx#L221-L273)
- [apps/web/src/App.tsx:275-353](file://apps/web/src/App.tsx#L275-L353)
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)
- [apps/web/src/App.tsx:561-656](file://apps/web/src/App.tsx#L561-L656)
- [apps/web/src/App.tsx:1089-1127](file://apps/web/src/App.tsx#L1089-L1127)
- [apps/web/src/App.tsx:792-954](file://apps/web/src/App.tsx#L792-L954)
- [apps/web/src/App.tsx:1017-1087](file://apps/web/src/App.tsx#L1017-L1087)

## 架构总览
应用采用“单页应用 + 视图状态驱动”的轻量路由方案：通过一个 activeView 状态控制当前展示的面板，配合若干业务态（如 practiceState、examState）承载具体会话数据。API 请求通过统一的 apiRequest 封装进行，开发环境通过 Vite 代理将 /api 与 /question-images 请求转发至后端。

```mermaid
graph TB
subgraph "前端"
Root["App.tsx<br/>全局状态(activeView, user, stats, categories, practiceState, examState, darkMode, loading/error)"]
Views["视图容器<br/>Dashboard/PracticePanel/ExamPanel/StatsPanel/QuestionBankPanel/StudyPlanPanel"]
API["apiRequest 封装<br/>fetch + credentials: include"]
end
subgraph "后端"
Srv["/api/* 接口"]
Img["/question-images/* 静态资源"]
end
Root --> Views
Root --> API
API --> Srv
API --> Img
```

图表来源
- [apps/web/src/App.tsx:67-219](file://apps/web/src/App.tsx#L67-L219)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)
- [apps/web/vite.config.ts:8-12](file://apps/web/vite.config.ts#L8-L12)

## 详细组件分析

### 主组件 App：状态管理与视图切换
- 全局状态
  - 用户信息 user、统计数据 stats、题库分类 categories
  - 当前视图 activeView（dashboard/practice/wrong/favorite/exam/stats/bank/plan）
  - 练习会话 practiceState（session/questions/title）
  - 考试会话 examState（exam/questions/report）
  - 主题 darkMode、加载状态 isLoading、错误消息 errorMessage
- 生命周期与初始化
  - 首次挂载时调用 /api/auth/me 获取当前用户，成功后并行拉取统计数据与题库分类，最终关闭加载态
- 视图切换机制
  - 侧边栏按钮点击设置 activeView；部分按钮还会触发 startPractice 或 startExam 并自动跳转到对应视图
  - 登录成功后刷新仪表盘并进入 dashboard
  - 登出时清空所有业务态并回到 dashboard
- 认证流程
  - 登录：POST /api/auth/login，成功后设置 user 并刷新数据
  - 登出：POST /api/auth/logout，清理用户与业务态并重置 activeView
- 主题切换
  - 切换 darkMode 类名，配合 styles.css 的深色主题样式

```mermaid
sequenceDiagram
participant U as "用户"
participant App as "App.tsx"
participant API as "apiRequest"
participant S as "后端服务"
U->>App : 打开页面
App->>API : GET /api/auth/me
API->>S : 发起请求
S-->>API : 返回 {user}
API-->>App : 用户信息
App->>API : 并行 GET /api/stats/overview 与 GET /api/banks/1/categories
API->>S : 发起请求
S-->>API : 返回统计数据/分类
API-->>App : 数据
App->>App : 设置 stats/categories，关闭 loading
App-->>U : 渲染 Dashboard
```

图表来源
- [apps/web/src/App.tsx:78-95](file://apps/web/src/App.tsx#L78-L95)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

章节来源
- [apps/web/src/App.tsx:67-115](file://apps/web/src/App.tsx#L67-L115)
- [apps/web/src/App.tsx:141-219](file://apps/web/src/App.tsx#L141-L219)

### 登录屏 LoginScreen：认证入口
- 输入用户名/密码，表单提交触发 onLogin 回调
- 提交期间禁用按钮，捕获异常并通过 onError 回调设置错误消息
- 默认账号 admin，便于演示

```mermaid
sequenceDiagram
participant U as "用户"
participant LS as "LoginScreen"
participant App as "App.tsx"
participant API as "apiRequest"
U->>LS : 输入用户名/密码并提交
LS->>App : onLogin(username, password)
App->>API : POST /api/auth/login
API->>API : fetch + credentials : include
API-->>App : {user}
App->>App : setUser(user)，刷新数据
App-->>U : 进入 Dashboard
Note over LS,App : 失败时 onError 设置错误消息
```

图表来源
- [apps/web/src/App.tsx:221-273](file://apps/web/src/App.tsx#L221-L273)
- [apps/web/src/App.tsx:97-105](file://apps/web/src/App.tsx#L97-L105)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

章节来源
- [apps/web/src/App.tsx:221-273](file://apps/web/src/App.tsx#L221-L273)

### 练习面板 PracticePanel：交互式刷题
- 关键状态
  - currentIndex：当前题目索引
  - selectedAnswers：当前题目的选择答案集合
  - answeredQuestions：已答题目的缓存（用于“立即看答案”或“批量看答案”）
  - answerMode：immediate 或 batch
  - interactions/aiContent：交互式笔记/纠错/评论与 AI 辅助内容
- 交互逻辑
  - 选择答案并提交，更新 answeredQuestions 并刷新统计数据
  - 更新题目状态（收藏/重点/掌握程度），并同步刷新
  - AI 助手：讲解、相似题、章节总结；语音朗读
  - 分页器：上一题/下一题；支持批量查看答案
- 与后端交互
  - 提交答案：POST /api/practice/sessions/{id}/answers
  - 更新题目状态：PATCH /api/questions/{id}/state
  - 获取题目交互：GET /api/questions/{id}/interactions
  - AI：POST /api/ai/{explain|similar|summary}

```mermaid
flowchart TD
Start(["进入练习"]) --> LoadSession["加载会话与题目列表"]
LoadSession --> Select["选择答案"]
Select --> Submit{"是否提交？"}
Submit --> |是| PostAnswer["POST /api/practice/sessions/{id}/answers"]
PostAnswer --> UpdateCache["更新 answeredQuestions 缓存"]
UpdateCache --> Refresh["刷新统计数据"]
Submit --> |否| View["仅预览"]
View --> Mode{"答案模式？"}
Mode --> |立即| Show["显示参考答案与解析"]
Mode --> |批量| Batch["批量查看答案"]
Refresh --> Next["下一题/上一题"]
Next --> End(["结束"])
```

图表来源
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)
- [apps/web/src/App.tsx:394-427](file://apps/web/src/App.tsx#L394-L427)
- [apps/web/src/App.tsx:446-464](file://apps/web/src/App.tsx#L446-L464)

章节来源
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)

### 模拟考试 ExamPanel：限时作答与报告
- 关键状态
  - currentIndex：当前题目索引
  - answerMap：按题目 ID 记录的答案映射
  - remainingSeconds：剩余秒数（倒计时）
  - examState.report：交卷后的报告
- 交互逻辑
  - 倒计时：每秒递减，归零自动提交
  - 交卷：POST /api/exams/{id}/submit，返回报告并刷新
  - 报告页：展示得分、正确率、错题数等指标
- 与后端交互
  - 创建考试：POST /api/exams
  - 交卷：POST /api/exams/{id}/submit

```mermaid
sequenceDiagram
participant U as "用户"
participant EP as "ExamPanel"
participant API as "apiRequest"
participant S as "后端服务"
U->>EP : 开始考试
EP->>API : POST /api/exams
API->>S : 发起请求
S-->>API : 返回 exam + questions
API-->>EP : 设置 examState
loop 每秒
EP->>EP : remainingSeconds--
end
alt remainingSeconds == 0
EP->>API : POST /api/exams/{id}/submit
API->>S : 发起请求
S-->>API : 返回 report
API-->>EP : 设置 report
EP-->>U : 展示报告
end
```

图表来源
- [apps/web/src/App.tsx:561-656](file://apps/web/src/App.tsx#L561-L656)
- [apps/web/src/App.tsx:593-610](file://apps/web/src/App.tsx#L593-L610)

章节来源
- [apps/web/src/App.tsx:561-656](file://apps/web/src/App.tsx#L561-L656)

### 题库管理 QuestionBankPanel：筛选与编辑
- 筛选条件：关键词、章节、题型、难度、标签
- 列表与编辑：左侧列表展示题目，右侧编辑器支持题干、答案、解析、图片、标签等字段
- 图片编辑：支持为不同字段绑定图片，校验相对路径格式并生成公共访问路径
- 保存：PATCH /api/questions/{id}，并同步更新本地列表
- 按知识点练习：根据选中知识点启动练习

```mermaid
flowchart TD
Init["初始化：拉取题库列表"] --> Filter["应用筛选条件"]
Filter --> List["渲染题目列表"]
List --> Select["选择题目"]
Select --> Edit["编辑题干/答案/解析/图片/标签"]
Edit --> Save["PATCH /api/questions/{id}"]
Save --> Update["更新本地列表"]
Update --> Practice["按知识点练习"]
```

图表来源
- [apps/web/src/App.tsx:792-954](file://apps/web/src/App.tsx#L792-L954)
- [apps/web/src/App.tsx:844-879](file://apps/web/src/App.tsx#L844-L879)
- [apps/web/src/App.tsx:1012-1015](file://apps/web/src/App.tsx#L1012-L1015)

章节来源
- [apps/web/src/App.tsx:792-954](file://apps/web/src/App.tsx#L792-L954)

### 学习计划 StudyPlanPanel：目标与提醒
- 加载：并行获取学习计划与今日任务
- 编辑：设置考试日期、每日目标、提醒时间
- 保存：PUT /api/study-plan
- 快捷练习：今日任务、待复习、反复练习、冲刺计划

```mermaid
sequenceDiagram
participant SP as "StudyPlanPanel"
participant API as "apiRequest"
participant S as "后端服务"
SP->>API : GET /api/study-plan
API->>S : 发起请求
S-->>API : 返回 plan
API-->>SP : 设置 plan
SP->>API : GET /api/study-plan/today
API->>S : 发起请求
S-->>API : 返回 task
API-->>SP : 设置 task
SP->>API : PUT /api/study-plan
API->>S : 发起请求
S-->>API : 返回 plan
API-->>SP : 更新 plan 并刷新
```

图表来源
- [apps/web/src/App.tsx:1017-1087](file://apps/web/src/App.tsx#L1017-L1087)
- [apps/web/src/App.tsx:1030-1055](file://apps/web/src/App.tsx#L1030-L1055)

章节来源
- [apps/web/src/App.tsx:1017-1087](file://apps/web/src/App.tsx#L1017-L1087)

### 通用组件与工具
- PageHeader：页面标题与副标题，可附加操作按钮
- Metric：指标卡片组件
- IconButton：图标按钮
- ProgressPill：进度徽章
- Segmented：分段选择器
- EmptyPanel：空状态面板
- QuestionViewer：问题展示与答案控件
- HtmlContentWithImages/ImageGallery：HTML 内容与图片展示
- AnswerControl：根据题型渲染单选/多选/填空/拖拽等控件
- speakText：文本转语音
- formatDuration：时长格式化

章节来源
- [apps/web/src/App.tsx:1138-1148](file://apps/web/src/App.tsx#L1138-L1148)
- [apps/web/src/App.tsx:1129-1136](file://apps/web/src/App.tsx#L1129-L1136)
- [apps/web/src/App.tsx:1150-1157](file://apps/web/src/App.tsx#L1150-L1157)
- [apps/web/src/App.tsx:1159-1161](file://apps/web/src/App.tsx#L1159-L1161)
- [apps/web/src/App.tsx:1163-1183](file://apps/web/src/App.tsx#L1163-L1183)
- [apps/web/src/App.tsx:1185-1195](file://apps/web/src/App.tsx#L1185-L1195)
- [apps/web/src/App.tsx:658-699](file://apps/web/src/App.tsx#L658-L699)
- [apps/web/src/App.tsx:701-724](file://apps/web/src/App.tsx#L701-L724)
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)
- [apps/web/src/App.tsx:1197-1205](file://apps/web/src/App.tsx#L1197-L1205)
- [apps/web/src/App.tsx:1207-1211](file://apps/web/src/App.tsx#L1207-L1211)

## 依赖分析
- 运行时依赖
  - react、react-dom：框架基础
  - lucide-react：图标库
  - @vitejs/plugin-react：Vite React 插件
  - vite：构建与开发服务器
- 开发依赖
  - typescript、@types/react、@types/react-dom：类型定义
- 构建与运行脚本
  - dev/build/preview：分别对应开发、构建、预览
- 样式与主题
  - styles.css：全局样式，含深色主题类名切换
- API 客户端
  - apiRequest：统一 fetch 封装，携带 cookies，JSON 解析与错误处理
- 路由与代理
  - 无外部路由库，使用 activeView 实现视图切换
  - Vite 代理：/api -> 后端服务，/question-images -> 后端静态资源

```mermaid
graph LR
P["package.json 依赖"] --> R["react/react-dom"]
P --> L["lucide-react"]
P --> V["vite/@vitejs/plugin-react"]
T["tsconfig.json"] --> JSX["jsx: react-jsx"]
C["vite.config.ts"] --> Proxy["/api 与 /question-images 代理"]
S["styles.css"] --> Theme["深色主题类名切换"]
M["main.tsx"] --> Root["<App/>"]
Root --> API["apiRequest 封装"]
API --> Srv["后端服务"]
```

图表来源
- [apps/web/package.json:11-23](file://apps/web/package.json#L11-L23)
- [apps/web/tsconfig.json:3-12](file://apps/web/tsconfig.json#L3-L12)
- [apps/web/vite.config.ts:1-17](file://apps/web/vite.config.ts#L1-L17)
- [apps/web/src/styles.css:664-747](file://apps/web/src/styles.css#L664-L747)
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/App.tsx:67-219](file://apps/web/src/App.tsx#L67-L219)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

章节来源
- [apps/web/package.json:1-24](file://apps/web/package.json#L1-L24)
- [apps/web/tsconfig.json:1-17](file://apps/web/tsconfig.json#L1-L17)
- [apps/web/vite.config.ts:1-17](file://apps/web/vite.config.ts#L1-L17)
- [apps/web/src/styles.css:1-826](file://apps/web/src/styles.css#L1-L826)
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

## 性能考虑
- 并行加载：初始化时并行获取统计数据与题库分类，减少首屏等待
- 本地缓存：PracticePanel 使用 answeredQuestions 缓存已答题目，避免重复请求
- 条件渲染：activeView 控制面板渲染，避免不必要的组件树
- 图片优化：QuestionImageEditor 校验相对路径并生成公共访问路径，减少无效请求
- 倒计时：ExamPanel 使用 window.setInterval，离开页面时清理定时器，防止内存泄漏
- 样式：深色主题通过类名切换，避免动态样式计算

[本节为通用性能建议，不直接分析具体文件]

## 故障排查指南
- 登录失败
  - 检查 /api/auth/login 是否返回 {user}，确认 credentials: include 生效
  - 查看 onError 设置的错误消息
- 刷新数据失败
  - 检查 /api/stats/overview 与 /api/banks/1/categories 的响应
  - 确认网络代理配置与后端连通性
- 练习提交失败
  - 检查 /api/practice/sessions/{id}/answers 的请求体与响应
  - 确认 answeredQuestions 缓存与 onRefresh 调用
- 考试交卷失败
  - 检查 /api/exams/{id}/submit 的请求体与后端逻辑
  - 确认 remainingSeconds 归零触发逻辑
- 题库编辑保存失败
  - 检查 PATCH /api/questions/{id} 的请求体字段与图片路径格式
  - 确认 IMAGE_RELATIVE_PATH_PATTERN 校验与 publicPath 生成
- 图片无法显示
  - 检查 /question-images/* 代理是否正确指向后端
  - 确认 htmlContainsImage 与 ImageGallery 的匹配逻辑

章节来源
- [apps/web/src/App.tsx:97-105](file://apps/web/src/App.tsx#L97-L105)
- [apps/web/src/App.tsx:394-427](file://apps/web/src/App.tsx#L394-L427)
- [apps/web/src/App.tsx:593-610](file://apps/web/src/App.tsx#L593-L610)
- [apps/web/src/App.tsx:844-879](file://apps/web/src/App.tsx#L844-L879)
- [apps/web/src/App.tsx:726-728](file://apps/web/src/App.tsx#L726-L728)
- [apps/web/vite.config.ts:8-12](file://apps/web/vite.config.ts#L8-L12)

## 结论
该应用以 App.tsx 为核心，采用“视图状态 + 业务态”的轻量路由与状态管理模式，结合统一的 API 客户端与 Vite 代理，实现了从登录认证到练习、考试、题库管理、学习计划与数据统计的完整学习闭环。组件职责清晰、状态流明确、错误处理统一，具备良好的可维护性与扩展性。建议后续可引入错误边界、状态持久化与更细粒度的懒加载策略以进一步提升稳定性与性能。

[本节为总结性内容，不直接分析具体文件]

## 附录
- 数据模型与 API 客户端
  - 用户、题目、选项、图片、状态、会话、报告、分类、统计、计划、任务、交互等接口类型均在 api/client.ts 中定义
- 样式与主题
  - styles.css 提供深色主题切换与移动端适配

章节来源
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)
- [apps/web/src/styles.css:664-747](file://apps/web/src/styles.css#L664-L747)