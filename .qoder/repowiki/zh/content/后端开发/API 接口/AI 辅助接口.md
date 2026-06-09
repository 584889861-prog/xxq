# AI 辅助接口

<cite>
**本文引用的文件**
- [apps/server/src/app.ts](file://apps/server/src/app.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/core/types.ts](file://apps/server/src/core/types.ts)
- [apps/server/src/db/mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [apps/server/src/db/memory-repository.ts](file://apps/server/src/db/memory-repository.ts)
- [apps/server/src/core/classification.ts](file://apps/server/src/core/classification.ts)
- [apps/server/src/core/scoring.ts](file://apps/server/src/core/scoring.ts)
- [apps/server/src/db/schema.sql](file://apps/server/src/db/schema.sql)
- [apps/server/test/api.test.ts](file://apps/server/test/api.test.ts)
- [apps/server/src/scripts/generate-classification.ts](file://apps/server/src/scripts/generate-classification.ts)
- [apps/server/src/scripts/import-question-bank.ts](file://apps/server/src/scripts/import-question-bank.ts)
- [data/classified/question-classification.json](file://data/classified/question-classification.json)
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
本文件面向使用者与开发者，系统性阐述 AI 辅助学习接口的设计与实现，覆盖以下三个核心接口：
- 智能讲解：/api/ai/explain（POST），基于本地题库为指定题目生成讲解内容
- 相似题目推荐：/api/ai/similar（POST），基于本地题库生成与目标题相关的“类似题”
- 章节学习总结：/api/ai/summary（POST），基于本地题库按章节生成学习总结与建议

同时，文档解释了本地知识库构建、相似度计算、内容生成等实现原理，并给出最佳实践与使用建议。

## 项目结构
后端采用 Express 应用，通过统一的认证中间件保护接口；AI 功能位于应用入口文件中，调用仓储层从数据库或内存存储读取题目信息，并在服务端进行本地化处理与组装返回。

```mermaid
graph TB
Client["客户端"] --> Express["Express 应用<br/>apps/server/src/app.ts"]
Express --> Auth["认证中间件<br/>requireAuth(...)"]
Express --> Routes["AI 接口路由<br/>/api/ai/explain<br/>/api/ai/similar<br/>/api/ai/summary"]
Routes --> Repo["仓储层 StudyRepository<br/>apps/server/src/db/repository.ts"]
Repo --> MySQL["MySQL 实现<br/>apps/server/src/db/mysql-repository.ts"]
Repo --> Memory["内存实现测试/演示<br/>apps/server/src/db/memory-repository.ts"]
MySQL --> DB[("MySQL 数据库<br/>apps/server/src/db/schema.sql")]
Memory --> Data["内置题库与分类<br/>data/classified/question-classification.json"]
```

图示来源
- [apps/server/src/app.ts:425-465](file://apps/server/src/app.ts#L425-L465)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-55](file://apps/server/src/db/mysql-repository.ts#L40-L55)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/db/schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)

章节来源
- [apps/server/src/app.ts:123-470](file://apps/server/src/app.ts#L123-L470)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)

## 核心组件
- 应用入口与路由
  - 在应用入口中注册 /api/ai/* 路由，使用 Zod 校验请求体，调用仓储层查询题目并执行本地 AI 生成逻辑，最终返回 JSON 响应。
- 仓储层接口
  - 定义 StudyRepository 接口，包含查询题目、搜索题目、记录作答、统计等方法，具体由 MySQL 或内存实现提供。
- 类目与难度推断
  - 通过启发式规则对题库进行章节、知识点、标签与难度的自动标注，作为 AI 生成的基础知识库。
- 评分与标准化
  - 对参考答案与用户提交答案进行标准化与比对，支撑练习与考试场景，亦为 AI 生成提供上下文。

章节来源
- [apps/server/src/app.ts:102-108](file://apps/server/src/app.ts#L102-L108)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/core/classification.ts:97-112](file://apps/server/src/core/classification.ts#L97-L112)
- [apps/server/src/core/scoring.ts:5-27](file://apps/server/src/core/scoring.ts#L5-L27)

## 架构总览
AI 接口的请求处理链路如下：

```mermaid
sequenceDiagram
participant C as "客户端"
participant E as "Express 应用<br/>app.ts"
participant R as "仓储层<br/>repository.ts"
participant M as "MySQL 实现<br/>mysql-repository.ts"
participant S as "AI 生成函数<br/>app.ts"
C->>E : POST /api/ai/explain
E->>E : Zod 校验请求体
E->>R : getQuestion(userId, questionId)
R->>M : 查询题目与状态
M-->>R : StudyQuestion
R-->>E : StudyQuestion
E->>S : buildLocalExplanation(question)
S-->>E : 讲解文本
E-->>C : { content }
C->>E : POST /api/ai/similar
E->>R : getQuestion(...)
R->>M : 查询题目
M-->>R : StudyQuestion
R-->>E : StudyQuestion
E->>S : buildSimilarQuestion(question)
S-->>E : { question, type, options, referenceAnswer, explanation }
E-->>C : { question }
C->>E : POST /api/ai/summary
E->>E : Zod 校验请求体
E->>R : searchQuestions({ chapter, limit })
R->>M : 查询题目
M-->>R : StudyQuestion[]
R-->>E : StudyQuestion[]
E->>S : buildChapterSummary(chapter, questions)
S-->>E : 总结文本
E-->>C : { content }
```

图示来源
- [apps/server/src/app.ts:425-465](file://apps/server/src/app.ts#L425-L465)
- [apps/server/src/db/repository.ts:195-196](file://apps/server/src/db/repository.ts#L195-L196)
- [apps/server/src/db/mysql-repository.ts:124-127](file://apps/server/src/db/mysql-repository.ts#L124-L127)
- [apps/server/src/app.ts:527-547](file://apps/server/src/app.ts#L527-L547)

## 详细组件分析

### /api/ai/explain 智能讲解
- 请求方法与路径
  - POST /api/ai/explain
- 请求体校验
  - 使用 Zod Schema 校验 questionId 为正整数
- 处理流程
  - 通过仓储层查询指定题目 StudyQuestion
  - 若题目不存在，返回 404
  - 否则调用本地讲解构建函数，拼接“考点、章节、参考答案、讲解”等信息
- 响应格式
  - 返回 JSON 对象，包含 content 字段（字符串）

```mermaid
flowchart TD
Start(["请求进入"]) --> Parse["Zod 校验 questionId"]
Parse --> GetQ["仓储层查询题目"]
GetQ --> Exists{"题目存在?"}
Exists --> |否| NotFound["返回 404"]
Exists --> |是| Build["本地讲解构建"]
Build --> Return["返回 { content }"]
```

图示来源
- [apps/server/src/app.ts:425-437](file://apps/server/src/app.ts#L425-L437)
- [apps/server/src/app.ts:527-530](file://apps/server/src/app.ts#L527-L530)

章节来源
- [apps/server/src/app.ts:102-104](file://apps/server/src/app.ts#L102-L104)
- [apps/server/src/app.ts:425-437](file://apps/server/src/app.ts#L425-L437)
- [apps/server/src/app.ts:527-530](file://apps/server/src/app.ts#L527-L530)

### /api/ai/similar 相似题目推荐
- 请求方法与路径
  - POST /api/ai/similar
- 请求体校验
  - 使用 Zod Schema 校验 questionId
- 处理流程
  - 通过仓储层查询指定题目 StudyQuestion
  - 若题目不存在，返回 404
  - 否则调用本地相似题生成函数，构造“类似题”的题干、类型、选项、参考答案与讲解
- 响应格式
  - 返回 JSON 对象，包含 question 字段（对象，包含题干、类型、选项、参考答案、讲解）

```mermaid
flowchart TD
Start(["请求进入"]) --> Parse["Zod 校验 questionId"]
Parse --> GetQ["仓储层查询题目"]
GetQ --> Exists{"题目存在?"}
Exists --> |否| NotFound["返回 404"]
Exists --> |是| Similar["本地相似题生成"]
Similar --> Return["返回 { question }"]
```

图示来源
- [apps/server/src/app.ts:439-451](file://apps/server/src/app.ts#L439-L451)
- [apps/server/src/app.ts:532-542](file://apps/server/src/app.ts#L532-L542)

章节来源
- [apps/server/src/app.ts:102-104](file://apps/server/src/app.ts#L102-L104)
- [apps/server/src/app.ts:439-451](file://apps/server/src/app.ts#L439-L451)
- [apps/server/src/app.ts:532-542](file://apps/server/src/app.ts#L532-L542)

### /api/ai/summary 章节学习总结
- 请求方法与路径
  - POST /api/ai/summary
- 请求体校验
  - 使用 Zod Schema 校验 chapter 为非空字符串
- 处理流程
  - 通过仓储层按章节搜索题目（限制数量）
  - 调用本地章节总结生成函数，抽取章节内前若干个知识点，生成学习建议
- 响应格式
  - 返回 JSON 对象，包含 content 字段（字符串）

```mermaid
flowchart TD
Start(["请求进入"]) --> Parse["Zod 校验 chapter"]
Parse --> Search["仓储层按章节搜索题目(limit=20)"]
Search --> Summ["本地章节总结生成"]
Summ --> Return["返回 { content }"]
```

图示来源
- [apps/server/src/app.ts:453-465](file://apps/server/src/app.ts#L453-L465)
- [apps/server/src/app.ts:544-547](file://apps/server/src/app.ts#L544-L547)

章节来源
- [apps/server/src/app.ts:106-108](file://apps/server/src/app.ts#L106-L108)
- [apps/server/src/app.ts:453-465](file://apps/server/src/app.ts#L453-L465)
- [apps/server/src/app.ts:544-547](file://apps/server/src/app.ts#L544-L547)

### 本地知识库构建与相似度计算
- 知识库来源
  - 题库经启发式分类脚本生成分类结果，包含章节、知识点、标签、难度、置信度等
  - 分类脚本与导入脚本均依赖分类模块与题库加载工具
- 分类规则
  - 基于章节关键词匹配，计算每个题目的章节得分，选择最高分章节作为主章节
  - 知识点名称通过题干、参考选项与匹配术语组合生成，并进行规范化
  - 标签与难度根据题型、关键词与题干特征推断
- 相似度与生成规则
  - 智能讲解：直接拼接已有字段（考点、章节、参考答案、讲解）
  - 相似题：基于目标题的知识点与题型，构造“类似题”的题干、选项与讲解
  - 章节总结：从题目集合中抽取唯一知识点，生成学习建议

```mermaid
graph LR
QB["题库 Question[]<br/>core/types.ts"] --> CL["分类模块<br/>core/classification.ts"]
CL --> JC["分类结果 QuestionClassification[]<br/>core/classification.ts"]
JC --> SC["脚本生成分类文件<br/>scripts/generate-classification.ts"]
SC --> F["分类文件<br/>data/classified/question-classification.json"]
F --> IM["导入脚本<br/>scripts/import-question-bank.ts"]
IM --> DB[("数据库<br/>schema.sql")]
```

图示来源
- [apps/server/src/core/classification.ts:97-112](file://apps/server/src/core/classification.ts#L97-L112)
- [apps/server/src/scripts/generate-classification.ts:1-13](file://apps/server/src/scripts/generate-classification.ts#L1-L13)
- [apps/server/src/scripts/import-question-bank.ts:51-59](file://apps/server/src/scripts/import-question-bank.ts#L51-L59)
- [apps/server/src/db/schema.sql:16-55](file://apps/server/src/db/schema.sql#L16-L55)

章节来源
- [apps/server/src/core/classification.ts:144-173](file://apps/server/src/core/classification.ts#L144-L173)
- [apps/server/src/core/classification.ts:189-219](file://apps/server/src/core/classification.ts#L189-L219)
- [apps/server/src/core/classification.ts:232-246](file://apps/server/src/core/classification.ts#L232-L246)
- [apps/server/src/core/classification.ts:248-274](file://apps/server/src/core/classification.ts#L248-L274)
- [apps/server/src/scripts/generate-classification.ts:1-13](file://apps/server/src/scripts/generate-classification.ts#L1-L13)
- [apps/server/src/scripts/import-question-bank.ts:110-126](file://apps/server/src/scripts/import-question-bank.ts#L110-L126)
- [data/classified/question-classification.json:1-800](file://data/classified/question-classification.json#L1-L800)

### 数据模型与仓储交互
- StudyQuestion 结构
  - 包含题目基本信息、章节、知识点、难度、来源、标签、状态等
- 仓储接口
  - 提供 getQuestion、searchQuestions、recordAnswer 等方法，MySQL 与内存实现分别对接数据库与内存数据
- 数据库表
  - 用户、题库、章节、知识点、问题、选项、图片、标签、用户状态、会话、答题记录、计划、互动等

```mermaid
erDiagram
USERS {
bigint id PK
varchar username UK
varchar password_hash
}
QUESTION_BANKS {
bigint id PK
int exam_id UK
varchar title
text source_url
}
CHAPTERS {
bigint id PK
varchar name UK
}
KNOWLEDGE_POINTS {
bigint id PK
bigint chapter_id FK
varchar name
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
}
QUESTION_OPTIONS {
bigint id PK
bigint question_id FK
varchar option_key
mediumtext option_text
mediumtext option_html
tinyint is_reference
int sort_order
}
QUESTION_IMAGES {
bigint id PK
bigint question_id FK
varchar field_name
text url
varchar relative_path
text local_path
varchar public_path
}
QUESTION_TAGS {
bigint id PK
varchar name UK
}
QUESTION_TAG_MAP {
bigint question_id PK
bigint tag_id PK
}
USER_QUESTION_STATE {
bigint user_id PK
bigint question_id PK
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
QUESTION_NOTES {
bigint id PK
bigint user_id FK
bigint question_id FK
text content
datetime created_at
}
QUESTION_FEEDBACK {
bigint id PK
bigint user_id FK
bigint question_id FK
text content
datetime created_at
}
QUESTION_COMMENTS {
bigint id PK
bigint user_id FK
bigint question_id FK
text content
datetime created_at
}
EXAM_ANSWERS {
bigint id PK
bigint exam_id FK
bigint question_id FK
longtext submitted_answer
tinyint is_correct
int elapsed_seconds
}
USERS ||--o{ USER_QUESTION_STATE : "has"
QUESTION_BANKS ||--o{ QUESTIONS : "contains"
CHAPTERS ||--o{ KNOWLEDGE_POINTS : "contains"
KNOWLEDGE_POINTS ||--o{ QUESTIONS : "contains"
QUESTIONS ||--o{ QUESTION_OPTIONS : "has"
QUESTIONS ||--o{ QUESTION_IMAGES : "has"
QUESTIONS ||--o{ QUESTION_TAG_MAP : "mapped_by"
QUESTION_TAGS ||--o{ QUESTION_TAG_MAP : "maps_to"
USERS ||--o{ PRACTICE_SESSIONS : "created"
USERS ||--o{ ANSWER_RECORDS : "submitted"
PRACTICE_SESSIONS ||--o{ ANSWER_RECORDS : "references"
USERS ||--o{ EXAM_SESSIONS : "took"
EXAM_SESSIONS ||--o{ EXAM_ANSWERS : "has"
USERS ||--o{ STUDY_PLANS : "has"
USERS ||--o{ QUESTION_NOTES : "writes"
USERS ||--o{ QUESTION_FEEDBACK : "writes"
USERS ||--o{ QUESTION_COMMENTS : "writes"
QUESTIONS ||--o{ QUESTION_NOTES : "commented_on"
QUESTIONS ||--o{ QUESTION_FEEDBACK : "commented_on"
QUESTIONS ||--o{ QUESTION_COMMENTS : "commented_on"
```

图示来源
- [apps/server/src/db/schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)

章节来源
- [apps/server/src/core/types.ts:35-43](file://apps/server/src/core/types.ts#L35-L43)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:628-689](file://apps/server/src/db/mysql-repository.ts#L628-L689)
- [apps/server/src/db/memory-repository.ts:86-97](file://apps/server/src/db/memory-repository.ts#L86-L97)

## 依赖关系分析
- 组件耦合
  - 应用层路由依赖仓储层接口，不直接依赖具体实现，便于替换 MySQL 或内存实现
  - AI 生成函数依赖 StudyQuestion 结构，不依赖外部 LLM，确保离线可用
- 外部依赖
  - Express、Zod、MySQL2、bcryptjs、sanitize-html、cors、express-session 等
- 关键依赖链
  - /api/ai/* → Zod 校验 → 仓储层 → 数据库/内存 → 本地生成函数 → JSON 响应

```mermaid
graph TB
A["app.ts 路由"] --> B["Zod 校验"]
A --> C["AI 生成函数"]
C --> D["StudyQuestion 结构"]
D --> E["repository.ts 接口"]
E --> F["mysql-repository.ts"]
E --> G["memory-repository.ts"]
F --> H["schema.sql 表结构"]
```

图示来源
- [apps/server/src/app.ts:425-465](file://apps/server/src/app.ts#L425-L465)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-55](file://apps/server/src/db/mysql-repository.ts#L40-L55)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/db/schema.sql:1-211](file://apps/server/src/db/schema.sql#L1-L211)

章节来源
- [apps/server/src/app.ts:102-108](file://apps/server/src/app.ts#L102-L108)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)

## 性能考量
- 本地生成开销低：AI 生成函数直接拼接已有字段或构造结构，无外部网络调用
- 查询限制：章节总结接口限制题目数量（如 20），避免一次性加载过多数据
- 缓存建议：可在应用层对常见章节总结进行短期缓存，减少重复计算
- 数据库索引：questions 表具备按类型、章节、知识点、难度等索引，有助于 searchQuestions 与 createPracticeSession 等查询

章节来源
- [apps/server/src/app.ts:544-547](file://apps/server/src/app.ts#L544-L547)
- [apps/server/src/db/schema.sql:48-54](file://apps/server/src/db/schema.sql#L48-L54)

## 故障排查指南
- 参数校验失败
  - 当请求体不符合 Zod 规范时，返回 400 并包含 issues 数组
- 题目不存在
  - /api/ai/explain 与 /api/ai/similar 在查询不到题目时返回 404
- 登录态无效
  - 未登录或会话失效时，返回 401
- 服务器内部错误
  - 其他未捕获异常返回 500

章节来源
- [apps/server/src/app.ts:550-567](file://apps/server/src/app.ts#L550-L567)
- [apps/server/src/app.ts:472-493](file://apps/server/src/app.ts#L472-L493)
- [apps/server/src/app.ts:429-431](file://apps/server/src/app.ts#L429-L431)
- [apps/server/src/app.ts:443-445](file://apps/server/src/app.ts#L443-L445)

## 结论
本项目将 AI 辅助学习能力完全本地化，依托完善的题库与分类体系，实现了“智能讲解”“相似题目推荐”“章节学习总结”三大功能。其优势在于无需外部 LLM 凭据、响应迅速、可扩展性强。建议在实际使用中结合本地缓存与合理的题目筛选策略，持续优化用户体验。

## 附录

### 最佳实践与使用建议
- 智能讲解
  - 将讲解内容与题干、参考答案、知识点结合，便于学生快速定位核心概念
  - 对于缺少解析的题目，可引导用户补充解析，逐步完善知识库
- 相似题目推荐
  - 基于知识点与题型构造“类似题”，帮助强化易错点与边界条件
  - 可定期评估相似题的质量，调整生成规则
- 章节学习总结
  - 依据章节内高频知识点生成阶段性总结，配合复习计划使用
  - 可结合用户作答统计，动态调整总结侧重点

章节来源
- [apps/server/src/app.ts:527-547](file://apps/server/src/app.ts#L527-L547)
- [apps/server/src/core/classification.ts:248-274](file://apps/server/src/core/classification.ts#L248-L274)