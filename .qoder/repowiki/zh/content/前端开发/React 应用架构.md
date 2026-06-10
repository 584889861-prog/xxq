# React 应用架构

<cite>
**本文引用的文件**
- [apps/web/src/RootApp.tsx](file://apps/web/src/RootApp.tsx)
- [apps/web/src/app.tsx](file://apps/web/src/app.tsx)
- [apps/web/src/hooks/useAppController.ts](file://apps/web/src/hooks/useAppController.ts)
- [apps/web/config/config.ts](file://apps/web/config/config.ts)
- [apps/web/package.json](file://apps/web/package.json)
- [apps/web/src/pages/AppPage.tsx](file://apps/web/src/pages/AppPage.tsx)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/web/src/styles.css](file://apps/web/src/styles.css)
</cite>

## 更新摘要
**变更内容**
- 完全移除 Vite + React 应用架构描述，替换为 Umi.js 应用架构
- 更新项目结构说明，反映 Umi.js 的路由系统和构建配置
- 修改核心组件分析，基于 Umi.js 的路由和状态管理
- 更新依赖分析，反映 Umi.js 和 Ant Design 生态系统的使用
- 移除 Vite 特定的配置和代理说明
- 新增 Umi.js 路由系统和插件机制说明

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
本文件为 XiaoQiqiao 学习平台的 React Web 应用架构文档，聚焦于基于 Umi.js 的现代 React 应用架构设计与实现细节。该应用采用 Umi.js 4.x 作为核心框架，结合 Ant Design 生态系统，实现了完整的路由系统、状态管理、用户认证和响应式设计。文档涵盖状态管理策略、视图切换机制、用户认证流程；同时梳理组件层次结构、路由系统设计原理、导航逻辑与页面切换动画；并提供组件生命周期管理最佳实践（副作用处理、状态同步、错误边界）。文档面向 React 开发者，既提供高层概览也包含代码级可视化图表与源码路径指引，便于理解与扩展。

## 项目结构
该应用采用 Umi.js 4.x + React 18 + TypeScript 构建，前端入口通过 Umi.js 的配置文件进行路由和构建配置，样式集中于 styles.css，API 客户端封装在 api/client.ts 中，开发服务器通过 Umi.js 的内置开发工具提供热更新和代理功能。

```mermaid
graph TB
A["浏览器"] --> B["Umi.js 路由系统"]
B --> C["RootApp.tsx 根组件"]
C --> D["各功能面板组件<br/>Dashboard/PracticePanel/ExamPanel/..."]
C --> E["Umi.js 插件系统<br/>路由、代理、构建优化"]
E --> F["后端服务<br/>/api/* 与 /question-images/*"]
```

**图表来源**
- [apps/web/config/config.ts:21-32](file://apps/web/config/config.ts#L21-L32)
- [apps/web/src/RootApp.tsx:25-51](file://apps/web/src/RootApp.tsx#L25-L51)
- [apps/web/package.json:8-13](file://apps/web/package.json#L8-L13)

**章节来源**
- [apps/web/config/config.ts:1-34](file://apps/web/config/config.ts#L1-L34)
- [apps/web/src/RootApp.tsx:1-148](file://apps/web/src/RootApp.tsx#L1-L148)
- [apps/web/package.json:1-32](file://apps/web/package.json#L1-L32)
- [apps/web/src/styles.css:1-826](file://apps/web/src/styles.css#L1-L826)

## 核心组件
- 根组件 RootApp：负责全局状态、视图切换、用户认证、侧边栏导航、主题切换、以及各功能面板的渲染调度。通过 Umi.js 的 history API 实现路由导航。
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
- Umi.js 集成：
  - AppPage 路由组件包装 RootApp
  - app.tsx 提供应用容器和错误边界
  - useAppController 钩子管理全局状态

**章节来源**
- [apps/web/src/RootApp.tsx:25-51](file://apps/web/src/RootApp.tsx#L25-L51)
- [apps/web/src/pages/AppPage.tsx:1-4](file://apps/web/src/pages/AppPage.tsx#L1-L4)
- [apps/web/src/app.tsx:8-21](file://apps/web/src/app.tsx#L8-L21)
- [apps/web/src/hooks/useAppController.ts:23-185](file://apps/web/src/hooks/useAppController.ts#L23-L185)

## 架构总览
应用采用 Umi.js 4.x 的现代化架构：通过配置文件定义路由系统，RootApp 作为根组件管理全局状态和视图切换，配合业务态（如 practiceState、examState）承载具体会话数据。API 请求通过统一的 apiRequest 封装进行，开发环境通过 Umi.js 代理将 /api 与 /question-images 请求转发至后端。

```mermaid
graph TB
subgraph "Umi.js 前端"
Root["RootApp.tsx<br/>全局状态(activeView, user, stats, categories, practiceState, examState, darkMode, loading/error)"]
Routes["Umi.js 路由系统<br/>/dashboard,/practice,/wrong,/favorite,/exam,/stats,/bank,/plan"]
API["apiRequest 封装<br/>fetch + credentials: include"]
AppContainer["app.tsx 应用容器<br/>AntdApp + ErrorBoundary"]
end
subgraph "后端"
Srv["/api/* 接口"]
Img["/question-images/* 静态资源"]
end
Root --> Routes
Root --> API
AppContainer --> Root
API --> Srv
API --> Img
```

**图表来源**
- [apps/web/src/RootApp.tsx:25-51](file://apps/web/src/RootApp.tsx#L25-L51)
- [apps/web/config/config.ts:21-32](file://apps/web/config/config.ts#L21-L32)
- [apps/web/src/app.tsx:8-21](file://apps/web/src/app.tsx#L8-L21)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

## 详细组件分析

### 根组件 RootApp：Umi.js 路由与状态管理
- 全局状态
  - 用户信息 user、统计数据 stats、题库分类 categories
  - 当前视图 activeView（通过 pathname 解析）
  - 练习会话 practiceState（session/questions/title）
  - 考试会话 examState（exam/questions/report）
  - 主题 darkMode、加载状态 isLoading、错误消息 errorMessage
- 生命周期与初始化
  - 首次挂载时调用 /api/auth/me 获取当前用户，成功后并行拉取统计数据与题库分类，最终关闭加载态
  - 通过 useLocation 和 history 确保 URL 与视图状态同步
- 视图切换机制
  - 通过 Umi.js 的 history.push 实现路由导航
  - 侧边栏按钮点击通过 activateNavigation 触发路由变化
  - 自动规范化 URL，确保路径一致性
- 认证流程
  - 登录：POST /api/auth/login，成功后设置 user 并刷新数据
  - 登出：POST /api/auth/logout，清理用户与业务态并重置 activeView
- 主题切换
  - 切换 darkMode 算法，配合 Ant Design 主题系统

```mermaid
sequenceDiagram
participant U as "用户"
participant RA as "RootApp"
participant UC as "useAppController"
participant API as "apiRequest"
participant S as "后端服务"
U->>RA : 打开页面
RA->>UC : 初始化状态管理
UC->>API : GET /api/auth/me
API->>S : 发起请求
S-->>API : 返回 {user}
API-->>UC : 用户信息
UC->>API : 并行 GET /api/stats/overview 与 GET /api/banks/1/categories
API->>S : 发起请求
S-->>API : 返回统计数据/分类
API-->>UC : 数据
UC->>RA : 设置 stats/categories，关闭 loading
RA->>RA : 渲染 Dashboard
```

**图表来源**
- [apps/web/src/RootApp.tsx:53-59](file://apps/web/src/RootApp.tsx#L53-L59)
- [apps/web/src/hooks/useAppController.ts:44-52](file://apps/web/src/hooks/useAppController.ts#L44-L52)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

**章节来源**
- [apps/web/src/RootApp.tsx:25-51](file://apps/web/src/RootApp.tsx#L25-L51)
- [apps/web/src/RootApp.tsx:53-59](file://apps/web/src/RootApp.tsx#L53-L59)
- [apps/web/src/hooks/useAppController.ts:44-52](file://apps/web/src/hooks/useAppController.ts#L44-L52)

### 登录屏 LoginScreen：认证入口
- 输入用户名/密码，表单提交触发 onLogin 回调
- 提交期间禁用按钮，捕获异常并通过 onError 回调设置错误消息
- 默认账号 admin，便于演示

```mermaid
sequenceDiagram
participant U as "用户"
participant LS as "LoginScreen"
participant UC as "useAppController"
participant API as "apiRequest"
U->>LS : 输入用户名/密码并提交
LS->>UC : handleLogin(username, password)
UC->>API : POST /api/auth/login
API->>API : fetch + credentials : include
API-->>UC : {user}
UC->>UC : setUser(user)，刷新数据
UC-->>U : 进入 Dashboard
Note over LS,UC : 失败时 onError 设置错误消息
```

**图表来源**
- [apps/web/src/hooks/useAppController.ts:63-71](file://apps/web/src/hooks/useAppController.ts#L63-L71)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

**章节来源**
- [apps/web/src/hooks/useAppController.ts:63-71](file://apps/web/src/hooks/useAppController.ts#L63-L71)

### 练习面板 PracticePanel：交互式刷题
- 关键状态
  - currentIndex：当前题目索引
  - selectedAnswers：当前题目的选择答案集合
  - answeredQuestions：已答题目的缓存（用于"立即看答案"或"批量看答案"）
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

**图表来源**
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)
- [apps/web/src/hooks/useAppController.ts:126-138](file://apps/web/src/hooks/useAppController.ts#L126-L138)

**章节来源**
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)
- [apps/web/src/hooks/useAppController.ts:126-138](file://apps/web/src/hooks/useAppController.ts#L126-L138)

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
participant UC as "useAppController"
participant API as "apiRequest"
participant S as "后端服务"
U->>EP : 开始考试
EP->>UC : startExam()
UC->>API : POST /api/exams
API->>S : 发起请求
S-->>API : 返回 exam + questions
API-->>UC : 设置 examState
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

**图表来源**
- [apps/web/src/hooks/useAppController.ts:126-138](file://apps/web/src/hooks/useAppController.ts#L126-L138)
- [apps/web/src/hooks/useAppController.ts:126-138](file://apps/web/src/hooks/useAppController.ts#L126-L138)

**章节来源**
- [apps/web/src/hooks/useAppController.ts:126-138](file://apps/web/src/hooks/useAppController.ts#L126-L138)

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

**图表来源**
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)

**章节来源**
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)

### 学习计划 StudyPlanPanel：目标与提醒
- 加载：并行获取学习计划与今日任务
- 编辑：设置考试日期、每日目标、提醒时间
- 保存：PUT /api/study-plan
- 快捷练习：今日任务、待复习、反复练习、冲刺计划

```mermaid
sequenceDiagram
participant SP as "StudyPlanPanel"
participant UC as "useAppController"
participant API as "apiRequest"
participant S as "后端服务"
SP->>UC : 获取计划数据
UC->>API : GET /api/study-plan
API->>S : 发起请求
S-->>API : 返回 plan
API-->>UC : 设置 plan
UC->>API : GET /api/study-plan/today
API->>S : 发起请求
S-->>API : 返回 task
API-->>UC : 设置 task
SP->>API : PUT /api/study-plan
API->>S : 发起请求
S-->>API : 返回 plan
API-->>UC : 更新 plan 并刷新
```

**图表来源**
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)

**章节来源**
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)

### Umi.js 集成与应用容器
- AppPage 路由组件：将 RootApp 包装为 Umi.js 路由组件
- app.tsx 应用容器：提供 Ant Design 应用容器和全局错误边界
- useAppController 钩子：管理全局状态，处理用户认证和业务逻辑
- 路由系统：通过 config/config.ts 定义路由规则，支持通配符路由

**章节来源**
- [apps/web/src/pages/AppPage.tsx:1-4](file://apps/web/src/pages/AppPage.tsx#L1-L4)
- [apps/web/src/app.tsx:8-21](file://apps/web/src/app.tsx#L8-L21)
- [apps/web/src/hooks/useAppController.ts:23-185](file://apps/web/src/hooks/useAppController.ts#L23-L185)
- [apps/web/config/config.ts:21-32](file://apps/web/config/config.ts#L21-L32)

## 依赖分析
- 运行时依赖
  - react、react-dom：框架基础
  - umi：Umi.js 4.x 核心框架
  - antd：Ant Design 设计系统
  - antd-mobile：移动端设计系统
  - @ant-design/icons：图标库
  - @ant-design/pro-components：高级组件
  - @xqq-study/shared：共享包
- 开发依赖
  - typescript、@types/react、@types/react-dom：类型定义
- 构建与运行脚本
  - dev/build/preview：分别对应开发、构建、预览
  - 通过 umi dev、umi build、umi preview 命令执行
- 样式与主题
  - styles.css：全局样式，含深色主题类名切换
  - Ant Design 主题系统集成
- API 客户端
  - apiRequest：统一 fetch 封装，携带 cookies，JSON 解析与错误处理
- 路由与代理
  - 无外部路由库，使用 Umi.js 路由系统
  - Umi.js 代理：/api -> 后端服务，/question-images -> 后端静态资源

```mermaid
graph LR
P["package.json 依赖"] --> R["react/react-dom"]
P --> U["umi"]
P --> A["antd/antd-mobile"]
P --> AC["@ant-design/pro-components"]
P --> AS["@xqq-study/shared"]
T["tsconfig.json"] --> JSX["jsx: react-jsx"]
C["config/config.ts"] --> Routes["Umi.js 路由配置"]
C --> Proxy["/api 与 /question-images 代理"]
S["styles.css"] --> Theme["Ant Design 主题系统"]
AP["app.tsx"] --> Root["RootApp 组件"]
Root --> API["apiRequest 封装"]
API --> Srv["后端服务"]
```

**图表来源**
- [apps/web/package.json:15-30](file://apps/web/package.json#L15-L30)
- [apps/web/config/config.ts:6-33](file://apps/web/config/config.ts#L6-L33)
- [apps/web/src/app.tsx:8-21](file://apps/web/src/app.tsx#L8-L21)
- [apps/web/src/styles.css:664-747](file://apps/web/src/styles.css#L664-L747)

**章节来源**
- [apps/web/package.json:1-32](file://apps/web/package.json#L1-L32)
- [apps/web/config/config.ts:1-34](file://apps/web/config/config.ts#L1-L34)
- [apps/web/src/app.tsx:1-21](file://apps/web/src/app.tsx#L1-L21)
- [apps/web/src/styles.css:1-826](file://apps/web/src/styles.css#L1-L826)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

## 性能考虑
- 并行加载：初始化时并行获取统计数据与题库分类，减少首屏等待
- 本地缓存：PracticePanel 使用 answeredQuestions 缓存已答题目，避免重复请求
- 条件渲染：activeView 控制面板渲染，避免不必要的组件树
- 图片优化：QuestionImageEditor 校验相对路径并生成公共访问路径，减少无效请求
- 倒计时：ExamPanel 使用 window.setInterval，离开页面时清理定时器，防止内存泄漏
- 样式：Ant Design 主题系统通过算法切换，避免动态样式计算
- Umi.js 优化：esbuildMinifyIIFE 减少打包体积，codeSplitting 优化代码分割

## 故障排查指南
- 登录失败
  - 检查 /api/auth/login 是否返回 {user}，确认 credentials: include 生效
  - 查看 onError 设置的错误消息
- 刷新数据失败
  - 检查 /api/stats/overview 与 /api/banks/1/categories 的响应
  - 确认 Umi.js 代理配置与后端连通性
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
- Umi.js 路由问题
  - 检查 config/config.ts 中的路由配置
  - 确认 getViewPath 和 getViewNameFromPathname 的路径映射
- 应用容器问题
  - 检查 app.tsx 中的 AntdApp 包装和错误边界配置

**章节来源**
- [apps/web/src/hooks/useAppController.ts:63-71](file://apps/web/src/hooks/useAppController.ts#L63-L71)
- [apps/web/src/hooks/useAppController.ts:102-124](file://apps/web/src/hooks/useAppController.ts#L102-L124)
- [apps/web/src/hooks/useAppController.ts:126-138](file://apps/web/src/hooks/useAppController.ts#L126-L138)
- [apps/web/config/config.ts:11-20](file://apps/web/config/config.ts#L11-L20)
- [apps/web/src/app.tsx:8-21](file://apps/web/src/app.tsx#L8-L21)

## 结论
该应用以 Umi.js 4.x 为基础，采用 RootApp 为核心组件，结合 Ant Design 生态系统，实现了完整的路由系统、状态管理和用户认证。通过 Umi.js 的路由系统替代了原有的视图状态驱动方案，提供了更标准的 SPA 开发体验。组件职责清晰、状态流明确、错误处理统一，具备良好的可维护性与扩展性。建议后续可引入更细粒度的状态管理、国际化支持与测试策略以进一步提升质量。

## 附录
- 数据模型与 API 客户端
  - 用户、题目、选项、图片、状态、会话、报告、分类、统计、计划、任务、交互等接口类型均在 api/client.ts 中定义
- 样式与主题
  - styles.css 提供深色主题切换与移动端适配
  - Ant Design 主题系统集成
- Umi.js 配置
  - config/config.ts 提供路由、代理、构建等配置
  - 支持通配符路由和自定义代理规则

**章节来源**
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)
- [apps/web/src/styles.css:664-747](file://apps/web/src/styles.css#L664-L747)
- [apps/web/config/config.ts:1-34](file://apps/web/config/config.ts#L1-L34)