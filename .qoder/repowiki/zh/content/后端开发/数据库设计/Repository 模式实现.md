# Repository 模式实现

<cite>
**本文档引用的文件**
- [repository.ts](file://apps/server/src/db/repository.ts)
- [mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [memory-repository.ts](file://apps/server/src/db/memory-repository.ts)
- [exam-repository.ts](file://apps/server/src/db/repositories/exam-repository.ts)
- [practice-repository.ts](file://apps/server/src/db/repositories/practice-repository.ts)
- [user-repository.ts](file://apps/server/src/db/repositories/user-repository.ts)
- [question-repository.ts](file://apps/server/src/db/repositories/question-repository.ts)
- [interaction-repository.ts](file://apps/server/src/db/repositories/interaction-repository.ts)
- [stats-repository.ts](file://apps/server/src/db/repositories/stats-repository.ts)
- [study-plan-repository.ts](file://apps/server/src/db/repositories/study-plan-repository.ts)
- [types.ts](file://apps/server/src/core/types.ts)
- [schema.sql](file://apps/server/src/db/schema.sql)
- [security-utils.ts](file://apps/server/src/utils/security-utils.ts)
- [app.ts](file://apps/server/src/app.ts)
- [config.ts](file://apps/server/src/config.ts)
- [index.ts](file://apps/server/src/index.ts)
- [api.test.ts](file://apps/server/test/api.test.ts)
- [scoring.ts](file://apps/server/src/core/scoring.ts)
- [exam.ts](file://apps/server/src/routes/exam.ts)
- [practice.ts](file://apps/server/src/routes/practice.ts)
</cite>

## 更新摘要
**所做更改**
- 新增专门仓库接口设计章节，详细介绍各功能领域的专用接口
- 更新 MySQLRepository 实现，反映改进的查询优化和缓存策略
- 增强依赖注入和接口隔离原则的应用说明
- 完善架构图和组件关系图，展示新的模块化设计
- 补充专门仓库类的实现细节和使用场景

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

XiaoQiqiao 学习平台采用增强的 Repository 模式实现了数据访问层与业务逻辑层的深度解耦。该模式通过专门的仓库接口定义了学习平台的完整数据访问需求，包括用户认证、题目管理、练习操作、考试处理、统计分析、学习计划和交互功能等核心领域。系统提供了两种实现：MySQLRepository（生产环境）和 MemoryRepository（测试和开发环境），支持依赖注入和接口隔离原则的应用。

**更新** 平台现已采用模块化的仓库设计，将原本集中在 StudyRepository 接口中的功能拆分为专门的仓库接口，提升了代码的内聚性和可维护性。

Repository 模式的核心优势在于：
- **模块化设计**：功能按领域划分到专门的仓库接口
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
StudyRepository[StudyRepository 主接口]
UserRepo[UserRepository]
QuestionRepo[QuestionRepository]
PracticeRepo[PracticeRepository]
ExamRepo[ExamRepository]
StatsRepo[StatsRepository]
PlanRepo[StudyPlanRepository]
InteractionRepo[InteractionRepository]
MySQLRepo[MySQLRepository 实现]
MemoryRepo[MemoryRepository 实现]
end
subgraph "数据存储层"
MySQL[(MySQL 数据库)]
Memory[(内存存储)]
end
API --> Business
Business --> StudyRepository
StudyRepository --> UserRepo
StudyRepository --> QuestionRepo
StudyRepository --> PracticeRepo
StudyRepository --> ExamRepo
StudyRepository --> StatsRepo
StudyRepository --> PlanRepo
StudyRepository --> InteractionRepo
StudyRepository --> MySQLRepo
StudyRepository --> MemoryRepo
MySQLRepo --> MySQL
MemoryRepo --> Memory
```

**图表来源**
- [repository.ts:199-206](file://apps/server/src/db/repository.ts#L199-L206)
- [user-repository.ts:3-6](file://apps/server/src/db/repositories/user-repository.ts#L3-L6)
- [question-repository.ts:8-26](file://apps/server/src/db/repositories/question-repository.ts#L8-L26)
- [practice-repository.ts:8-19](file://apps/server/src/db/repositories/practice-repository.ts#L8-L19)
- [exam-repository.ts:3-15](file://apps/server/src/db/repositories/exam-repository.ts#L3-L15)
- [stats-repository.ts:3-5](file://apps/server/src/db/repositories/stats-repository.ts#L3-L5)
- [study-plan-repository.ts:3-7](file://apps/server/src/db/repositories/study-plan-repository.ts#L3-L7)
- [interaction-repository.ts:3-7](file://apps/server/src/db/repositories/interaction-repository.ts#L3-L7)

**章节来源**
- [repository.ts:1-212](file://apps/server/src/db/repository.ts#L1-L212)
- [mysql-repository.ts:57-59](file://apps/server/src/db/mysql-repository.ts#L57-L59)
- [memory-repository.ts:72-106](file://apps/server/src/db/memory-repository.ts#L72-L106)

## 核心组件

### StudyRepository 主接口设计

StudyRepository 接口作为所有仓库功能的聚合接口，通过组合多个专门的仓库接口实现完整的数据访问能力：

```typescript
export interface StudyRepository extends
  UserRepository,
  QuestionRepository,
  PracticeRepository,
  ExamRepository,
  StatsRepository,
  StudyPlanRepository,
  InteractionRepository {}
```

**更新** StudyRepository 现在是一个聚合接口，不再直接定义具体方法，而是通过组合专门的仓库接口来提供完整的功能集合。

#### 专门仓库接口概览

**用户认证仓库**
- `UserRepository`: 用户身份验证和基本信息管理
- 包含 `verifyLogin()` 和 `getUserById()` 方法

**题目管理仓库**
- `QuestionRepository`: 题目搜索、获取和状态管理
- 包含题目分类、搜索过滤、状态更新等功能

**练习操作仓库**
- `PracticeRepository`: 练习会话创建和答案记录
- 包含练习模式选择、题目获取和答案提交

**考试处理仓库**
- `ExamRepository`: 考试创建、题目获取和提交
- 包含随机题目选择、答案评分和报告生成

**统计分析仓库**
- `StatsRepository`: 学习统计数据聚合
- 包含答题统计、进度跟踪和趋势分析

**学习计划仓库**
- `StudyPlanRepository`: 学习计划创建和管理
- 包含目标设定、提醒设置和每日任务规划

**交互功能仓库**
- `InteractionRepository`: 题目笔记、反馈和评论管理
- 包含用户交互内容的增删改查

**章节来源**
- [repository.ts:199-206](file://apps/server/src/db/repository.ts#L199-L206)
- [user-repository.ts:3-6](file://apps/server/src/db/repositories/user-repository.ts#L3-L6)
- [question-repository.ts:8-26](file://apps/server/src/db/repositories/question-repository.ts#L8-L26)
- [practice-repository.ts:8-19](file://apps/server/src/db/repositories/practice-repository.ts#L8-L19)
- [exam-repository.ts:3-15](file://apps/server/src/db/repositories/exam-repository.ts#L3-L15)
- [stats-repository.ts:3-5](file://apps/server/src/db/repositories/stats-repository.ts#L3-L5)
- [study-plan-repository.ts:3-7](file://apps/server/src/db/repositories/study-plan-repository.ts#L3-L7)
- [interaction-repository.ts:3-7](file://apps/server/src/db/repositories/interaction-repository.ts#L3-L7)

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
- [repository.ts:17-212](file://apps/server/src/db/repository.ts#L17-L212)

## 架构概览

```mermaid
classDiagram
class StudyRepository {
<<interface>>
+聚合多个专门仓库接口
}
class UserRepository {
<<interface>>
+verifyLogin(username, password) Promise~AppUser|null~
+getUserById(userId) Promise~AppUser|null~
}
class QuestionRepository {
<<interface>>
+getCategories(userId) Promise~Categories~
+searchQuestions(input) Promise~StudyQuestion[]~
+getQuestion(userId, questionId) Promise~StudyQuestion|null~
+updateQuestion(input) Promise~StudyQuestion~
+updateQuestionState(input) Promise~QuestionState~
}
class PracticeRepository {
<<interface>>
+createPracticeSession(input) Promise~PracticeSession~
+getPracticeSession(userId, sessionId) Promise~PracticeSession|null~
+getPracticeQuestions(userId, sessionId) Promise~StudyQuestion[]~
+recordPracticeAnswer(input) Promise~AnswerRecordResult~
}
class ExamRepository {
<<interface>>
+createExam(input) Promise~ExamSession~
+getExamQuestions(userId, examId) Promise~StudyQuestion[]~
+submitExam(input) Promise~ExamReport~
}
class StatsRepository {
<<interface>>
+getStats(userId) Promise~StudyStats~
}
class StudyPlanRepository {
<<interface>>
+upsertStudyPlan(userId, input) Promise~StudyPlan~
+getStudyPlan(userId) Promise~StudyPlan|null~
+getTodayStudyTask(userId) Promise~TodayStudyTask~
}
class InteractionRepository {
<<interface>>
+addQuestionNote(input) Promise~QuestionInteraction~
+addQuestionFeedback(input) Promise~QuestionInteraction~
+addQuestionComment(input) Promise~QuestionInteraction~
+getQuestionInteractions(userId, questionId) Promise~QuestionInteractions~
}
class MySqlRepository {
-pool : Pool
+实现所有专门仓库接口
}
class MemoryRepository {
-user : AppUser
+实现所有专门仓库接口
}
StudyRepository --> UserRepository
StudyRepository --> QuestionRepository
StudyRepository --> PracticeRepository
StudyRepository --> ExamRepository
StudyRepository --> StatsRepository
StudyRepository --> StudyPlanRepository
StudyRepository --> InteractionRepository
MySqlRepository ..|> UserRepository
MySqlRepository ..|> QuestionRepository
MySqlRepository ..|> PracticeRepository
MySqlRepository ..|> ExamRepository
MySqlRepository ..|> StatsRepository
MySqlRepository ..|> StudyPlanRepository
MySqlRepository ..|> InteractionRepository
MemoryRepository ..|> UserRepository
MemoryRepository ..|> QuestionRepository
MemoryRepository ..|> PracticeRepository
MemoryRepository ..|> ExamRepository
MemoryRepository ..|> StatsRepository
MemoryRepository ..|> StudyPlanRepository
MemoryRepository ..|> InteractionRepository
```

**图表来源**
- [repository.ts:199-206](file://apps/server/src/db/repository.ts#L199-L206)
- [mysql-repository.ts:61-69](file://apps/server/src/db/mysql-repository.ts#L61-L69)
- [memory-repository.ts:72-106](file://apps/server/src/db/memory-repository.ts#L72-L106)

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
- **新增** 缓存机制：用户分类和统计信息缓存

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
- [mysql-repository.ts:417-474](file://apps/server/src/db/mysql-repository.ts#L417-L474)

#### 缓存策略优化

**用户级缓存**
- 分类统计缓存：30秒TTL
- 学习统计缓存：30秒TTL
- 缓存键命名空间隔离

**查询优化**
- 预编译语句：防止SQL注入同时提升性能
- 批量操作：减少数据库往返次数
- 条件查询：根据模式动态选择排序策略

**章节来源**
- [mysql-repository.ts:57-69](file://apps/server/src/db/mysql-repository.ts#L57-L69)
- [mysql-repository.ts:417-474](file://apps/server/src/db/mysql-repository.ts#L417-L474)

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
- [memory-repository.ts:58-106](file://apps/server/src/db/memory-repository.ts#L58-L106)
- [memory-repository.ts:72-106](file://apps/server/src/db/memory-repository.ts#L72-L106)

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
StudyRepo[StudyRepository 主接口]
UserRepo[UserRepository]
QuestionRepo[QuestionRepository]
PracticeRepo[PracticeRepository]
ExamRepo[ExamRepository]
StatsRepo[StatsRepository]
PlanRepo[StudyPlanRepository]
InteractionRepo[InteractionRepository]
MySQLRepo[MySQLRepository 实现]
MemoryRepo[MemoryRepository 实现]
App[Express 应用]
Types[核心类型定义]
end
StudyRepo --> UserRepo
StudyRepo --> QuestionRepo
StudyRepo --> PracticeRepo
StudyRepo --> ExamRepo
StudyRepo --> StatsRepo
StudyRepo --> PlanRepo
StudyRepo --> InteractionRepo
MySQLRepo --> MySQL
MySQLRepo --> Bcrypt
MemoryRepo --> Bcrypt
App --> Express
App --> Session
App --> Zod
UserRepo --> Types
QuestionRepo --> Types
PracticeRepo --> Types
ExamRepo --> Types
StatsRepo --> Types
PlanRepo --> Types
InteractionRepo --> Types
MySQLRepo --> StudyRepo
MemoryRepo --> StudyRepo
App --> StudyRepo
```

**图表来源**
- [mysql-repository.ts:1-10](file://apps/server/src/db/mysql-repository.ts#L1-L10)
- [memory-repository.ts:1-28](file://apps/server/src/db/memory-repository.ts#L1-L28)
- [app.ts:14-22](file://apps/server/src/app.ts#L14-L22)

### 内部依赖关系

**核心依赖链**
- StudyRepository 主接口聚合多个专门仓库接口
- MySQLRepository 和 MemoryRepository 实现所有专门接口
- Express 应用依赖 StudyRepository 接口进行数据访问
- 核心类型定义被所有仓库接口共享

**循环依赖检测**
- 无循环依赖：接口 -> 实现 -> 应用
- 类型定义独立于实现
- 工厂函数避免直接依赖具体实现

**章节来源**
- [repository.ts:1-212](file://apps/server/src/db/repository.ts#L1-L212)
- [mysql-repository.ts:1-10](file://apps/server/src/db/mysql-repository.ts#L1-L10)
- [memory-repository.ts:1-28](file://apps/server/src/db/memory-repository.ts#L1-L28)

## 性能考虑

### MySQLRepository 性能优化

**查询性能优化**
- 使用连接池减少连接开销
- 批量查询减少网络往返
- 合理的索引设计提升查询速度
- 预编译语句防止 SQL 注入同时提升性能
- **新增** 用户级缓存机制，30秒TTL

**内存使用优化**
- 分页查询避免大量数据传输
- 按需加载关联数据
- 及时释放数据库连接
- **新增** 缓存失效策略，支持增量更新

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
- 用户分类统计缓存：30秒TTL
- 学习统计数据缓存：30秒TTL
- 缓存键命名空间隔离
- 支持手动失效和自动清理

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
- **新增** 缓存命中率监控

### 错误处理机制

**标准化错误格式**
- 参数验证错误：400 Bad Request
- 业务逻辑错误：400 Bad Request  
- 重复提交错误：409 Conflict
- 服务器内部错误：500 Internal Server Error

**章节来源**
- [app.ts:117](file://apps/server/src/app.ts#L117)

## 结论

XiaoQiqiao 学习平台的增强 Repository 模式实现展现了现代 Web 应用的最佳实践：

**设计优势**
- **模块化架构**：功能按领域划分到专门的仓库接口，提升内聚性
- **完美的分层架构**：实现关注点分离，支持接口隔离原则
- **强大的接口抽象**：支持多种数据存储策略
- **优秀的测试支持**：便于单元测试和集成测试
- **灵活的依赖注入**：支持环境切换和模块化部署

**技术亮点**
- **专门仓库设计**：用户、题目、练习、考试等领域的专用接口
- **双重实现策略**：MySQL + 内存存储，满足不同场景需求
- **完整的 CRUD 操作**：覆盖所有核心业务功能
- **智能缓存机制**：提升查询性能和用户体验
- **安全的错误处理**：标准化的错误格式和处理机制

**扩展性考虑**
- **易于添加新的数据存储实现**：接口设计支持新存储策略
- **支持水平扩展和集群部署**：缓存和连接池优化
- **模块化设计便于功能扩展**：专门仓库接口支持功能增量开发

**更新** 新的专门仓库接口设计显著提升了代码的可维护性和可测试性，为学习平台提供了更加稳健可靠的数据访问基础，支持从个人学习到大规模教育机构的多种应用场景。