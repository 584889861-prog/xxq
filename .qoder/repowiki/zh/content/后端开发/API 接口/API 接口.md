# API 接口

<cite>
**本文引用的文件**
- [apps/server/src/app.ts](file://apps/server/src/app.ts)
- [apps/server/src/index.ts](file://apps/server/src/index.ts)
- [apps/server/src/config.ts](file://apps/server/src/config.ts)
- [apps/server/src/session.d.ts](file://apps/server/src/session.d.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/db/mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [apps/server/src/db/memory-repository.ts](file://apps/server/src/db/memory-repository.ts)
- [apps/server/src/db/schema.sql](file://apps/server/src/db/schema.sql)
- [apps/server/src/core/types.ts](file://apps/server/src/core/types.ts)
- [apps/server/src/constants.ts](file://apps/server/src/constants.ts)
- [packages/shared/src/index.ts](file://packages/shared/src/index.ts)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/server/test/api.test.ts](file://apps/server/test/api.test.ts)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细接口说明](#详细接口说明)
6. [依赖关系分析](#依赖关系分析)
7. [性能与扩展性](#性能与扩展性)
8. [故障排查与错误处理](#故障排查与错误处理)
9. [版本管理与兼容性](#版本管理与兼容性)
10. [前端集成指南](#前端集成指南)
11. [结论](#结论)

## 简介
本文件为 XiaoQiqiao 学习平台的后端 API 接口完整文档，覆盖认证、题库、练习、考试、统计、AI 辅助等模块。文档从接口规范、请求/响应模型、数据校验（Zod Schema）、错误处理、状态码到前端集成示例进行系统化说明，并给出架构图与流程图帮助理解。

## 项目结构
后端采用 Express 应用，通过 Zod 进行请求参数校验，使用 MySQL 或内存存储实现 StudyRepository 接口，提供 RESTful API；前端通过统一的 apiRequest 封装进行调用。

```mermaid
graph TB
subgraph "服务端"
A["Express 应用<br/>apps/server/src/app.ts"]
B["配置加载<br/>apps/server/src/config.ts"]
C["入口启动<br/>apps/server/src/index.ts"]
D["会话类型声明<br/>apps/server/src/session.d.ts"]
E["仓库接口<br/>apps/server/src/db/repository.ts"]
F["MySQL 实现<br/>apps/server/src/db/mysql-repository.ts"]
G["内存实现(测试)<br/>apps/server/src/db/memory-repository.ts"]
H["数据库模式<br/>apps/server/src/db/schema.sql"]
I["核心类型<br/>apps/server/src/core/types.ts"]
J["常量定义<br/>apps/server/src/constants.ts"]
K["共享类型定义<br/>packages/shared/src/index.ts"]
end
subgraph "客户端"
L["前端 API 客户端<br/>apps/web/src/api/client.ts"]
end
L --> A
A --> E
E --> F
E --> G
F --> H
C --> A
B --> C
D --> A
J --> A
K --> A
```

**图表来源**
- [apps/server/src/app.ts:122-469](file://apps/server/src/app.ts#L122-L469)
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/config.ts:23-41](file://apps/server/src/config.ts#L23-L41)
- [apps/server/src/session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/db/schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)
- [apps/server/src/core/types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [apps/server/src/constants.ts:1-59](file://apps/server/src/constants.ts#L1-L59)
- [packages/shared/src/index.ts:1-32](file://packages/shared/src/index.ts#L1-L32)
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)

**章节来源**
- [apps/server/src/app.ts:122-469](file://apps/server/src/app.ts#L122-L469)
- [apps/server/src/index.ts:1-16](file://apps/server/src/index.ts#L1-L16)
- [apps/server/src/config.ts:23-41](file://apps/server/src/config.ts#L23-L41)
- [apps/server/src/session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/db/schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)
- [apps/server/src/core/types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [apps/server/src/constants.ts:1-59](file://apps/server/src/constants.ts#L1-L59)
- [packages/shared/src/index.ts:1-32](file://packages/shared/src/index.ts#L1-L32)
- [apps/web/src/api/client.ts:1-148](file://apps/web/src/api/client.ts#L1-L148)

## 核心组件
- Express 应用与路由：集中于 createApp，内置 CORS、JSON 解析、Session、静态资源（题图）与全局错误处理。
- 认证中间件：requireAuth 校验会话与用户有效性。
- 数据校验：大量使用 Zod Schema 对请求体/查询参数进行强约束。
- 仓储层：StudyRepository 抽象，MySQL 与内存两种实现，支持练习、考试、统计、交互等业务。
- 配置系统：提供公共应用配置（/api/config），包含练习、考试、学习计划和 AI 功能的限制参数。
- 前端客户端：统一 fetch 封装，自动携带 Cookie，错误抛出标准化消息。

**章节来源**
- [apps/server/src/app.ts:122-469](file://apps/server/src/app.ts#L122-L469)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/constants.ts:1-59](file://apps/server/src/constants.ts#L1-L59)
- [packages/shared/src/index.ts:1-32](file://packages/shared/src/index.ts#L1-L32)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

## 架构总览
下图展示从浏览器到后端 API、仓储层与数据库的整体交互。

```mermaid
sequenceDiagram
participant FE as "前端应用"
participant APP as "Express 应用"
participant AUTH as "requireAuth 中间件"
participant REPO as "StudyRepository"
participant DB as "数据库"
FE->>APP : 发起受保护 API 请求
APP->>AUTH : 校验会话与用户
AUTH-->>APP : 用户有效或返回 401
APP->>REPO : 调用业务方法
REPO->>DB : 执行 SQL/内存操作
DB-->>REPO : 返回结果
REPO-->>APP : 返回领域对象
APP-->>FE : JSON 响应
```

**图表来源**
- [apps/server/src/app.ts:471-492](file://apps/server/src/app.ts#L471-L492)
- [apps/server/src/db/mysql-repository.ts:56-88](file://apps/server/src/db/mysql-repository.ts#L56-L88)
- [apps/server/src/db/memory-repository.ts:64-111](file://apps/server/src/db/memory-repository.ts#L64-L111)

## 详细接口说明

### 应用配置接口
- 获取应用配置
  - 方法与路径：GET /api/config
  - 请求参数：无
  - 成功响应：PublicAppConfig 对象，包含练习、考试、学习计划和 AI 功能的限制参数
  - 安全性：仅返回公共配置，不包含任何敏感信息

应用配置响应示例：
```json
{
  "practice": {
    "defaultBatchSize": 20,
    "wrongFavoriteMax": 200,
    "cramPackMax": 100,
    "maxBatchSize": 910
  },
  "exam": {
    "defaultQuestionCount": 60,
    "minQuestionCount": 10,
    "maxQuestionCount": 910,
    "defaultDurationMinutes": 90,
    "maxDurationMinutes": 600
  },
  "studyPlan": {
    "defaultDailyGoal": 60,
    "maxDailyGoal": 500,
    "defaultTargetScore": 85,
    "maxTargetScore": 100,
    "defaultReminderTime": "20:30"
  },
  "ai": {
    "memoryAidKinds": ["mnemonic", "analogy", "speed", "knowledgeSummary", "cheatSheet"]
  }
}
```

**更新** 新增 /api/config 端点，用于向客户端提供应用配置数据

**章节来源**
- [apps/server/src/app.ts:230-232](file://apps/server/src/app.ts#L230-L232)
- [apps/server/src/app.ts:123-147](file://apps/server/src/app.ts#L123-L147)
- [apps/server/test/api.test.ts:68-79](file://apps/server/test/api.test.ts#L68-L79)
- [apps/server/src/constants.ts:26-53](file://apps/server/src/constants.ts#L26-L53)
- [packages/shared/src/index.ts:7-31](file://packages/shared/src/index.ts#L7-L31)

### 认证接口
- 登录
  - 方法与路径：POST /api/auth/login
  - 请求体参数（Zod 校验）：username(string, 1..80)、password(string, 1..200)
  - 成功响应：{ user: AppUser }
  - 失败响应：401 {"message":"用户名或密码错误"}
- 登出
  - 方法与路径：POST /api/auth/logout
  - 成功响应：{"ok": true}
- 当前用户
  - 方法与路径：GET /api/auth/me
  - 成功响应：{ user: AppUser }

请求/响应示例（来自测试）
- 登录成功后访问 /api/auth/me 返回用户信息
- 测试断言：响应体包含 user.username

**章节来源**
- [apps/server/src/app.ts:234-259](file://apps/server/src/app.ts#L234-L259)
- [apps/server/test/api.test.ts:56-66](file://apps/server/test/api.test.ts#L56-L66)

### 题库接口
- 获取分类概览
  - 方法与路径：GET /api/banks/:bankId/categories
  - 响应：章节、题型、难度分布
- 搜索题目
  - 方法与路径：GET /api/questions
  - 查询参数（Zod 校验）：keyword、chapter、knowledgePoint、type、difficulty、source、tag、scope、limit
  - 成功响应：{ questions: StudyQuestion[] }（不含参考答案）
- 获取单题详情
  - 方法与路径：GET /api/questions/:id
  - 成功响应：{ question: StudyQuestion }（含参考答案与解析）
  - 失败响应：404 {"message":"题目不存在"}
- 更新题目
  - 方法与路径：PATCH /api/questions/:id
  - 请求体（Zod 校验）：question、questionHtml、options、images、referenceAnswer、answerText、answerHtml、explanation、explanationHtml、answerConstraint、chapter、knowledgePoint、difficulty、source、tags
  - 成功响应：{ question: StudyQuestion }

请求/响应示例（来自测试）
- PATCH /api/questions/1 更新章节、知识点、难度、来源、标签等字段
- GET /api/questions 返回包含 images 的字段，且 images 中 publicPath 由服务端生成

**章节来源**
- [apps/server/src/app.ts:261-306](file://apps/server/src/app.ts#L261-L306)
- [apps/server/test/api.test.ts:144-171](file://apps/server/test/api.test.ts#L144-L171)
- [apps/server/test/api.test.ts:173-210](file://apps/server/test/api.test.ts#L173-L210)

### 练习接口
- 创建练习会话
  - 方法与路径：POST /api/practice/sessions
  - 请求体（Zod 校验）：mode(enum)、limit(int, 1..910, optional)、chapter、knowledgePoint、type、difficulty、tag、keyword、skipMastered(bool, optional)
  - 成功响应：{ session: PracticeSession }
- 获取练习题目
  - 方法与路径：GET /api/practice/sessions/:id/questions
  - 成功响应：{ questions: StudyQuestion[] }
- 提交答案并记录
  - 方法与路径：POST /api/practice/sessions/:id/answers
  - 请求体（Zod 校验）：questionId(int, >0)、answers(array of string)、elapsedSeconds(int, 0..86400)
  - 成功响应：{ result, question, state }

请求/响应示例（来自测试）
- POST /api/practice/sessions 创建顺序练习，随后 GET 获取题目并提交答案，断言错误题会被纳入"错题"练习会话

**章节来源**
- [apps/server/src/app.ts:308-359](file://apps/server/src/app.ts#L308-L359)
- [apps/server/test/api.test.ts:68-90](file://apps/server/test/api.test.ts#L68-L90)

### 考试接口
- 创建考试
  - 方法与路径：POST /api/exams
  - 请求体（Zod 校验）：questionCount(int, 1..910, default 60)、durationMinutes(int, 1..600, default 90)
  - 成功响应：{ exam, questions }
- 获取考试题目
  - 方法与路径：GET /api/exams/:id/questions
  - 成功响应：{ questions }
- 提交考试
  - 方法与路径：POST /api/exams/:id/submit
  - 请求体（Zod 校验）：answers(array of {questionId,int>0, answers,array, elapsedSeconds,int})
  - 成功响应：{ report: ExamReport }
  - 失败响应：409 {"message":"Exam already submitted"}

请求/响应示例（来自测试）
- POST /api/exams 创建考试后，提交答案，断言重复提交返回 409

**章节来源**
- [apps/server/src/app.ts:379-418](file://apps/server/src/app.ts#L379-L418)
- [apps/server/test/api.test.ts:104-124](file://apps/server/test/api.test.ts#L104-L124)

### 统计与计划接口
- 总览统计
  - 方法与路径：GET /api/stats/overview
  - 成功响应：StatsOverview
- 制定学习计划
  - 方法与路径：PUT /api/study-plan
  - 请求体（Zod 校验）：examDate(YYYY-MM-DD)、dailyGoal(1..500)、reminderTime(HH:MM 或 null)
  - 成功响应：{ plan: StudyPlan }
- 查询学习计划
  - 方法与路径：GET /api/study-plan
  - 成功响应：{ plan: StudyPlan | null }
- 今日学习任务
  - 方法与路径：GET /api/study-plan/today
  - 成功响应：{ task: TodayStudyTask }

请求/响应示例（来自测试）
- PUT /api/study-plan 设置考试日期、每日目标与提醒时间
- GET /api/study-plan/today 返回阶段与摘要

**章节来源**
- [apps/server/src/app.ts:420-454](file://apps/server/src/app.ts#L420-L454)
- [apps/server/test/api.test.ts:254-268](file://apps/server/test/api.test.ts#L254-L268)

### 互动与笔记接口
- 添加笔记
  - 方法与路径：POST /api/questions/:id/notes
  - 请求体（Zod 校验）：content(string, 1..2000)
  - 成功响应：{ note: QuestionInteraction }
- 添加反馈
  - 方法与路径：POST /api/questions/:id/feedback
  - 请求体（Zod 校验）：content
  - 成功响应：{ feedback: QuestionInteraction }
- 添加评论
  - 方法与路径：POST /api/questions/:id/comments
  - 请求体（Zod 校验）：content
  - 成功响应：{ comment: QuestionInteraction }
- 获取互动
  - 方法与路径：GET /api/questions/:id/interactions
  - 成功响应：{ notes, feedback, comments }

请求/响应示例（来自测试）
- 在同一题目上分别添加笔记、反馈、评论，并一次性获取全部互动

**章节来源**
- [apps/server/src/app.ts:456-507](file://apps/server/src/app.ts#L456-L507)
- [apps/server/test/api.test.ts:270-283](file://apps/server/test/api.test.ts#L270-L283)

### AI 接口
- 本地解析
  - 方法与路径：POST /api/ai/explain
  - 请求体（Zod 校验）：questionId
  - 成功响应：{ content: string }
- 相似题目
  - 方法与路径：POST /api/ai/similar
  - 请求体（Zod 校验）：questionId
  - 成功响应：{ question: StudyQuestion（简化版） }
- 章节总结
  - 方法与路径：POST /api/ai/summary
  - 请求体（Zod 校验）：chapter
  - 成功响应：{ content: string }
- 记忆辅助
  - 方法与路径：POST /api/ai/memory
  - 请求体（Zod 校验）：questionId、kind
  - 成功响应：{ content: string }
- 错题分析
  - 方法与路径：POST /api/ai/mistakes
  - 请求体：无
  - 成功响应：{ content: string }
- 学习计划生成
  - 方法与路径：POST /api/ai/study-plan
  - 请求体（Zod 校验）：remainingDays、dailyHours、totalQuestions、targetScore
  - 成功响应：{ content: string }

请求/响应示例（来自测试）
- 三个 AI 接口均在登录后可用，返回本地生成内容

**章节来源**
- [apps/server/src/app.ts:509-625](file://apps/server/src/app.ts#L509-L625)
- [apps/server/test/api.test.ts:285-297](file://apps/server/test/api.test.ts#L285-L297)

## 依赖关系分析
- 路由层依赖仓储层接口，不直接依赖具体实现，便于替换为 MySQL 或其他持久化方案。
- Zod Schema 在路由层集中校验，确保输入合法性，减少后续分支判断。
- 错误处理集中在 handleError，区分 Zod 参数错误、冲突错误与其他错误，统一返回标准格式。
- 配置系统独立于业务逻辑，通过常量和共享类型定义提供统一的应用配置。

```mermaid
classDiagram
class StudyRepository {
+verifyLogin(username, password)
+getUserById(userId)
+getCategories(userId)
+searchQuestions(input)
+getQuestion(userId, questionId)
+updateQuestion(input)
+createPracticeSession(input)
+getPracticeSession(userId, sessionId)
+getPracticeQuestions(userId, sessionId)
+recordPracticeAnswer(input)
+updateQuestionState(input)
+createExam(input)
+getExamQuestions(userId, examId)
+submitExam(input)
+getStats(userId)
+upsertStudyPlan(userId, input)
+getStudyPlan(userId)
+getTodayStudyTask(userId)
+addQuestionNote(input)
+addQuestionFeedback(input)
+addQuestionComment(input)
+getQuestionInteractions(userId, questionId)
}
class MySqlRepository
class MemoryRepository
class PublicAppConfig {
+practice : PracticeConfig
+exam : ExamConfig
+studyPlan : StudyPlanConfig
+ai : AiConfig
}
StudyRepository <|.. MySqlRepository
StudyRepository <|.. MemoryRepository
```

**图表来源**
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:56-560](file://apps/server/src/db/mysql-repository.ts#L56-L560)
- [apps/server/src/db/memory-repository.ts:64-659](file://apps/server/src/db/memory-repository.ts#L64-L659)
- [apps/server/src/app.ts:123-147](file://apps/server/src/app.ts#L123-L147)

**章节来源**
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:56-560](file://apps/server/src/db/mysql-repository.ts#L56-L560)
- [apps/server/src/db/memory-repository.ts:64-659](file://apps/server/src/db/memory-repository.ts#L64-L659)
- [apps/server/src/app.ts:123-147](file://apps/server/src/app.ts#L123-L147)

## 性能与扩展性
- 会话与静态资源：启用 express-session 并设置 Cookie 属性；题图静态托管开启缓存头，降低带宽与延迟。
- 查询限制：搜索与练习默认上限控制在合理范围，避免大结果集。
- 数据库索引：schema 已针对常用查询列建立索引，如问题类型、章节、知识点、难度等。
- 扩展建议：分页、异步批处理、缓存热点数据（如分类统计）、连接池参数调优。
- 配置缓存：应用配置接口无需认证，可被浏览器缓存以减少请求次数。

**章节来源**
- [apps/server/src/app.ts:128-147](file://apps/server/src/app.ts#L128-L147)
- [apps/server/src/db/schema.sql:48-54](file://apps/server/src/db/schema.sql#L48-L54)
- [apps/server/src/db/schema.sql:118-123](file://apps/server/src/db/schema.sql#L118-L123)
- [apps/server/src/db/schema.sql:135-140](file://apps/server/src/db/schema.sql#L135-L140)

## 故障排查与错误处理
- 参数校验错误（400）：当请求体/查询参数不符合 Zod 规则时，返回包含 issues 的 JSON。
- 冲突错误（409）：如重复提交考试。
- 未认证（401）：会话缺失或用户无效。
- 未找到（404）：题目不存在等。
- 其他错误（500）：服务器内部错误。

```mermaid
flowchart TD
Start(["进入路由"]) --> Parse["Zod 校验请求体/查询"]
Parse --> Valid{"校验通过?"}
Valid --> |否| Resp400["返回 400 + issues"]
Valid --> |是| Auth["requireAuth 校验会话"]
Auth --> AuthOK{"通过?"}
AuthOK --> |否| Resp401["返回 401"]
AuthOK --> |是| Repo["调用仓储方法"]
Repo --> Err{"异常?"}
Err --> |Zod| Resp400
Err --> |"ConflictError"| Resp409["返回 409"]
Err --> |其他| Resp500["返回 500"]
Err --> |无| Resp200["返回 JSON"]
```

**图表来源**
- [apps/server/src/app.ts:549-566](file://apps/server/src/app.ts#L549-L566)
- [apps/server/src/app.ts:471-492](file://apps/server/src/app.ts#L471-L492)

**章节来源**
- [apps/server/src/app.ts:549-566](file://apps/server/src/app.ts#L549-L566)
- [apps/server/src/app.ts:471-492](file://apps/server/src/app.ts#L471-L492)

## 版本管理与兼容性
- 包版本：后端包版本为 0.1.0，遵循语义化版本的主版本号 0 表示不稳定，建议在 v1.0.0 之前谨慎变更。
- 向后兼容：当前路由以 /api 前缀提供，建议未来引入 /api/v1 前缀并在升级时保留旧接口一段时间。
- 数据库迁移：提供建库与升级脚本，建议在生产环境执行前核对字段与索引一致性。
- 配置兼容性：应用配置接口返回的数据结构保持稳定，便于前端缓存和使用。

**章节来源**
- [apps/server/package.json:4-4](file://apps/server/package.json#L4-L4)
- [apps/server/src/db/schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)
- [apps/server/deploy/create-database.sql](file://apps/server/deploy/create-database.sql)
- [apps/server/deploy/upgrade-20260609-feature-pack.sql](file://apps/server/deploy/upgrade-20260609-feature-pack.sql)

## 前端集成指南
- 统一请求封装：apiRequest 自动携带 Cookie、设置 Content-Type、非 2xx 抛出错误。
- 类型模型：前端 client.ts 提供 Question、PracticeSession、ExamReport、StudyPlan、StatsOverview 等完整 TypeScript 接口，便于 IDE 提示与编译期检查。
- 应用配置使用：首次加载页面时调用 GET /api/config 获取配置，缓存到内存中用于 UI 控制和表单限制。
- 使用步骤
  - 登录后保持会话，后续请求自动附带 Cookie。
  - 首次访问时调用 GET /api/config 获取应用配置，设置练习、考试、学习计划的默认值和最大限制。
  - 调用 GET /api/questions 查询题目列表，再按需调用 GET /api/questions/:id 获取详情。
  - 创建练习会话并轮询题目，提交答案后更新本地状态。
  - 考试流程：POST /api/exams -> GET /api/exams/:id/questions -> POST /api/exams/:id/submit。
  - 学习计划：PUT /api/study-plan 设置目标，GET /api/study-plan/today 获取今日任务。

请求/响应示例（来自测试）
- 登录后访问 /api/auth/me 获取用户信息
- GET /api/config 返回完整的应用配置，包含练习、考试、学习计划和 AI 功能的限制参数
- 创建练习会话并提交答案，断言统计变化
- 设置学习计划并获取今日任务

**章节来源**
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)
- [apps/server/test/api.test.ts:56-66](file://apps/server/test/api.test.ts#L56-L66)
- [apps/server/test/api.test.ts:68-79](file://apps/server/test/api.test.ts#L68-L79)
- [apps/server/test/api.test.ts:126-142](file://apps/server/test/api.test.ts#L126-L142)
- [apps/server/test/api.test.ts:254-268](file://apps/server/test/api.test.ts#L254-L268)

## 结论
本文档系统梳理了 XiaoQiqiao 学习平台的 RESTful API，明确了各模块接口规范、数据校验策略、错误处理与前端集成方式。新增的 /api/config 端点为前端提供了应用配置数据，有助于实现更好的用户体验和功能限制。建议在生产环境中引入版本前缀、完善鉴权与速率限制、持续演进数据库索引与缓存策略，并在升级时通过迁移脚本保障向后兼容。