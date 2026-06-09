# API 客户端设计

<cite>
**本文引用的文件**
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/server/src/app.ts](file://apps/server/src/app.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/index.ts](file://apps/server/src/index.ts)
- [apps/server/src/config.ts](file://apps/server/src/config.ts)
- [apps/server/src/session.d.ts](file://apps/server/src/session.d.ts)
- [apps/server/test/api.test.ts](file://apps/server/test/api.test.ts)
- [apps/web/src/App.tsx](file://apps/web/src/App.tsx)
- [apps/web/src/main.tsx](file://apps/web/src/main.tsx)
- [apps/web/package.json](file://apps/web/package.json)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [依赖关系分析](#依赖关系分析)
7. [性能考量](#性能考量)
8. [故障排查指南](#故障排查指南)
9. [结论](#结论)
10. [附录](#附录)

## 简介
本文件面向前端开发者，系统性阐述 XiaoQiqiao 学习平台的 API 客户端设计与使用方法。重点包括：
- apiRequest 函数的设计原理：请求封装、错误处理、响应解析
- 各类 API 端点的调用方式：认证、练习、考试、统计等
- 数据模型定义：StudyQuestion、PracticeSession、ExamSession 等核心类型
- 最佳实践：并发请求、缓存策略、重试机制
- 前端集成与扩展方法

## 项目结构
该仓库采用前后端分离架构：
- 前端 Web 应用位于 apps/web，基于 React 构建，通过 apiRequest 统一访问后端服务
- 后端服务位于 apps/server，基于 Express 实现 REST API，包含认证、练习、考试、统计等模块

```mermaid
graph TB
subgraph "前端 Web 应用"
WEB_MAIN["apps/web/src/main.tsx"]
WEB_APP["apps/web/src/App.tsx"]
WEB_CLIENT["apps/web/src/api/client.ts"]
end
subgraph "后端服务"
SERVER_INDEX["apps/server/src/index.ts"]
SERVER_APP["apps/server/src/app.ts"]
SERVER_REPO["apps/server/src/db/repository.ts"]
SERVER_CFG["apps/server/src/config.ts"]
SERVER_SESS["apps/server/src/session.d.ts"]
end
WEB_MAIN --> WEB_APP
WEB_APP --> WEB_CLIENT
WEB_CLIENT --> SERVER_APP
SERVER_INDEX --> SERVER_APP
SERVER_APP --> SERVER_REPO
SERVER_APP --> SERVER_SESS
SERVER_INDEX --> SERVER_CFG
```

**图表来源**
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/App.tsx:1-800](file://apps/web/src/App.tsx#L1-L800)
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/app.ts:1-566](file://apps/server/src/app.ts#L1-L566)
- [apps/server/src/db/repository.ts:1-242](file://apps/server/src/db/repository.ts#L1-L242)
- [apps/server/src/config.ts:1-63](file://apps/server/src/config.ts#L1-L63)
- [apps/server/src/session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)

**章节来源**
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/App.tsx:1-800](file://apps/web/src/App.tsx#L1-L800)
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/app.ts:1-566](file://apps/server/src/app.ts#L1-L566)
- [apps/server/src/db/repository.ts:1-242](file://apps/server/src/db/repository.ts#L1-L242)
- [apps/server/src/config.ts:1-63](file://apps/server/src/config.ts#L1-L63)
- [apps/server/src/session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)

## 核心组件
本节聚焦前端 API 客户端的核心实现与数据模型。

- apiRequest 函数
  - 统一的请求入口，自动携带凭据与 JSON 头部
  - 对非 OK 响应进行错误提取并抛出
  - 自动解析 JSON 响应体并返回强类型结果
  - 典型用法：认证登录、练习会话、考试提交、统计数据获取等

- 数据模型（前端侧）
  - 用户 User、问题选项 QuestionOption、图片 QuestionImage、问题状态 QuestionState
  - 学习题 StudyQuestion：包含题干、选项、参考答案、解析、标签、难度、章节、知识点等
  - 练习会话 PracticeSession：包含模式、题目 ID 列表、创建时间
  - 考试会话 ExamSession：包含题目 ID 列表、时长、开始/提交时间
  - 考试报告 ExamReport：包含总题数、正确数、得分、耗时、错题列表
  - 分类 CategoryResponse：章节、题型、难度分布
  - 统计概览 StatsOverview：累计答题、正确率、错题数、收藏数、今日答题、平均耗时、章节准确率、薄弱知识点、考试趋势、连续学习天数、进度百分比
  - 学习计划 StudyPlan：考试日期、每日目标、提醒时间、更新时间
  - 今日学习任务 TodayStudyTask：每日目标、剩余天数、今日待完成数、未尝试数、阶段、摘要
  - 问题互动 QuestionInteraction 与 QuestionInteractions：笔记、反馈、评论集合

**章节来源**
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)

## 架构总览
前端通过 apiRequest 与后端交互，后端以 Express 提供 REST 接口，并通过 Repository 抽象访问底层存储。认证采用会话机制，要求登录态才能访问受保护资源。

```mermaid
sequenceDiagram
participant FE as "前端应用<br/>apps/web/src/App.tsx"
participant API as "API 客户端<br/>apps/web/src/api/client.ts"
participant BE as "后端服务<br/>apps/server/src/app.ts"
participant Repo as "仓储层<br/>apps/server/src/db/repository.ts"
FE->>API : 调用 apiRequest(路径, 配置)
API->>BE : fetch(路径, {credentials : 'include', headers})
BE->>Repo : 调用业务逻辑(校验参数/权限)
Repo-->>BE : 返回数据
BE-->>API : JSON 响应
API-->>FE : 解析并返回强类型结果
```

**图表来源**
- [apps/web/src/App.tsx:1-800](file://apps/web/src/App.tsx#L1-L800)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)
- [apps/server/src/app.ts:122-469](file://apps/server/src/app.ts#L122-L469)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)

## 详细组件分析

### apiRequest 函数设计与实现
- 请求封装
  - 默认携带凭据（跨域场景下保持会话）
  - 固定 JSON Content-Type，合并用户自定义头部
- 错误处理
  - 非 OK 响应：尝试解析 JSON 错误体，兜底提示“请求失败”
  - 正常响应：按泛型 T 解析 JSON 并返回
- 类型安全
  - 通过泛型约束返回值类型，确保调用方获得强类型结果

```mermaid
flowchart TD
Start(["函数入口"]) --> Fetch["fetch(路径, 配置)"]
Fetch --> Ok{"响应是否 OK?"}
Ok --> |否| ParseErr["尝试解析 JSON 错误体"]
ParseErr --> Throw["抛出错误"]
Ok --> |是| ParseJSON["response.json()"]
ParseJSON --> Return["返回强类型结果"]
Throw --> End(["结束"])
Return --> End
```

**图表来源**
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

**章节来源**
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

### 认证模块
- 登录 /api/auth/login：POST，用户名密码，成功后写入会话
- 登出 /api/auth/logout：POST，销毁会话并清理 Cookie
- 当前用户 /api/auth/me：GET，返回当前用户信息

前端使用示例要点：
- 登录：调用 apiRequest('/api/auth/login', { method: 'POST', body })
- 获取当前用户：apiRequest<{ user: User }>('/api/auth/me')
- 登出：apiRequest('/api/auth/logout', { method: 'POST' })

```mermaid
sequenceDiagram
participant UI as "登录界面<br/>apps/web/src/App.tsx"
participant API as "apiRequest"
participant S as "后端 /api/auth/login"
UI->>API : POST /api/auth/login
API->>S : 发送用户名/密码
S-->>API : { user } 或错误
API-->>UI : 返回用户或抛错
```

**图表来源**
- [apps/web/src/App.tsx:97-115](file://apps/web/src/App.tsx#L97-L115)
- [apps/server/src/app.ts:149-174](file://apps/server/src/app.ts#L149-L174)

**章节来源**
- [apps/web/src/App.tsx:97-115](file://apps/web/src/App.tsx#L97-L115)
- [apps/server/src/app.ts:149-174](file://apps/server/src/app.ts#L149-L174)

### 练习模块
- 创建练习会话 /api/practice/sessions：POST，支持多种模式（顺序、随机、按章节/知识点、错题、收藏、未做、高频、到期复习、重复）
- 获取练习题目 /api/practice/sessions/:id/questions：GET
- 提交答案并评分 /api/practice/sessions/:id/answers：POST，返回判卷结果、题目与状态
- 更新题目状态 /api/questions/:id/state：PATCH，支持收藏、重点、掌握程度、复习等级、下次复习时间等

前端使用示例要点：
- 创建会话：apiRequest('/api/practice/sessions', { method: 'POST', body })
- 获取题目：apiRequest(`/api/practice/sessions/${id}/questions`)
- 提交答案：apiRequest(`/api/practice/sessions/${id}/answers`, { method: 'POST', body })
- 更新状态：apiRequest(`/api/questions/${id}/state`, { method: 'PATCH', body })

```mermaid
sequenceDiagram
participant UI as "练习面板<br/>apps/web/src/App.tsx"
participant API as "apiRequest"
participant S as "后端 /api/practice/sessions"
UI->>API : POST /api/practice/sessions
API->>S : 创建会话
S-->>API : { session }
UI->>API : GET /api/practice/sessions/{id}/questions
API->>S : 获取题目
S-->>API : { questions }
UI->>API : POST /api/practice/sessions/{id}/answers
API->>S : 提交答案
S-->>API : { result, question, state }
API-->>UI : 更新界面
```

**图表来源**
- [apps/web/src/App.tsx:117-126](file://apps/web/src/App.tsx#L117-L126)
- [apps/web/src/App.tsx:394-415](file://apps/web/src/App.tsx#L394-L415)
- [apps/web/src/App.tsx:417-427](file://apps/web/src/App.tsx#L417-L427)
- [apps/server/src/app.ts:223-274](file://apps/server/src/app.ts#L223-L274)

**章节来源**
- [apps/web/src/App.tsx:117-126](file://apps/web/src/App.tsx#L117-L126)
- [apps/web/src/App.tsx:394-415](file://apps/web/src/App.tsx#L394-L415)
- [apps/web/src/App.tsx:417-427](file://apps/web/src/App.tsx#L417-L427)
- [apps/server/src/app.ts:223-274](file://apps/server/src/app.ts#L223-L274)

### 考试模块
- 创建模拟考试 /api/exams：POST，指定题目数量与时长
- 获取考试题目 /api/exams/:id/questions：GET
- 提交试卷并评分 /api/exams/:id/submit：POST，返回考试报告

前端使用示例要点：
- 创建考试：apiRequest('/api/exams', { method: 'POST', body })
- 获取题目：apiRequest(`/api/exams/${id}/questions`)
- 交卷：apiRequest(`/api/exams/${id}/submit`, { method: 'POST', body })

```mermaid
sequenceDiagram
participant UI as "考试面板<br/>apps/web/src/App.tsx"
participant API as "apiRequest"
participant S as "后端 /api/exams"
UI->>API : POST /api/exams
API->>S : 创建考试
S-->>API : { exam, questions }
UI->>API : GET /api/exams/{id}/questions
API->>S : 获取题目
S-->>API : { questions }
UI->>API : POST /api/exams/{id}/submit
API->>S : 提交答案
S-->>API : { report }
API-->>UI : 展示报告
```

**图表来源**
- [apps/web/src/App.tsx:128-139](file://apps/web/src/App.tsx#L128-L139)
- [apps/web/src/App.tsx:593-610](file://apps/web/src/App.tsx#L593-L610)
- [apps/server/src/app.ts:294-333](file://apps/server/src/app.ts#L294-L333)

**章节来源**
- [apps/web/src/App.tsx:128-139](file://apps/web/src/App.tsx#L128-L139)
- [apps/web/src/App.tsx:593-610](file://apps/web/src/App.tsx#L593-L610)
- [apps/server/src/app.ts:294-333](file://apps/server/src/app.ts#L294-L333)

### 统计与分类
- 统计概览 /api/stats/overview：GET，返回累计答题、正确率、错题数、收藏数、今日答题、平均耗时、章节准确率、薄弱知识点、考试趋势、连续学习天数、进度百分比
- 分类信息 /api/banks/:bankId/categories：GET，返回章节、题型、难度分布

前端使用示例要点：
- 获取统计：apiRequest<StatsOverview>('/api/stats/overview')
- 获取分类：apiRequest<CategoryResponse>('/api/banks/1/categories')

```mermaid
sequenceDiagram
participant UI as "仪表盘<br/>apps/web/src/App.tsx"
participant API as "apiRequest"
participant S as "后端 /api/stats/overview"
UI->>API : GET /api/stats/overview
API->>S : 获取统计
S-->>API : { stats }
API-->>UI : 渲染指标
```

**图表来源**
- [apps/web/src/App.tsx:88-95](file://apps/web/src/App.tsx#L88-L95)
- [apps/server/src/app.ts:335-341](file://apps/server/src/app.ts#L335-L341)

**章节来源**
- [apps/web/src/App.tsx:88-95](file://apps/web/src/App.tsx#L88-L95)
- [apps/server/src/app.ts:335-341](file://apps/server/src/app.ts#L335-L341)

### 问题与互动
- 获取题目详情 /api/questions/:id：GET
- 更新题目元数据 /api/questions/:id：PATCH
- 添加互动：/api/questions/:id/notes、/api/questions/:id/feedback、/api/questions/:id/comments
- 获取互动 /api/questions/:id/interactions：GET

前端使用示例要点：
- 获取互动：apiRequest<QuestionInteractions>(`/api/questions/${id}/interactions`)
- 添加笔记/反馈/评论：apiRequest(`/api/questions/${id}/notes|feedback|comments`, { method: 'POST', body })
- 获取 AI 助手内容：/api/ai/explain、/api/ai/similar、/api/ai/summary

**章节来源**
- [apps/web/src/App.tsx:389-392](file://apps/web/src/App.tsx#L389-L392)
- [apps/web/src/App.tsx:429-444](file://apps/web/src/App.tsx#L429-L444)
- [apps/web/src/App.tsx:446-464](file://apps/web/src/App.tsx#L446-L464)
- [apps/server/src/app.ts:197-221](file://apps/server/src/app.ts#L197-L221)
- [apps/server/src/app.ts:371-422](file://apps/server/src/app.ts#L371-L422)
- [apps/server/src/app.ts:424-464](file://apps/server/src/app.ts#L424-L464)

### 数据模型详解
- StudyQuestion：包含题干、选项、参考答案、解析、标签、难度、章节、知识点、状态等字段
- PracticeSession：练习会话标识、模式、题目 ID 列表、创建时间
- ExamSession：考试会话标识、题目 ID 列表、时长、开始/提交时间
- ExamReport：考试报告标识、总题数、正确数、得分、耗时、错题列表
- StatsOverview：统计概览指标集合
- StudyPlan：学习计划（考试日期、每日目标、提醒时间、更新时间）
- TodayStudyTask：今日学习任务（目标、剩余天数、待完成数、未尝试数、阶段、摘要）

```mermaid
classDiagram
class StudyQuestion {
+number id
+number questionNumber
+string type
+string question
+string questionHtml
+QuestionOption[] options
+string answerConstraint
+QuestionImage[] images
+string chapter
+string knowledgePoint
+string difficulty
+string source
+string[] tags
+QuestionState state
+string referenceAnswer
+string answerText
+string answerHtml
+string explanation
+string explanationHtml
}
class QuestionOption {
+string key
+string text
+string html
+boolean isReference
+QuestionImage[] images
}
class QuestionImage {
+string field
+string url
+string relativePath
+string localPath
+string publicPath
}
class QuestionState {
+number questionId
+boolean isFavorite
+boolean isImportant
+MasteryState mastery
+number reviewLevel
+string nextReviewAt
+number wrongCount
+number correctCount
+number answeredCount
+string lastAnsweredAt
}
class PracticeSession {
+number id
+PracticeMode mode
+number[] questionIds
+string createdAt
}
class ExamSession {
+number id
+number[] questionIds
+number durationMinutes
+string startedAt
+string submittedAt
}
class ExamReport {
+number examId
+number totalQuestions
+number correctCount
+number score
+number elapsedSeconds
+number[] wrongQuestionIds
}
class StatsOverview {
+number totalAnswered
+number correctRate
+number wrongCount
+number favoriteCount
+number todayAnswered
+number averageElapsedSeconds
+ChapterAccuracy[] chapterAccuracy
+WeakKnowledgePoints[] weakKnowledgePoints
+ExamTrend[] examTrend
+number streakDays
+number progressPercent
}
class StudyPlan {
+string examDate
+number dailyGoal
+string reminderTime
+string updatedAt
}
class TodayStudyTask {
+number dailyQuestionGoal
+number remainingDays
+number todayDueCount
+number unattemptedCount
+string[] phases
+string summary
}
StudyQuestion --> QuestionOption : "包含"
StudyQuestion --> QuestionImage : "包含"
StudyQuestion --> QuestionState : "包含"
```

**图表来源**
- [apps/web/src/api/client.ts:35-129](file://apps/web/src/api/client.ts#L35-L129)

**章节来源**
- [apps/web/src/api/client.ts:35-129](file://apps/web/src/api/client.ts#L35-L129)

## 依赖关系分析
- 前端依赖
  - React、React DOM、Vite、Lucide React
  - 通过 apiRequest 统一访问后端
- 后端依赖
  - Express、express-session、CORS、Zod（参数校验）、MySQL 仓储实现
  - 通过 Repository 接口抽象数据访问

```mermaid
graph LR
WEB_PKG["apps/web/package.json"] --> REACT["react"]
WEB_PKG --> RDOM["react-dom"]
WEB_PKG --> VITE["vite"]
WEB_PKG --> LUCIDE["lucide-react"]
SERVER_IDX["apps/server/src/index.ts"] --> APP["apps/server/src/app.ts"]
SERVER_APP["apps/server/src/app.ts"] --> REPO["apps/server/src/db/repository.ts"]
SERVER_APP --> CFG["apps/server/src/config.ts"]
SERVER_APP --> SESS["apps/server/src/session.d.ts"]
```

**图表来源**
- [apps/web/package.json:1-24](file://apps/web/package.json#L1-L24)
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/app.ts:122-469](file://apps/server/src/app.ts#L122-L469)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/config.ts:1-63](file://apps/server/src/config.ts#L1-L63)
- [apps/server/src/session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)

**章节来源**
- [apps/web/package.json:1-24](file://apps/web/package.json#L1-L24)
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/app.ts:122-469](file://apps/server/src/app.ts#L122-L469)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/config.ts:1-63](file://apps/server/src/config.ts#L1-L63)
- [apps/server/src/session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)

## 性能考量
- 并发请求
  - 使用 Promise.all 并行拉取多个端点（如统计与分类），减少首屏等待
  - 示例：仪表盘同时获取统计与分类
- 缓存策略
  - 针对静态资源（如题图）可利用浏览器缓存与 CDN；后端已配置静态资源缓存头
  - 建议在前端对不频繁变化的数据进行内存缓存（如分类、章节列表）
- 重试机制
  - 对网络波动导致的临时失败，可在调用层增加指数退避重试
  - 对 401 未授权错误，统一跳转登录页
- 请求优化
  - 合理设置 limit 参数，避免一次性拉取过多数据
  - 使用分页或分批加载大列表

**章节来源**
- [apps/web/src/App.tsx:88-95](file://apps/web/src/App.tsx#L88-L95)
- [apps/server/src/app.ts:141-147](file://apps/server/src/app.ts#L141-L147)

## 故障排查指南
- 常见错误类型
  - 参数不合法：Zod 校验失败，返回 400 与具体问题
  - 冲突错误：特定业务冲突返回 409
  - 未登录/会话失效：返回 401
  - 服务器内部错误：返回 500
- 前端处理建议
  - 在调用 apiRequest 前统一捕获错误并展示友好提示
  - 对 401 统一跳转登录页
  - 对 400/409 展示后端返回的具体消息
- 测试验证
  - 单元测试覆盖了登录、练习、考试、统计、题库编辑、AI 辅助等关键流程，可作为行为参考

**章节来源**
- [apps/server/src/app.ts:548-565](file://apps/server/src/app.ts#L548-L565)
- [apps/server/test/api.test.ts:1-299](file://apps/server/test/api.test.ts#L1-L299)

## 结论
本文档从设计原理、端点调用、数据模型到最佳实践，全面梳理了 XiaoQiqiao 学习平台的 API 客户端与后端接口。apiRequest 作为统一入口，提供了简洁一致的调用体验；后端以明确的 REST 规范与严格的参数校验保障了稳定性。建议在实际开发中遵循本文提供的并发、缓存与重试策略，持续提升用户体验与系统可靠性。

## 附录
- 后端启动与配置
  - 通过 apps/server/src/index.ts 启动服务，读取环境变量配置
  - 会话密钥、数据库连接、题图目录等通过配置文件加载

**章节来源**
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/config.ts:23-41](file://apps/server/src/config.ts#L23-L41)