# API 接口文档

<cite>
**本文档引用的文件**
- [app.ts](file://apps/server/src/app.ts)
- [index.ts](file://apps/server/src/index.ts)
- [repository.ts](file://apps/server/src/db/repository.ts)
- [mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [config.ts](file://apps/server/src/config.ts)
- [schema.sql](file://apps/server/src/db/schema.sql)
- [types.ts](file://apps/server/src/core/types.ts)
- [client.ts](file://apps/web/src/api/client.ts)
- [api.test.ts](file://apps/server/test/api.test.ts)
- [session.d.ts](file://apps/server/src/session.d.ts)
- [openapi.ts](file://apps/server/src/docs/openapi.ts)
- [docs.ts](file://apps/server/src/routes/docs.ts)
- [ai.ts](file://apps/server/src/routes/ai.ts)
- [ai.schema.ts](file://apps/server/src/schemas/ai.schema.ts)
- [fallbacks.ts](file://apps/server/src/ai/fallbacks.ts)
- [openai-compatible-client.ts](file://apps/server/src/ai/openai-compatible-client.ts)
- [common.schema.ts](file://apps/server/src/schemas/common.schema.ts)
- [auth.ts](file://apps/server/src/middleware/auth.ts)
- [constants.ts](file://apps/server/src/constants.ts)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构概览](#架构概览)
5. [详细接口规范](#详细接口规范)
6. [认证与权限](#认证与权限)
7. [数据模型](#数据模型)
8. [错误处理](#错误处理)
9. [性能考虑](#性能考虑)
10. [故障排除指南](#故障排除指南)
11. [API文档系统](#api文档系统)
12. [AI流式接口](#ai流式接口)
13. [结论](#结论)

## 简介

XiaoQiqiao 学习平台是一个基于 Web 的智能学习管理系统，提供题库管理、练习训练、模拟考试、学习统计等功能。该平台采用前后端分离架构，后端使用 Node.js + Express 构建 RESTful API，前端使用 React 开发用户界面。

平台的核心功能包括：
- 用户认证与会话管理
- 题库搜索与管理
- 多种练习模式（顺序、随机、按章节、按知识点等）
- 模拟考试系统
- 学习进度跟踪与统计
- AI 辅助学习功能（含流式响应）

## 项目结构

```mermaid
graph TB
subgraph "应用层"
WEB[Web 前端<br/>React 应用]
SERVER[Server 后端<br/>Express 应用]
DOCS[API 文档系统<br/>Swagger UI]
AI[AI 服务<br/>OpenAI 兼容]
end
subgraph "服务层"
AUTH[认证服务]
PRACTICE[练习服务]
EXAM[考试服务]
STATS[统计服务]
AI_SERVICE[AI 辅助服务]
DOCS_SERVICE[文档服务]
end
subgraph "数据层"
MYSQL[(MySQL 数据库)]
IMAGES[静态图片资源]
end
WEB --> SERVER
SERVER --> AUTH
SERVER --> PRACTICE
SERVER --> EXAM
SERVER --> STATS
SERVER --> AI_SERVICE
SERVER --> DOCS_SERVICE
AUTH --> MYSQL
PRACTICE --> MYSQL
EXAM --> MYSQL
STATS --> MYSQL
AI_SERVICE --> AI
DOCS_SERVICE --> DOCS
SERVER --> IMAGES
```

**图表来源**
- [app.ts:56-122](file://apps/server/src/app.ts#L56-L122)
- [index.ts:1-16](file://apps/server/src/index.ts#L1-L16)

**章节来源**
- [app.ts:56-122](file://apps/server/src/app.ts#L56-L122)
- [index.ts:1-16](file://apps/server/src/index.ts#L1-L16)

## 核心组件

### 应用入口与配置
- **应用创建**: `createApp()` 函数构建 Express 应用实例
- **配置管理**: 通过环境变量加载数据库连接、会话密钥等配置
- **中间件**: CORS、JSON 解析、会话管理、静态资源服务、安全头设置
- **文档集成**: 自动注册 OpenAPI 文档和 Swagger UI

### 数据访问层
- **Repository 接口**: 定义统一的数据访问抽象
- **MySQL 实现**: 具体的数据库操作实现
- **内存实现**: 测试用的内存存储实现

### 核心业务逻辑
- **认证模块**: 用户登录验证、会话管理
- **练习模块**: 多种练习模式的实现
- **考试模块**: 模拟考试的创建与评分
- **统计模块**: 学习进度与表现统计
- **AI 模块**: 多种 AI 助手功能，支持流式响应

**章节来源**
- [app.ts:56-122](file://apps/server/src/app.ts#L56-L122)
- [repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [mysql-repository.ts:39-53](file://apps/server/src/db/mysql-repository.ts#L39-L53)

## 架构概览

```mermaid
sequenceDiagram
participant Client as 客户端
participant Docs as 文档服务
participant Auth as 认证服务
participant Practice as 练习服务
participant Exam as 考试服务
participant Stats as 统计服务
participant AIService as AI 服务
participant AIClient as AI 客户端
participant DB as MySQL 数据库
Client->>Docs : GET /api-docs
Docs->>DB : 生成 OpenAPI 规范
DB-->>Docs : 返回规范
Docs-->>Client : Swagger UI
Client->>Auth : POST /api/auth/login
Auth->>DB : 验证用户凭据
DB-->>Auth : 用户信息
Auth-->>Client : 登录成功
Client->>AIService : POST /api/ai/explain/stream
AIService->>AIClient : 流式生成讲解
AIClient-->>AIService : 流式响应
AIService-->>Client : SSE 流式数据
Client->>Practice : POST /api/practice/sessions
Practice->>DB : 查询题目
DB-->>Practice : 题目列表
Practice-->>Client : 练习会话
Client->>Stats : GET /api/stats/overview
Stats->>DB : 统计查询
DB-->>Stats : 统计数据
Stats-->>Client : 概览统计
```

**图表来源**
- [app.ts:109-118](file://apps/server/src/app.ts#L109-L118)
- [docs.ts:29-46](file://apps/server/src/routes/docs.ts#L29-L46)
- [ai.ts:41-69](file://apps/server/src/routes/ai.ts#L41-L69)

## 详细接口规范

### 认证接口

#### 用户登录
- **方法**: POST
- **路径**: `/api/auth/login`
- **请求头**: `Content-Type: application/json`
- **请求体**:
  ```json
  {
    "username": "string",
    "password": "string"
  }
  ```
- **响应体**:
  ```json
  {
    "user": {
      "id": number,
      "username": "string"
    }
  }
  ```
- **状态码**:
  - 200: 登录成功
  - 400: 请求参数不合法
  - 401: 用户名或密码错误

#### 用户登出
- **方法**: POST
- **路径**: `/api/auth/logout`
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "ok": true
  }
  ```

#### 获取当前用户信息
- **方法**: GET
- **路径**: `/api/auth/me`
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "user": {
      "id": number,
      "username": "string"
    }
  }
  ```

**章节来源**
- [app.ts:206-240](file://apps/server/src/app.ts#L206-L240)

### 题库管理接口

#### 搜索题目
- **方法**: GET
- **路径**: `/api/questions`
- **查询参数**:
  - `keyword`: 关键词搜索
  - `chapter`: 章节名称
  - `knowledgePoint`: 知识点
  - `type`: 题型
  - `difficulty`: 难度
  - `source`: 来源
  - `tag`: 标签
  - `scope`: 过滤范围 (wrong, favorite, unattempted, highFrequency, reviewDue)
  - `limit`: 结果数量限制
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "questions": [Question]
  }
  ```

#### 获取单个题目
- **方法**: GET
- **路径**: `/api/questions/:id`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "question": Question
  }
  ```

#### 更新题目
- **方法**: PATCH
- **路径**: `/api/questions/:id`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "question": "string",
    "questionHtml": "string",
    "options": [
      {
        "key": "string",
        "text": "string",
        "html": "string",
        "isReference": boolean
      }
    ],
    "images": [
      {
        "field": "string",
        "url": "string",
        "relativePath": "string"
      }
    ],
    "referenceAnswer": "string",
    "answerText": "string",
    "answerHtml": "string",
    "explanation": "string",
    "explanationHtml": "string",
    "answerConstraint": "string",
    "chapter": "string",
    "knowledgePoint": "string",
    "difficulty": "string",
    "source": "string",
    "tags": ["string"]
  }
  ```

#### 获取题目分类
- **方法**: GET
- **路径**: `/api/banks/:bankId/categories`
- **参数**: `bankId` (题库ID)
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "chapters": [
      {
        "name": "string",
        "questionCount": number,
        "answered": number,
        "correctRate": number
      }
    ],
    "questionTypes": [
      {
        "type": "string",
        "questionCount": number
      }
    ],
    "difficulties": [
      {
        "difficulty": "string",
        "questionCount": number
      }
    ]
  }
  ```

**章节来源**
- [app.ts:242-336](file://apps/server/src/app.ts#L242-L336)
- [repository.ts:190-197](file://apps/server/src/db/repository.ts#L190-L197)

### 练习管理接口

#### 创建练习会话
- **方法**: POST
- **路径**: `/api/practice/sessions`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "mode": "sequential|random|chapter|knowledge|wrong|favorite|unattempted|highFrequency|reviewDue|repeat",
    "limit": number,
    "chapter": "string",
    "knowledgePoint": "string",
    "type": "string",
    "difficulty": "string",
    "tag": "string",
    "keyword": "string",
    "skipMastered": boolean
  }
  ```
- **响应体**:
  ```json
  {
    "session": {
      "id": number,
      "mode": "string",
      "questionIds": [number],
      "createdAt": "string"
    }
  }
  ```

#### 获取练习题目
- **方法**: GET
- **路径**: `/api/practice/sessions/:id/questions`
- **参数**: `id` (会话ID)
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "questions": [Question]
  }
  ```

#### 提交练习答案
- **方法**: POST
- **路径**: `/api/practice/sessions/:id/answers`
- **参数**: `id` (会话ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionId": number,
    "answers": ["string"],
    "elapsedSeconds": number
  }
  ```
- **响应体**:
  ```json
  {
    "result": {
      "isCorrect": boolean,
      "submittedValues": ["string"],
      "referenceValues": ["string"]
    },
    "question": Question,
    "state": QuestionState
  }
  ```

#### 更新题目状态
- **方法**: PATCH
- **路径**: `/api/questions/:id/state`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "isFavorite": boolean,
    "isImportant": boolean,
    "mastery": "掌握|模糊|不会|null",
    "reviewLevel": number,
    "nextReviewAt": "string|null"
  }
  ```
- **响应体**:
  ```json
  {
    "state": QuestionState
  }
  ```

**章节来源**
- [app.ts:338-377](file://apps/server/src/app.ts#L338-L377)
- [repository.ts:198-216](file://apps/server/src/db/repository.ts#L198-L216)

### 考试系统接口

#### 创建模拟考试
- **方法**: POST
- **路径**: `/api/exams`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionCount": number,
    "durationMinutes": number
  }
  ```
- **响应体**:
  ```json
  {
    "exam": {
      "id": number,
      "questionIds": [number],
      "durationMinutes": number,
      "startedAt": "string",
      "submittedAt": null
    },
    "questions": [Question]
  }
  ```

#### 获取考试题目
- **方法**: GET
- **路径**: `/api/exams/:id/questions`
- **参数**: `id` (考试ID)
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "questions": [Question]
  }
  ```

#### 提交考试答案
- **方法**: POST
- **路径**: `/api/exams/:id/submit`
- **参数**: `id` (考试ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "answers": [
      {
        "questionId": number,
        "answers": ["string"],
        "elapsedSeconds": number
      }
    ]
  }
  ```
- **响应体**:
  ```json
  {
    "report": {
      "examId": number,
      "totalQuestions": number,
      "correctCount": number,
      "score": number,
      "elapsedSeconds": number,
      "wrongQuestionIds": [number]
    }
  }
  ```

**章节来源**
- [app.ts:379-419](file://apps/server/src/app.ts#L379-L419)
- [repository.ts:217-227](file://apps/server/src/db/repository.ts#L217-L227)

### 统计查询接口

#### 获取学习概览统计
- **方法**: GET
- **路径**: `/api/stats/overview`
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "totalAnswered": number,
    "correctRate": number,
    "wrongCount": number,
    "favoriteCount": number,
    "todayAnswered": number,
    "averageElapsedSeconds": number,
    "chapterAccuracy": [
      {
        "chapter": "string",
        "answered": number,
        "correctRate": number
      }
    ],
    "weakKnowledgePoints": [
      {
        "knowledgePoint": "string",
        "wrongCount": number,
        "answered": number
      }
    ],
    "examTrend": [
      {
        "examId": number,
        "score": number,
        "submittedAt": "string"
      }
    ],
    "streakDays": number,
    "progressPercent": number
  }
  ```

**章节来源**
- [app.ts:421-432](file://apps/server/src/app.ts#L421-L432)
- [repository.ts:228-228](file://apps/server/src/db/repository.ts#L228-L228)

### 学习计划接口

#### 设置学习计划
- **方法**: PUT
- **路径**: `/api/study-plan`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "examDate": "YYYY-MM-DD",
    "dailyGoal": number,
    "reminderTime": "HH:mm|null"
  }
  ```
- **响应体**:
  ```json
  {
    "plan": {
      "examDate": "string",
      "dailyGoal": number,
      "reminderTime": "string|null",
      "updatedAt": "string"
    }
  }
  ```

#### 获取学习计划
- **方法**: GET
- **路径**: `/api/study-plan`
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "plan": {
      "examDate": "string",
      "dailyGoal": number,
      "reminderTime": "string|null",
      "updatedAt": "string"
    }
  }
  ```

#### 获取今日学习任务
- **方法**: GET
- **路径**: `/api/study-plan/today`
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "task": {
      "dailyQuestionGoal": number,
      "remainingDays": number,
      "todayDueCount": number,
      "unattemptedCount": number,
      "phases": ["string"],
      "summary": "string"
    }
  }
  ```

**章节来源**
- [app.ts:434-467](file://apps/server/src/app.ts#L434-L467)
- [repository.ts:229-231](file://apps/server/src/db/repository.ts#L229-L231)

### 题目互动接口

#### 添加题目笔记
- **方法**: POST
- **路径**: `/api/questions/:id/notes`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "content": "string"
  }
  ```

#### 添加题目反馈
- **方法**: POST
- **路径**: `/api/questions/:id/feedback`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "content": "string"
  }
  ```

#### 添加题目评论
- **方法**: POST
- **路径**: `/api/questions/:id/comments`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "content": "string"
  }
  ```

#### 获取题目互动
- **方法**: GET
- **路径**: `/api/questions/:id/interactions`
- **参数**: `id` (题目ID)
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "notes": [QuestionInteraction],
    "feedback": [QuestionInteraction],
    "comments": [QuestionInteraction]
  }
  ```

**章节来源**
- [app.ts:469-507](file://apps/server/src/app.ts#L469-L507)
- [repository.ts:232-235](file://apps/server/src/db/repository.ts#L232-L235)

### AI 辅助接口

#### AI 讲解题目
- **方法**: POST
- **路径**: `/api/ai/explain`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionId": number,
    "prompt": "string|null"
  }
  ```
- **响应体**:
  ```json
  {
    "content": "string"
  }
  ```

#### AI 流式讲解题目
- **方法**: POST
- **路径**: `/api/ai/explain/stream`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionId": number,
    "prompt": "string|null"
  }
  ```
- **响应体**: Server-Sent Events 流式响应
- **事件类型**:
  - `chunk`: 数据块事件，包含 `content` 字段
  - `done`: 完成事件，表示流结束
  - `error`: 错误事件，包含错误消息

#### 生成相似题目
- **方法**: POST
- **路径**: `/api/ai/similar`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionId": number,
    "variantSeed": "string|null"
  }
  ```
- **响应体**:
  ```json
  {
    "question": {
      "question": "string",
      "type": "string",
      "options": [
        {
          "question": "string",
          "type": "string",
          "options": ["string"],
          "referenceAnswer": "string",
          "explanation": "string"
        }
      ]
    }
  }
  ```

#### AI 生成记忆辅助
- **方法**: POST
- **路径**: `/api/ai/memory`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionId": number,
    "kind": "mnemonic|analogy|speed|knowledgeSummary|cheatSheet"
  }
  ```
- **响应体**:
  ```json
  {
    "content": "string"
  }
  ```

#### AI 流式生成记忆辅助
- **方法**: POST
- **路径**: `/api/ai/memory/stream`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "questionId": number,
    "kind": "mnemonic|analogy|speed|knowledgeSummary|cheatSheet"
  }
  ```
- **响应体**: Server-Sent Events 流式响应

#### 章节知识总结
- **方法**: POST
- **路径**: `/api/ai/summary`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "chapter": "string"
  }
  ```
- **响应体**:
  ```json
  {
    "content": "string"
  }
  ```

#### AI 流式章节总结
- **方法**: POST
- **路径**: `/api/ai/summary/stream`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "chapter": "string"
  }
  ```
- **响应体**: Server-Sent Events 流式响应

#### AI 错因分析
- **方法**: POST
- **路径**: `/api/ai/mistakes`
- **认证**: 需要登录
- **响应体**:
  ```json
  {
    "content": "string"
  }
  ```

#### AI 流式错因分析
- **方法**: POST
- **路径**: `/api/ai/mistakes/stream`
- **认证**: 需要登录
- **响应体**: Server-Sent Events 流式响应

#### AI 生成复习计划
- **方法**: POST
- **路径**: `/api/ai/study-plan`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "remainingDays": number,
    "dailyHours": number,
    "totalQuestions": number,
    "targetScore": number
  }
  ```
- **响应体**:
  ```json
  {
    "content": "string"
  }
  ```

#### AI 流式生成复习计划
- **方法**: POST
- **路径**: `/api/ai/study-plan/stream`
- **认证**: 需要登录
- **请求体**:
  ```json
  {
    "remainingDays": number,
    "dailyHours": number,
    "totalQuestions": number,
    "targetScore": number
  }
  ```
- **响应体**: Server-Sent Events 流式响应

**章节来源**
- [app.ts:469-507](file://apps/server/src/app.ts#L469-L507)

## 认证与权限

### 认证机制

平台采用基于会话的认证方式：

1. **登录流程**:
   - 客户端发送用户名和密码到 `/api/auth/login`
   - 服务器验证凭据并创建会话
   - 服务器返回用户信息，设置会话 Cookie

2. **会话管理**:
   - 使用 express-session 管理会话状态
   - 会话数据存储在服务器端
   - Cookie 设置为 HttpOnly，提高安全性

3. **权限控制**:
   - 所有受保护接口都需要有效的会话
   - `requireAuth` 中间件验证用户身份
   - 每个请求都会检查用户是否仍然有效

### 会话配置

```mermaid
flowchart TD
Login[用户登录] --> Verify[验证凭据]
Verify --> Success{验证成功?}
Success --> |是| CreateSession[创建会话]
Success --> |否| Error[返回错误]
CreateSession --> SetCookie[设置 Cookie]
SetCookie --> SuccessResponse[返回用户信息]
SetCookie --> Session[会话存储]
Session --> AuthCheck[每次请求验证]
AuthCheck --> Valid{会话有效?}
Valid --> |是| Access[允许访问]
Valid --> |否| Unauthorized[401 未授权]
```

**图表来源**
- [app.ts:149-174](file://apps/server/src/app.ts#L149-L174)
- [session.d.ts:1-8](file://apps/server/src/session.d.ts#L1-L8)

**章节来源**
- [app.ts:128-139](file://apps/server/src/app.ts#L128-L139)
- [config.ts:23-41](file://apps/server/src/config.ts#L23-L41)

## 数据模型

### 核心数据结构

```mermaid
erDiagram
USERS {
bigint id PK
varchar username UK
varchar password_hash
datetime created_at
}
QUESTIONS {
bigint id PK
bigint bank_id FK
int question_number
varchar type
text question_text
mediumtext question_html
text reference_answer
mediumtext answer_text
mediumtext answer_html
mediumtext explanation
mediumtext explanation_html
varchar answer_constraint
bigint chapter_id FK
bigint knowledge_point_id FK
varchar difficulty
varchar source_type
datetime created_at
}
USER_QUESTION_STATE {
bigint user_id PK,FK
bigint question_id PK,FK
tinyint is_favorite
tinyint is_important
varchar mastery
int review_level
datetime next_review_at
int wrong_count
int correct_count
int answered_count
datetime last_answered_at
}
PRACTICE_SESSIONS {
bigint id PK
bigint user_id FK
varchar mode
longtext question_ids
datetime created_at
}
ANSWER_RECORDS {
bigint id PK
bigint user_id FK
bigint question_id FK
bigint session_id FK
varchar source
longtext submitted_answer
tinyint is_correct
int elapsed_seconds
datetime answered_at
}
EXAM_SESSIONS {
bigint id PK
bigint user_id FK
longtext question_ids
int duration_minutes
datetime started_at
datetime submitted_at
int score
int correct_count
int total_questions
int elapsed_seconds
longtext wrong_question_ids
}
STUDY_PLANS {
bigint user_id PK
date exam_date
int daily_goal
varchar reminder_time
datetime updated_at
}
USERS ||--o{ USER_QUESTION_STATE : has
USERS ||--o{ PRACTICE_SESSIONS : creates
USERS ||--o{ ANSWER_RECORDS : submits
USERS ||--o{ EXAM_SESSIONS : takes
USERS ||--o{ STUDY_PLANS : sets
QUESTIONS ||--o{ USER_QUESTION_STATE : has_state
QUESTIONS ||--o{ ANSWER_RECORDS : answered
QUESTIONS ||--o{ EXAM_SESSIONS : included_in
```

**图表来源**
- [schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)

### 接口数据类型

#### Question 接口
```typescript
interface Question {
  id: number;
  questionNumber: number;
  type: string;
  question: string;
  questionHtml: string;
  options: QuestionOption[];
  answerConstraint: string | null;
  images: QuestionImage[];
  chapter: string;
  knowledgePoint: string;
  difficulty: string;
  source: string;
  tags: string[];
  state: QuestionState;
  referenceAnswer?: string;
  answerText?: string;
  answerHtml?: string;
  explanation?: string;
  explanationHtml?: string;
}
```

#### QuestionState 接口
```typescript
interface QuestionState {
  questionId: number;
  isFavorite: boolean;
  isImportant: boolean;
  mastery: '掌握' | '模糊' | '不会' | null;
  reviewLevel: number;
  nextReviewAt: string | null;
  wrongCount: number;
  correctCount: number;
  answeredCount: number;
  lastAnsweredAt: string | null;
}
```

**章节来源**
- [types.ts:70-83](file://apps/server/src/core/types.ts#L70-L83)
- [repository.ts:22-43](file://apps/server/src/db/repository.ts#L22-L43)

## 错误处理

### 错误响应格式

平台采用统一的错误响应格式：

```json
{
  "message": "错误描述",
  "issues": [] // Zod 验证错误时提供
}
```

### 错误类型与状态码

| 错误类型 | 状态码 | 描述 | 处理建议 |
|---------|--------|------|----------|
| 参数验证错误 | 400 | 请求参数不符合验证规则 | 检查请求格式和字段类型 |
| 未授权访问 | 401 | 未登录或会话失效 | 重新登录或刷新页面 |
| 资源不存在 | 404 | 请求的资源不存在 | 检查资源ID是否正确 |
| 冲突操作 | 409 | 操作与其他操作冲突 | 等待操作完成或重试 |
| 服务器内部错误 | 500 | 服务器处理异常 | 稍后重试或联系管理员 |

### 错误处理流程

```mermaid
flowchart TD
Request[接收请求] --> Validate{验证参数}
Validate --> Valid{验证通过?}
Valid --> |否| ZodError[Zod 验证错误]
Valid --> |是| Process[处理业务逻辑]
ZodError --> BadRequest[400 错误响应]
Process --> Success{操作成功?}
Success --> |否| ConflictError[冲突错误]
Success --> |是| OkResponse[200 成功响应]
ConflictError --> ConflictResponse[409 错误响应]
BadRequest --> End[结束]
ConflictResponse --> End
OkResponse --> End
```

**图表来源**
- [app.ts:548-565](file://apps/server/src/app.ts#L548-L565)

**章节来源**
- [app.ts:548-565](file://apps/server/src/app.ts#L548-L565)

## 性能考虑

### 数据库优化

1. **索引设计**:
   - 在常用查询字段上建立索引
   - 对用户相关表建立复合索引
   - 优化查询条件的匹配

2. **查询优化**:
   - 使用 LIMIT 控制结果集大小
   - 避免 N+1 查询问题
   - 合理使用 JOIN 操作

3. **连接池管理**:
   - 配置合适的连接数
   - 启用连接复用
   - 设置超时时间

### 缓存策略

1. **会话缓存**:
   - 使用内存存储会话数据
   - 设置合理的过期时间
   - 支持分布式会话存储

2. **静态资源缓存**:
   - 图片资源设置长期缓存
   - 使用 CDN 加速静态资源
   - 支持缓存失效机制

### API 性能优化

1. **响应压缩**:
   - 启用 Gzip 压缩
   - 优化 JSON 序列化
   - 减少不必要的字段传输

2. **批量操作**:
   - 支持批量查询
   - 减少网络往返次数
   - 优化事务处理

3. **AI 流式响应优化**:
   - SSE 流式传输减少延迟
   - 分块传输提高用户体验
   - 自动回退机制保证稳定性

## 故障排除指南

### 常见问题诊断

#### 登录失败
**症状**: 登录接口返回 401 错误
**可能原因**:
- 用户名或密码错误
- 数据库连接问题
- 会话配置错误

**解决步骤**:
1. 验证数据库连接配置
2. 检查用户凭据
3. 查看服务器日志

#### 题目搜索无结果
**症状**: 搜索接口返回空数组
**可能原因**:
- 查询条件过于严格
- 数据库中没有匹配记录
- 权限问题

**解决步骤**:
1. 简化查询条件测试
2. 检查数据库中的题目数据
3. 验证用户权限

#### 练习答案提交失败
**症状**: 答案提交接口报错
**可能原因**:
- 会话过期
- 题目不在当前会话中
- 数据库事务冲突

**解决步骤**:
1. 重新登录获取新会话
2. 检查会话状态
3. 重试提交操作

#### AI 流式响应中断
**症状**: SSE 流式响应提前结束
**可能原因**:
- AI 服务不可用
- 网络连接中断
- 流式传输超时

**解决步骤**:
1. 检查 AI 服务状态
2. 验证网络连接
3. 重试请求或使用非流式接口

### 调试工具

#### 开发环境调试
- 使用 `npm run dev` 启动开发服务器
- 利用浏览器开发者工具查看网络请求
- 检查服务器控制台输出

#### 生产环境监控
- 监控服务器日志
- 设置错误告警
- 性能指标监控

**章节来源**
- [api.test.ts:56-142](file://apps/server/test/api.test.ts#L56-L142)

## API文档系统

### OpenAPI 规范生成

平台使用 `@asteasolutions/zod-to-openapi` 自动生成完整的 OpenAPI 3.0 规范：

- **自动生成**: 基于路由定义和 Zod 验证模式自动创建 API 规范
- **类型安全**: 确保 API 规范与代码实现保持同步
- **标签分类**: 按功能模块自动分类 API 端点
- **安全定义**: 定义会话 Cookie 认证方案

### Swagger UI 集成

- **文档访问**: 通过 `/api-docs` 路径访问交互式文档界面
- **实时预览**: 支持直接在浏览器中测试 API 接口
- **安全策略**: 配置严格的 CSP 策略确保文档安全
- **授权支持**: 支持在文档中进行登录授权测试

### 文档路由配置

```mermaid
flowchart TD
Request[请求 /api-docs] --> Generate[生成 OpenAPI JSON]
Generate --> Cache[缓存文档]
Cache --> ServeUI[提供 Swagger UI]
ServeUI --> Interactive[交互式测试]
Interactive --> Auth[会话认证]
Auth --> TestAPI[测试 API 接口]
```

**图表来源**
- [docs.ts:29-46](file://apps/server/src/routes/docs.ts#L29-L46)
- [openapi.ts:35-65](file://apps/server/src/docs/openapi.ts#L35-L65)

**章节来源**
- [docs.ts:29-46](file://apps/server/src/routes/docs.ts#L29-L46)
- [openapi.ts:35-65](file://apps/server/src/docs/openapi.ts#L35-L65)

## AI流式接口

### SSE 流式响应机制

平台实现了完整的 Server-Sent Events (SSE) 流式响应系统：

#### 流式响应格式
- **Content-Type**: `text/event-stream; charset=utf-8`
- **事件类型**:
  - `chunk`: 数据块事件，包含 `content` 字段
  - `done`: 完成事件，表示流结束
  - `error`: 错误事件，包含错误消息

#### 流式传输特性
- **分块传输**: 默认 64 字符分块，支持大文本流式传输
- **自动回退**: AI 服务不可用时自动回退到普通响应
- **中断处理**: 网络中断时发送错误事件并优雅结束

#### 流式接口列表
- `/api/ai/explain/stream`
- `/api/ai/memory/stream`
- `/api/ai/summary/stream`
- `/api/ai/mistakes/stream`
- `/api/ai/study-plan/stream`

### AI 助手功能

#### 题目讲解
- **输入**: 题目ID + 可选用户提问
- **输出**: 中文讲解内容
- **流式**: 支持实时逐步输出

#### 相似题目生成
- **输入**: 题目ID + 变体种子
- **输出**: 结构化相似题目
- **验证**: 使用 Zod 模式验证 JSON 输出

#### 记忆辅助生成
- **输入**: 题目ID + 记忆类型
- **输出**: 不同类型的记忆技巧
- **类型**: 口诀、类比、速记法、知识点总结、考前小抄

#### 章节总结
- **输入**: 章节名称
- **输出**: 章节学习要点和复习建议

#### 错因分析
- **输入**: 用户统计和错题样本
- **输出**: 个性化错因分析和训练建议

#### 学习计划
- **输入**: 考试信息和学习进度
- **输出**: 个性化复习计划

### AI 客户端集成

#### OpenAI 兼容接口
- **协议**: OpenAI Chat Completions API 兼容
- **消息格式**: 系统消息 + 用户消息
- **流式支持**: 完整的 SSE 流式传输
- **错误处理**: 详细的错误信息和回退机制

#### 配置选项
- **基础URL**: AI 服务地址
- **API Key**: 认证密钥
- **模型**: 使用的 AI 模型
- **超时**: 请求超时时间
- **输出长度**: 最大输出令牌数

**章节来源**
- [ai.ts:217-293](file://apps/server/src/routes/ai.ts#L217-L293)
- [openai-compatible-client.ts:79-116](file://apps/server/src/ai/openai-compatible-client.ts#L79-L116)
- [fallbacks.ts:166-184](file://apps/server/src/ai/fallbacks.ts#L166-L184)

## 结论

XiaoQiqiao 学习平台提供了完整的在线学习解决方案，具有以下特点：

1. **功能完整性**: 覆盖了从基础认证到高级统计的完整学习流程
2. **架构清晰**: 前后端分离，职责明确，易于维护和扩展
3. **数据安全**: 采用会话认证，保护用户隐私和数据安全
4. **性能优化**: 合理的数据库设计和查询优化
5. **错误处理**: 完善的错误处理机制和用户友好的错误提示
6. **文档完善**: 自动生成 OpenAPI 规范和交互式 Swagger UI
7. **AI 集成**: 全面的 AI 助手功能，支持流式响应
8. **用户体验**: SSE 流式传输提供流畅的 AI 交互体验

平台支持多种学习模式，包括顺序练习、随机练习、按章节练习、按知识点练习等，能够满足不同用户的学习需求。内置的 AI 辅助功能为用户提供个性化的学习支持，包括题目讲解、相似题目生成、记忆辅助、章节总结、错因分析和学习计划制定。

对于前端开发者，建议：
- 使用提供的 TypeScript 类型定义确保类型安全
- 遵循 RESTful API 设计原则
- 实现适当的错误处理和用户反馈
- 考虑离线缓存和性能优化
- 利用 OpenAPI 文档进行接口测试和集成

对于后端开发者，建议：
- 继续完善数据库索引和查询优化
- 增加更多的监控和日志功能
- 考虑引入缓存层提升性能
- 扩展更多 AI 辅助功能
- 优化 AI 流式响应的性能和稳定性