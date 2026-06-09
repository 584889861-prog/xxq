# Repository 模式实现

<cite>
**本文档引用的文件**
- [repository.ts](file://apps/server/src/db/repository.ts)
- [mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [memory-repository.ts](file://apps/server/src/db/memory-repository.ts)
- [types.ts](file://apps/server/src/core/types.ts)
- [schema.sql](file://apps/server/src/db/schema.sql)
- [security-utils.ts](file://apps/server/src/utils/security-utils.ts)
- [app.ts](file://apps/server/src/app.ts)
- [config.ts](file://apps/server/src/config.ts)
- [index.ts](file://apps/server/src/index.ts)
- [api.test.ts](file://apps/server/test/api.test.ts)
- [scoring.ts](file://apps/server/src/core/scoring.ts)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构概览](#架构概览)
5. [详细组件分析](#详细组件分析)
6. [依赖分析](#依赖分析)
7. [性能考虑](#性能考虑)
8. [故障排除指南](#故障排除指南)
9. [结论](#结论)

## 简介

XiaoQiqiao 学习平台采用 Repository 模式实现了数据访问层与业务逻辑层的解耦。该模式通过 StudyRepository 接口定义了学习平台的所有数据访问需求，包括用户管理、题目操作、练习记录、考试管理等核心功能。系统提供了两种实现：MySQLRepository（生产环境）和 MemoryRepository（测试和开发环境），支持依赖注入和接口隔离原则的应用。

Repository 模式的核心优势在于：
- **数据访问层解耦**：业务逻辑不直接依赖具体的数据存储实现
- **易于测试**：支持模拟对象和单元测试
- **灵活部署**：可在不同环境中切换数据存储策略
- **维护性增强**：单一职责的接口设计便于维护和扩展

## 项目结构

```mermaid
graph TB
subgraph "应用层"
API[API 层]
Routes[路由处理]
Middleware[中间件]
end
subgraph "业务逻辑层"
Business[业务逻辑]
Services[服务层]
end
subgraph "数据访问层"
Repository[StudyRepository 接口]
MySQLRepo[MySQLRepository 实现]
MemoryRepo[MemoryRepository 实现]
end
subgraph "数据存储层"
MySQL[(MySQL 数据库)]
Memory[(内存存储)]
end
API --> Business
Business --> Repository
Repository --> MySQLRepo
Repository --> MemoryRepo
MySQLRepo --> MySQL
MemoryRepo --> Memory
```

**图表来源**
- [repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [mysql-repository.ts:57-58](file://apps/server/src/db/mysql-repository.ts#L57-L58)
- [memory-repository.ts:64-84](file://apps/server/src/db/memory-repository.ts#L64-L84)

**章节来源**
- [repository.ts:1-242](file://apps/server/src/db/repository.ts#L1-L242)
- [mysql-repository.ts:1-1101](file://apps/server/src/db/mysql-repository.ts#L1-L1101)
- [memory-repository.ts:1-701](file://apps/server/src/db/memory-repository.ts#L1-L701)

## 核心组件

### StudyRepository 接口设计

StudyRepository 接口定义了学习平台的完整数据访问契约，涵盖了以下核心功能模块：

#### 用户管理功能
- `verifyLogin(username: string, password: string)`: 用户身份验证
- `getUserById(userId: number)`: 获取用户信息

#### 题目管理功能
- `searchQuestions(input: SearchQuestionsInput)`: 题目搜索和过滤
- `getQuestion(userId: number, questionId: number)`: 获取单个题目
- `updateQuestion(input: UpdateQuestionInput)`: 更新题目信息

#### 练习功能
- `createPracticeSession(input: CreatePracticeInput)`: 创建练习会话
- `getPracticeSession(userId: number, sessionId: number)`: 获取练习会话
- `getPracticeQuestions(userId: number, sessionId: number)`: 获取练习题目
- `recordPracticeAnswer(input: RecordPracticeAnswerInput)`: 记录练习答案
- `updateQuestionState(input: UpdateQuestionStateInput)`: 更新题目状态

#### 考试功能
- `createExam(input: CreateExamInput)`: 创建考试
- `getExamQuestions(userId: number, examId: number)`: 获取考试题目
- `submitExam(input: SubmitExamInput)`: 提交考试

#### 统计和计划功能
- `getStats(userId: number)`: 获取学习统计
- `upsertStudyPlan(userId: number, input: UpsertStudyPlanInput)`: 创建或更新学习计划
- `getStudyPlan(userId: number)`: 获取学习计划
- `getTodayStudyTask(userId: number)`: 获取今日学习任务

#### 交互功能
- `addQuestionNote(input: AddQuestionNoteInput)`: 添加题目笔记
- `addQuestionFeedback(input: AddQuestionFeedbackInput)`: 添加题目反馈
- `addQuestionComment(input: AddQuestionCommentInput)`: 添加题目评论
- `getQuestionInteractions(userId: number, questionId: number)`: 获取题目互动

**章节来源**
- [repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)

### 数据模型设计

系统定义了丰富的数据模型来支持学习平台的各种功能：

#### 基础类型定义
- **QuestionType**: 支持的题目类型（判断、单选、多选、填空、拖拽、连线）
- **DifficultyLevel**: 难度级别（简单、中等、困难）
- **MasteryState**: 掌握状态（掌握、模糊、不会）

#### 核心实体模型
- **StudyQuestion**: 扩展的题目模型，包含用户特定的状态信息
- **QuestionState**: 题目的用户状态，包括收藏、重要标记、掌握程度等
- **PracticeSession**: 练习会话，包含练习模式和题目列表
- **ExamSession**: 考试会话，包含考试配置和状态
- **AnswerRecordResult**: 答案记录结果，包含评分和状态更新

#### 输入输出模型
- **SearchQuestionsInput**: 题目搜索输入参数
- **CreatePracticeInput**: 练习创建输入参数
- **UpdateQuestionInput**: 题目更新输入参数
- **ExamAnswerInput**: 考试答案输入参数
- **StudyStats**: 学习统计数据聚合

**章节来源**
- [types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [repository.ts:17-186](file://apps/server/src/db/repository.ts#L17-L186)

## 架构概览

```mermaid
classDiagram
class StudyRepository {
<<interface>>
+verifyLogin(username, password) Promise~AppUser|null~
+getUserById(userId) Promise~AppUser|null~
+getCategories(userId) Promise~Categories~
+searchQuestions(input) Promise~StudyQuestion[]~
+getQuestion(userId, questionId) Promise~StudyQuestion|null~
+updateQuestion(input) Promise~StudyQuestion~
+createPracticeSession(input) Promise~PracticeSession~
+getPracticeSession(userId, sessionId) Promise~PracticeSession|null~
+getPracticeQuestions(userId, sessionId) Promise~StudyQuestion[]~
+recordPracticeAnswer(input) Promise~AnswerRecordResult~
+updateQuestionState(input) Promise~QuestionState~
+createExam(input) Promise~ExamSession~
+getExamQuestions(userId, examId) Promise~StudyQuestion[]~
+submitExam(input) Promise~ExamReport~
+getStats(userId) Promise~StudyStats~
+upsertStudyPlan(userId, input) Promise~StudyPlan~
+getStudyPlan(userId) Promise~StudyPlan|null~
+getTodayStudyTask(userId) Promise~TodayStudyTask~
+addQuestionNote(input) Promise~QuestionInteraction~
+addQuestionFeedback(input) Promise~QuestionInteraction~
+addQuestionComment(input) Promise~QuestionInteraction~
+getQuestionInteractions(userId, questionId) Promise~QuestionInteractions~
}
class MySqlRepository {
-pool : Pool
+verifyLogin(username, password) Promise~AppUser|null~
+getUserById(userId) Promise~AppUser|null~
+getCategories(userId) Promise~Categories~
+searchQuestions(input) Promise~StudyQuestion[]~
+getQuestion(userId, questionId) Promise~StudyQuestion|null~
+updateQuestion(input) Promise~StudyQuestion~
+createPracticeSession(input) Promise~PracticeSession~
+getPracticeSession(userId, sessionId) Promise~PracticeSession|null~
+getPracticeQuestions(userId, sessionId) Promise~StudyQuestion[]~
+recordPracticeAnswer(input) Promise~AnswerRecordResult~
+updateQuestionState(input) Promise~QuestionState~
+createExam(input) Promise~ExamSession~
+getExamQuestions(userId, examId) Promise~StudyQuestion[]~
+submitExam(input) Promise~ExamReport~
+getStats(userId) Promise~StudyStats~
+upsertStudyPlan(userId, input) Promise~StudyPlan~
+getStudyPlan(userId) Promise~StudyPlan|null~
+getTodayStudyTask(userId) Promise~TodayStudyTask~
+addQuestionNote(input) Promise~QuestionInteraction~
+addQuestionFeedback(input) Promise~QuestionInteraction~
+addQuestionComment(input) Promise~QuestionInteraction~
+getQuestionInteractions(userId, questionId) Promise~QuestionInteractions~
}
class MemoryRepository {
-user : AppUser
-questions : Map~number, StudyQuestion~
-questionStates : Map~string, QuestionState~
-practiceSessions : Map~number, PracticeSession~
-examSessions : Map~number, ExamSession~
-answerRecords : InternalAnswerRecord[]
+verifyLogin(username, password) Promise~AppUser|null~
+getUserById(userId) Promise~AppUser|null~
+getCategories(userId) Promise~Categories~
+searchQuestions(input) Promise~StudyQuestion[]~
+getQuestion(userId, questionId) Promise~StudyQuestion|null~
+updateQuestion(input) Promise~StudyQuestion~
+createPracticeSession(input) Promise~PracticeSession~
+getPracticeSession(userId, sessionId) Promise~PracticeSession|null~
+getPracticeQuestions(userId, sessionId) Promise~StudyQuestion[]~
+recordPracticeAnswer(input) Promise~AnswerRecordResult~
+updateQuestionState(input) Promise~QuestionState~
+createExam(input) Promise~ExamSession~
+getExamQuestions(userId, examId) Promise~StudyQuestion[]~
+submitExam(input) Promise~ExamReport~
+getStats(userId) Promise~StudyStats~
+upsertStudyPlan(userId, input) Promise~StudyPlan~
+getStudyPlan(userId) Promise~StudyPlan|null~
+getTodayStudyTask(userId) Promise~TodayStudyTask~
+addQuestionNote(input) Promise~QuestionInteraction~
+addQuestionFeedback(input) Promise~QuestionInteraction~
+addQuestionComment(input) Promise~QuestionInteraction~
+getQuestionInteractions(userId, questionId) Promise~QuestionInteractions~
}
StudyRepository <|.. MySqlRepository
StudyRepository <|.. MemoryRepository
```

**图表来源**
- [repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [mysql-repository.ts:57-58](file://apps/server/src/db/mysql-repository.ts#L57-L58)
- [memory-repository.ts:64-84](file://apps/server/src/db/memory-repository.ts#L64-L84)

## 详细组件分析

### MySQLRepository 实现

MySQLRepository 是生产环境的主要数据访问实现，基于 MySQL 数据库提供持久化存储。

#### 数据访问策略

**连接池配置**
- 使用 mysql2/promise 库建立连接池
- 连接限制：10个并发连接
- 字符集：utf8mb4 支持完整 Unicode
- 禁用多语句执行防止 SQL 注入风险

**查询优化**
- 批量查询：使用 IN 语句批量获取题目
- 关联查询：通过 JOIN 获取完整的题目信息
- 索引优化：针对常用查询字段建立索引

#### 事务处理机制

MySQLRepository 通过数据库事务确保数据一致性：

```mermaid
sequenceDiagram
participant Client as 客户端
participant Repo as MySQLRepository
participant DB as MySQL 数据库
Client->>Repo : submitExam(input)
Repo->>DB : 查询考试会话
DB-->>Repo : 考试会话信息
Repo->>Repo : 验证重复提交
Repo->>DB : 开始事务
loop 处理每个题目
Repo->>DB : 记录答案
Repo->>DB : 更新用户状态
Repo->>DB : 插入答案记录
end
Repo->>DB : 提交事务
Repo-->>Client : 返回考试报告
```

**图表来源**
- [mysql-repository.ts:408-467](file://apps/server/src/db/mysql-repository.ts#L408-L467)

#### 错误处理策略

- **重复提交保护**：通过数据库约束防止同一考试重复提交
- **数据完整性检查**：在关键操作前后验证数据状态
- **异常传播**：将数据库错误转换为标准错误格式

**章节来源**
- [mysql-repository.ts:40-55](file://apps/server/src/db/mysql-repository.ts#L40-L55)
- [mysql-repository.ts:408-467](file://apps/server/src/db/mysql-repository.ts#L408-L467)

### MemoryRepository 实现

MemoryRepository 提供内存中的数据存储实现，主要用于测试和开发环境。

#### 内存数据结构

**核心存储容器**
- `questions`: Map<questionId, StudyQuestion> - 题目缓存
- `questionStates`: Map<userId:questionId, QuestionState> - 用户状态
- `practiceSessions`: Map<sessionId, PracticeSession> - 练习会话
- `examSessions`: Map<examId, InternalExamSession> - 考试会话
- `answerRecords`: InternalAnswerRecord[] - 答案记录数组

**数据初始化**
- 通过 createMemoryRepository 工厂函数创建实例
- 自动计算题目分类和难度级别
- 生成默认用户和初始数据

#### 性能特性

**内存访问优势**
- 无网络延迟，响应速度快
- 支持复杂的数据聚合操作
- 适合大规模测试场景

**数据一致性**
- 单进程内存共享
- 原子性操作保证
- 状态同步更新

**章节来源**
- [memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [memory-repository.ts:64-98](file://apps/server/src/db/memory-repository.ts#L64-L98)

### 依赖注入实现

系统采用依赖注入模式，通过工厂函数和构造函数实现松耦合设计。

#### 工厂模式

**MySQLRepository 工厂**
```typescript
export function createMySqlRepository(config: MySqlRepositoryConfig): StudyRepository {
    const pool = mysql.createPool({
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password,
        database: config.database,
        charset: 'utf8mb4',
        waitForConnections: true,
        connectionLimit: 10,
        namedPlaceholders: false,
        multipleStatements: false
    });

    return new MySqlRepository(pool);
}
```

**MemoryRepository 工厂**
```typescript
export async function createMemoryRepository(input: CreateMemoryRepositoryInput): Promise<StudyRepository> {
    const passwordHash = await bcrypt.hash(input.password, 10);
    const classifications = buildHeuristicClassification(input.questions);
    const seedQuestions = input.questions.map<RepositorySeedQuestion>((question) => {
        const classification = classifications.find((item) => item.questionNumber === question.questionNumber);
        if (!classification) {
            throw new Error(`Missing classification for question ${question.questionNumber}`);
        }
        return { question, classification };
    });

    return new MemoryRepository(input.username, passwordHash, seedQuestions);
}
```

#### 应用启动流程

```mermaid
sequenceDiagram
participant Boot as 应用启动
participant Config as 配置加载
participant Factory as 工厂函数
participant Repo as Repository 实例
participant App as Express 应用
Boot->>Config : loadConfig()
Config-->>Boot : AppConfig
Boot->>Factory : createMySqlRepository(config.database)
Factory-->>Boot : StudyRepository 实例
Boot->>App : createApp({ repository, ... })
App-->>Boot : Express 应用实例
```

**图表来源**
- [index.ts:1-15](file://apps/server/src/index.ts#L1-L15)
- [config.ts:23-41](file://apps/server/src/config.ts#L23-L41)

**章节来源**
- [index.ts:1-15](file://apps/server/src/index.ts#L1-L15)
- [config.ts:23-41](file://apps/server/src/config.ts#L23-L41)

## 依赖分析

### 外部依赖关系

```mermaid
graph TB
subgraph "外部库"
MySQL[mysql2/promise]
Bcrypt[bcryptjs]
Express[express]
Session[express-session]
Zod[zod]
end
subgraph "内部模块"
Repository[StudyRepository 接口]
MySQLRepo[MySQLRepository 实现]
MemoryRepo[MemoryRepository 实现]
App[Express 应用]
Types[核心类型定义]
end
MySQLRepo --> MySQL
MySQLRepo --> Bcrypt
MemoryRepo --> Bcrypt
App --> Express
App --> Session
App --> Zod
Repository --> Types
MySQLRepo --> Repository
MemoryRepo --> Repository
App --> Repository
```

**图表来源**
- [mysql-repository.ts:1-26](file://apps/server/src/db/mysql-repository.ts#L1-L26)
- [memory-repository.ts:1-26](file://apps/server/src/db/memory-repository.ts#L1-L26)
- [app.ts:1-6](file://apps/server/src/app.ts#L1-L6)

### 内部依赖关系

**核心依赖链**
- StudyRepository 接口定义了所有依赖关系
- MySQLRepository 和 MemoryRepository 实现接口
- Express 应用依赖 Repository 接口进行数据访问
- 核心类型定义被所有模块共享

**循环依赖检测**
- 无循环依赖：接口 -> 实现 -> 应用
- 类型定义独立于实现
- 工厂函数避免直接依赖具体实现

**章节来源**
- [repository.ts:1-242](file://apps/server/src/db/repository.ts#L1-L242)
- [mysql-repository.ts:1-26](file://apps/server/src/db/mysql-repository.ts#L1-L26)
- [memory-repository.ts:1-26](file://apps/server/src/db/memory-repository.ts#L1-L26)

## 性能考虑

### MySQLRepository 性能优化

**查询性能优化**
- 使用连接池减少连接开销
- 批量查询减少网络往返
- 合理的索引设计提升查询速度
- 预编译语句防止 SQL 注入同时提升性能

**内存使用优化**
- 分页查询避免大量数据传输
- 按需加载关联数据
- 及时释放数据库连接

### MemoryRepository 性能特点

**优势**
- 内存访问速度极快
- 支持复杂的数据聚合操作
- 无网络延迟影响

**限制**
- 数据量受限于内存大小
- 进程重启后数据丢失
- 不支持并发写入

### 缓存策略

**MySQLRepository 缓存**
- 题目数据缓存到内存
- 用户状态缓存
- 查询结果缓存

**MemoryRepository 缓存**
- 内置内存缓存机制
- 自动状态同步
- 快速数据访问

## 故障排除指南

### 常见问题诊断

**连接问题**
- 检查数据库连接参数
- 验证网络连通性
- 查看连接池状态

**数据一致性问题**
- 检查事务提交状态
- 验证数据完整性约束
- 查看错误日志

**性能问题**
- 分析慢查询日志
- 检查索引使用情况
- 监控连接池使用率

### 错误处理机制

**标准化错误格式**
- 参数验证错误：400 Bad Request
- 业务逻辑错误：400 Bad Request  
- 重复提交错误：409 Conflict
- 服务器内部错误：500 Internal Server Error

**章节来源**
- [app.ts:549-566](file://apps/server/src/app.ts#L549-L566)

## 结论

XiaoQiqiao 学习平台的 Repository 模式实现展现了现代 Web 应用的最佳实践：

**设计优势**
- 完美的分层架构，实现关注点分离
- 强大的接口抽象，支持多种数据存储策略
- 优秀的测试支持，便于单元测试和集成测试
- 灵活的依赖注入，支持环境切换

**技术亮点**
- 双重实现策略（MySQL + 内存）
- 完整的 CRUD 操作支持
- 丰富的业务功能封装
- 安全的错误处理机制

**扩展性考虑**
- 易于添加新的数据存储实现
- 支持水平扩展和集群部署
- 模块化设计便于功能扩展

该实现为学习平台提供了稳定可靠的数据访问基础，支持从个人学习到大规模教育机构的多种应用场景。