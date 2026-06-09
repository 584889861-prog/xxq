# AI助手接口

<cite>
**本文引用的文件**
- [apps/server/src/app.ts](file://apps/server/src/app.ts)
- [apps/server/src/config.ts](file://apps/server/src/config.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/db/mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [apps/server/src/db/memory-repository.ts](file://apps/server/src/db/memory-repository.ts)
- [apps/server/src/core/types.ts](file://apps/server/src/core/types.ts)
- [apps/server/src/core/classification.ts](file://apps/server/src/core/classification.ts)
- [apps/server/src/core/question-bank.ts](file://apps/server/src/core/question-bank.ts)
- [apps/server/src/ai/openai-compatible-client.ts](file://apps/server/src/ai/openai-compatible-client.ts)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [data/classified/question-classification.json](file://data/classified/question-classification.json)
</cite>

## 更新摘要
**所做更改**
- 新增AI兼容客户端接口，支持多种记忆辅助类型
- 新增错因分析和学习计划生成功能
- 扩展AI接口文档，包含新的API端点和功能特性
- 更新架构图和数据流图以反映新增功能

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
本文件为"AI助手接口"的完整技术文档，聚焦于智能讲解、相似题目推荐、章节总结、学习建议等AI相关能力的API设计与实现。文档覆盖：
- 接口清单与规范（HTTP方法、URL、请求参数、响应格式、状态码）
- AI服务集成方式与数据处理流程
- 自然语言处理与机器学习模型调用细节
- 实际请求/响应示例与性能优化方案
- 面向AI集成与API使用者的实践指南

**更新** 本次更新新增了AI兼容客户端接口，支持多种记忆辅助类型（口诀、类比、速记法、知识点总结、考前小抄），以及错因分析和学习计划生成功能。

## 项目结构
后端基于Express框架，采用分层架构：
- 路由层：在应用入口集中注册各API路由，包含鉴权中间件与参数校验
- 业务层：通过Repository接口抽象数据访问，MySQL与内存两种实现
- 核心算法层：题库归一化、章节与知识点分类、难度推断、相似题生成等
- AI服务层：新增OpenAI兼容客户端，支持多种记忆辅助和分析功能
- 前端：Web端通过统一的apiRequest封装发起请求

```mermaid
graph TB
subgraph "前端"
Web["Web客户端<br/>apps/web/src/api/client.ts"]
end
subgraph "后端"
App["应用入口<br/>apps/server/src/app.ts"]
Repo["Repository接口<br/>apps/server/src/db/repository.ts"]
MySQLRepo["MySQL实现<br/>apps/server/src/db/mysql-repository.ts"]
MemRepo["内存实现<br/>apps/server/src/db/memory-repository.ts"]
Types["类型定义<br/>apps/server/src/core/types.ts"]
Classify["章节/知识点分类<br/>apps/server/src/core/classification.ts"]
Bank["题库归一化<br/>apps/server/src/core/question-bank.ts"]
Cfg["配置加载<br/>apps/server/src/config.ts"]
AI["AI兼容客户端<br/>apps/server/src/ai/openai-compatible-client.ts"]
end
Web --> App
App --> Repo
Repo --> MySQLRepo
Repo --> MemRepo
App --> Types
App --> Classify
App --> Bank
App --> Cfg
App --> AI
```

**图表来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/core/types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [apps/server/src/core/classification.ts:1-288](file://apps/server/src/core/classification.ts#L1-L288)
- [apps/server/src/core/question-bank.ts:1-341](file://apps/server/src/core/question-bank.ts#L1-L341)
- [apps/server/src/config.ts:1-111](file://apps/server/src/config.ts#L1-L111)
- [apps/server/src/ai/openai-compatible-client.ts:1-336](file://apps/server/src/ai/openai-compatible-client.ts#L1-L336)

**章节来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/config.ts:37-56](file://apps/server/src/config.ts#L37-L56)

## 核心组件
- 应用入口与路由注册：集中定义鉴权中间件、参数Schema校验、错误处理以及所有API路由
- Repository接口与实现：抽象数据访问，支持MySQL与内存两种实现，便于测试与迁移
- 核心类型与题库：定义问题、选项、图片、交互等数据结构，提供题库归一化与HTML净化
- 分类与难度推断：基于规则的章节/知识点分类、标签生成、难度推断与置信度计算
- AI兼容客户端：新增OpenAI兼容接口，支持多种记忆辅助类型和分析功能
- 前端API封装：统一fetch封装，自动携带cookie与JSON头

**更新** 新增AI兼容客户端组件，提供多种记忆辅助类型和分析功能。

**章节来源**
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/core/types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)
- [apps/server/src/core/question-bank.ts:111-134](file://apps/server/src/core/question-bank.ts#L111-L134)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)
- [apps/server/src/ai/openai-compatible-client.ts:73-197](file://apps/server/src/ai/openai-compatible-client.ts#L73-L197)

## 架构总览
AI助手能力在后端以本地规则与预分类数据为基础，提供如下接口：
- 智能讲解：基于题目文本与解析生成讲解内容
- 相似题目推荐：根据知识点生成类似题
- 章节总结：按章节聚合知识点并给出学习建议
- 学习建议：结合计划与答题状态生成当日任务建议
- 记忆辅助：支持口诀、类比、速记法、知识点总结、考前小抄等多种记忆技巧
- 错因分析：基于答题统计和错题样本分析学习问题
- 学习计划：根据个人情况生成个性化的学习计划

```mermaid
sequenceDiagram
participant Client as "客户端"
participant App as "应用入口(app.ts)"
participant Repo as "Repository(mysql/memory)"
participant AI as "AI兼容客户端"
participant Classify as "分类(classification.ts)"
participant Types as "类型(types.ts)"
Client->>App : POST /api/ai/explain
App->>App : 参数校验(AI_QUESTION_SCHEMA)
App->>Repo : 获取题目(getQuestion)
Repo-->>App : StudyQuestion
App->>App : 构建本地讲解(buildLocalExplanation)
App-->>Client : {content}
Client->>App : POST /api/ai/memory
App->>App : 参数校验(AI_MEMORY_SCHEMA)
App->>Repo : 获取题目(getQuestion)
Repo-->>App : StudyQuestion
App->>AI : createMemoryAid(question, kind)
AI-->>App : 记忆辅助内容
App-->>Client : {content}
Client->>App : POST /api/ai/mistakes
App->>Repo : 获取统计(getStats) + 错题(searchQuestions)
Repo-->>App : StudyStats + StudyQuestion[]
App->>AI : analyzeMistakes(input)
AI-->>App : 错因分析结果
App-->>Client : {content}
Client->>App : POST /api/ai/study-plan
App->>Repo : 获取统计(getStats) + 今日任务(getTodayStudyTask)
Repo-->>App : StudyStats + TodayStudyTask
App->>AI : generateStudyPlan(input)
AI-->>App : 学习计划内容
App-->>Client : {content}
```

**图表来源**
- [apps/server/src/app.ts:488-566](file://apps/server/src/app.ts#L488-L566)
- [apps/server/src/db/repository.ts:195-196](file://apps/server/src/db/repository.ts#L195-L196)
- [apps/server/src/ai/openai-compatible-client.ts:140-195](file://apps/server/src/ai/openai-compatible-client.ts#L140-L195)
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)
- [apps/server/src/core/types.ts:70-83](file://apps/server/src/core/types.ts#L70-L83)

## 详细组件分析

### 智能讲解接口
- 方法与路径
  - POST /api/ai/explain
- 请求参数
  - JSON体：questionId（正整数）、prompt（可选字符串）
- 响应
  - 成功：{ content: string }
  - 失败：{ message: string }（404表示题目不存在；400/Zod错误；500服务器错误）
- 数据处理流程
  - 校验请求体
  - 通过Repository获取StudyQuestion
  - 使用buildLocalExplanation拼装讲解内容（包含考点、章节、参考答案、解析）
- 性能与扩展
  - 当前为纯本地逻辑，无外部模型调用
  - 可在buildLocalExplanation中接入外部NLP服务，返回结构化讲解与知识点标注

**章节来源**
- [apps/server/src/app.ts:424-436](file://apps/server/src/app.ts#L424-L436)
- [apps/server/src/app.ts:628-638](file://apps/server/src/app.ts#L628-L638)

### 相似题目推荐接口
- 方法与路径
  - POST /api/ai/similar
- 请求参数
  - JSON体：questionId（正整数）
- 响应
  - 成功：{ question: { question, type, options, referenceAnswer, explanation } }
  - 失败：{ message: string }（404/400/500）
- 数据处理流程
  - 校验请求体
  - 获取StudyQuestion
  - 使用buildSimilarQuestion生成类似题（基于知识点与题型）
- 扩展建议
  - 可引入嵌入相似度计算或检索向量库，提升推荐质量

**章节来源**
- [apps/server/src/app.ts:438-450](file://apps/server/src/app.ts#L438-L450)
- [apps/server/src/app.ts:640-650](file://apps/server/src/app.ts#L640-L650)

### 章节总结接口
- 方法与路径
  - POST /api/ai/summary
- 请求参数
  - JSON体：chapter（章节名称，非空）
- 响应
  - 成功：{ content: string }
  - 失败：{ message: string }（400/500）
- 数据处理流程
  - 校验请求体
  - 通过Repository按章节搜索题目（limit=20）
  - 使用buildChapterSummary生成章节总结（提取前8个知识点并给出学习建议）
- 扩展建议
  - 可结合用户答题状态动态调整建议（如高频题、错题优先）

**章节来源**
- [apps/server/src/app.ts:452-464](file://apps/server/src/app.ts#L452-L464)
- [apps/server/src/app.ts:652-655](file://apps/server/src/app.ts#L652-L655)

### 学习建议接口
- 方法与路径
  - GET /api/study-plan/today
- 请求参数
  - 无
- 响应
  - 成功：{ task: { dailyQuestionGoal, remainingDays, todayDueCount, unattemptedCount, phases, summary } }
  - 失败：{ message: string }（401/400/500）
- 数据处理流程
  - 鉴权后从Repository获取StudyPlan并统计今日待复习与未做题数量，返回阶段与摘要
- 扩展建议
  - 可结合AI生成个性化学习路径与提醒策略

**章节来源**
- [apps/server/src/app.ts:362-369](file://apps/server/src/app.ts#L362-L369)
- [apps/server/src/db/mysql-repository.ts:533-560](file://apps/server/src/db/mysql-repository.ts#L533-L560)
- [apps/server/src/db/memory-repository.ts:417-437](file://apps/server/src/db/memory-repository.ts#L417-L437)

### 记忆辅助接口
- 方法与路径
  - POST /api/ai/memory
- 请求参数
  - JSON体：questionId（正整数）、kind（记忆辅助类型枚举）
- 响应
  - 成功：{ content: string }
  - 失败：{ message: string }（404/400/500）
- 支持的记忆辅助类型
  - mnemonic：记忆口诀
  - analogy：类比解释
  - speed：速记法
  - knowledgeSummary：知识点总结
  - cheatSheet：考前小抄
- 数据处理流程
  - 校验请求体
  - 获取StudyQuestion
  - 优先调用AI兼容客户端生成内容，失败时回退到本地生成逻辑
- 扩展建议
  - 可根据用户学习风格和题目特点智能选择最适合的记忆方法

**新增** 这是本次更新新增的功能，提供多种记忆辅助工具。

**章节来源**
- [apps/server/src/app.ts:488-505](file://apps/server/src/app.ts#L488-L505)
- [apps/server/src/app.ts:657-685](file://apps/server/src/app.ts#L657-L685)
- [apps/server/src/ai/openai-compatible-client.ts:140-160](file://apps/server/src/ai/openai-compatible-client.ts#L140-L160)

### 错因分析接口
- 方法与路径
  - POST /api/ai/mistakes
- 请求参数
  - 无（自动获取用户统计数据）
- 响应
  - 成功：{ content: string }
  - 失败：{ message: string }（401/400/500）
- 数据处理流程
  - 鉴权后获取用户答题统计和错题样本
  - 分析错题类型分布和薄弱知识点
  - 生成针对性的训练建议和专项训练需求
- 扩展建议
  - 可结合AI模型深度分析学习模式和认知偏差

**新增** 这是本次更新新增的功能，提供智能化的错题分析能力。

**章节来源**
- [apps/server/src/app.ts:526-542](file://apps/server/src/app.ts#L526-L542)
- [apps/server/src/app.ts:687-708](file://apps/server/src/app.ts#L687-L708)
- [apps/server/src/db/mysql-repository.ts:469-500](file://apps/server/src/db/mysql-repository.ts#L469-L500)

### 学习计划生成接口
- 方法与路径
  - POST /api/ai/study-plan
- 请求参数
  - JSON体：remainingDays（剩余天数）、dailyHours（每日学习小时数）、totalQuestions（总题数）、targetScore（目标分数）
- 响应
  - 成功：{ content: string }
  - 失败：{ message: string }（401/400/500）
- 数据处理流程
  - 鉴权后获取用户统计数据和今日学习任务
  - 结合用户当前水平和目标制定个性化学习计划
  - 生成每日任务、每周目标、模拟考试安排等
- 扩展建议
  - 可集成更多学习策略和自适应调整机制

**新增** 这是本次更新新增的功能，提供智能化的学习计划制定能力。

**章节来源**
- [apps/server/src/app.ts:544-566](file://apps/server/src/app.ts#L544-L566)
- [apps/server/src/app.ts:710-723](file://apps/server/src/app.ts#L710-L723)
- [apps/server/src/db/mysql-repository.ts:534-561](file://apps/server/src/db/mysql-repository.ts#L534-L561)

### 鉴权与错误处理
- 鉴权中间件
  - requireAuth：校验session中的userId与用户有效性
- 错误处理
  - Zod校验错误：400 + issues
  - 冲突错误：409
  - 其他错误：400
  - 未捕获：500

**章节来源**
- [apps/server/src/app.ts:573-594](file://apps/server/src/app.ts#L573-L594)
- [apps/server/src/app.ts:740-758](file://apps/server/src/app.ts#L740-L758)

### 数据模型与类型
- StudyQuestion：包含题干、选项、参考答案、解析、图片、章节、知识点、难度、标签、状态等
- QuestionClassification：章节、知识点、标签、难度、置信度等
- Repository接口：定义所有持久化操作契约
- MemoryAidKind：记忆辅助类型枚举
- StudyStats：学习统计数据接口

```mermaid
classDiagram
class StudyQuestion {
+number id
+number questionNumber
+string type
+string question
+string questionHtml
+QuestionOption[] options
+string referenceAnswer
+string answerText
+string answerHtml
+string explanation
+string explanationHtml
+string answerConstraint
+QuestionImage[] images
+string chapter
+string knowledgePoint
+string difficulty
+string source
+string[] tags
+QuestionState state
}
class QuestionClassification {
+number questionNumber
+string chapter
+string knowledgePoint
+string[] tags
+string difficulty
+string[] matchedTerms
+string sourceField
+string secondaryChapter
+number confidence
}
class QuestionState {
+number questionId
+boolean isFavorite
+boolean isImportant
+string mastery
+number reviewLevel
+string nextReviewAt
+number wrongCount
+number correctCount
+number answeredCount
+string lastAnsweredAt
}
class StudyStats {
+number totalAnswered
+number correctRate
+number wrongCount
+number favoriteCount
+number todayAnswered
+number averageElapsedSeconds
+ChapterAccuracy[] chapterAccuracy
+WeakKnowledgePoint[] weakKnowledgePoints
+ExamTrend[] examTrend
+number streakDays
+number progressPercent
}
StudyQuestion --> QuestionState : "包含"
StudyQuestion --> QuestionClassification : "来源于分类"
```

**图表来源**
- [apps/server/src/core/types.ts:70-83](file://apps/server/src/core/types.ts#L70-L83)
- [apps/server/src/core/types.ts:105-115](file://apps/server/src/core/types.ts#L105-L115)
- [apps/server/src/db/repository.ts:22-43](file://apps/server/src/db/repository.ts#L22-L43)
- [apps/server/src/db/mysql-repository.ts:469-500](file://apps/server/src/db/mysql-repository.ts#L469-L500)

**章节来源**
- [apps/server/src/core/types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)

### 分类与难度推断
- 规则驱动的章节匹配与知识点抽取
- 基于题型、关键词、解释字段与约束条件推断难度
- 生成标签（高频、重点、易错）与置信度

**章节来源**
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)
- [apps/server/src/core/classification.ts:232-246](file://apps/server/src/core/classification.ts#L232-L246)

### 题库归一化与HTML净化
- 统一图片字段与公共路径
- HTML净化与图片回写
- 提取参考答案与答案约束

**章节来源**
- [apps/server/src/core/question-bank.ts:74-94](file://apps/server/src/core/question-bank.ts#L74-L94)
- [apps/server/src/core/question-bank.ts:188-227](file://apps/server/src/core/question-bank.ts#L188-L227)
- [apps/server/src/core/question-bank.ts:274-287](file://apps/server/src/core/question-bank.ts#L274-L287)

### AI兼容客户端
- OpenAI兼容接口：支持标准的/chat/completions API
- 多种记忆辅助类型：口诀、类比、速记法、知识点总结、考前小抄
- 错因分析：基于答题统计和错题样本的智能分析
- 学习计划：个性化的学习路径规划
- 错误处理：优雅的降级机制，支持本地回退

**新增** 这是本次更新的核心组件，提供了完整的AI服务集成能力。

**章节来源**
- [apps/server/src/ai/openai-compatible-client.ts:73-197](file://apps/server/src/ai/openai-compatible-client.ts#L73-L197)
- [apps/server/src/ai/openai-compatible-client.ts:28-35](file://apps/server/src/ai/openai-compatible-client.ts#L28-L35)
- [apps/server/src/ai/openai-compatible-client.ts:57-63](file://apps/server/src/ai/openai-compatible-client.ts#L57-L63)

## 依赖关系分析
- 路由到Repository：所有AI接口均通过Repository读取StudyQuestion
- Repository到核心模块：分类与题库归一化用于生成StudyQuestion
- AI兼容客户端：独立于路由层，通过runAiAssistant函数统一管理
- 前端到后端：统一apiRequest封装，自动携带cookie与JSON头

```mermaid
graph LR
App["app.ts"] --> Repo["repository.ts"]
Repo --> MySQLRepo["mysql-repository.ts"]
Repo --> MemRepo["memory-repository.ts"]
App --> Types["types.ts"]
App --> Classify["classification.ts"]
App --> Bank["question-bank.ts"]
App --> AI["openai-compatible-client.ts"]
Web["web client.ts"] --> App
AI --> Config["config.ts"]
```

**图表来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/db/memory-repository.ts:50-62](file://apps/server/src/db/memory-repository.ts#L50-L62)
- [apps/server/src/core/types.ts:1-116](file://apps/server/src/core/types.ts#L1-L116)
- [apps/server/src/core/classification.ts:1-288](file://apps/server/src/core/classification.ts#L1-L288)
- [apps/server/src/core/question-bank.ts:1-341](file://apps/server/src/core/question-bank.ts#L1-L341)
- [apps/server/src/ai/openai-compatible-client.ts:1-336](file://apps/server/src/ai/openai-compatible-client.ts#L1-L336)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

**章节来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)

## 性能考量
- 本地规则与预分类：无需外部模型调用，延迟低、吞吐高
- 查询限制：章节总结接口限制返回题目数量（limit=20），避免大范围扫描
- 缓存建议：可将分类结果与常用讲解内容缓存至Redis，减少重复计算
- 并发与连接池：MySQL实现使用连接池，合理设置并发与超时
- 前端批处理：批量请求相似题或章节总结时合并请求，减少往返
- AI服务降级：AI兼容客户端提供优雅降级，确保在网络异常时仍能提供基础功能
- 请求超时控制：AI请求设置合理的超时时间，避免阻塞主线程

**更新** 新增AI服务降级和超时控制等性能优化措施。

## 故障排查指南
- 401 未授权
  - 检查是否登录、session是否有效
- 404 题目不存在
  - 确认questionId是否正确
- 400 请求参数不合法
  - 检查请求体字段类型与长度限制
- 500 服务器内部错误
  - 查看后端日志定位异常
- AI服务错误
  - 检查AI配置（baseUrl、apiKey、model）
  - 确认网络连接和API可用性
  - 查看AI兼容客户端的错误日志

**更新** 新增AI服务相关的故障排查指导。

**章节来源**
- [apps/server/src/app.ts:573-594](file://apps/server/src/app.ts#L573-L594)
- [apps/server/src/app.ts:740-758](file://apps/server/src/app.ts#L740-L758)
- [apps/server/src/ai/openai-compatible-client.ts:199-229](file://apps/server/src/ai/openai-compatible-client.ts#L199-L229)

## 结论
本AI助手接口以本地规则与预分类数据为核心，提供稳定、低延迟的智能讲解、相似题推荐、章节总结与学习建议能力。新增的AI兼容客户端进一步增强了功能，支持多种记忆辅助类型、错因分析和学习计划生成功能。建议在保持现有架构的基础上，逐步引入外部NLP与向量检索能力，以进一步提升讲解质量与推荐精度，并配合缓存与连接池优化实现更好的性能表现。

**更新** 本次更新显著扩展了AI助手的功能范围，新增的记忆辅助、错因分析和学习计划生成功能为用户提供了更全面的学习支持。

## 附录

### 接口一览表
- 智能讲解
  - 方法：POST
  - 路径：/api/ai/explain
  - 请求体：{ questionId: number, prompt?: string }
  - 响应：{ content: string }
  - 状态码：200/404/400/500
- 相似题目推荐
  - 方法：POST
  - 路径：/api/ai/similar
  - 请求体：{ questionId: number }
  - 响应：{ question: { question, type, options, referenceAnswer, explanation } }
  - 状态码：200/404/400/500
- 章节总结
  - 方法：POST
  - 路径：/api/ai/summary
  - 请求体：{ chapter: string }
  - 响应：{ content: string }
  - 状态码：200/400/500
- 学习建议（当日任务）
  - 方法：GET
  - 路径：/api/study-plan/today
  - 请求体：无
  - 响应：{ task: TodayStudyTask }
  - 状态码：200/401/400/500
- 记忆辅助
  - 方法：POST
  - 路径：/api/ai/memory
  - 请求体：{ questionId: number, kind: 'mnemonic' | 'analogy' | 'speed' | 'knowledgeSummary' | 'cheatSheet' }
  - 响应：{ content: string }
  - 状态码：200/404/400/500
- 错因分析
  - 方法：POST
  - 路径：/api/ai/mistakes
  - 请求体：无
  - 响应：{ content: string }
  - 状态码：200/401/400/500
- 学习计划生成
  - 方法：POST
  - 路径：/api/ai/study-plan
  - 请求体：{ remainingDays: number, dailyHours: number, totalQuestions: number, targetScore: number }
  - 响应：{ content: string }
  - 状态码：200/401/400/500

**更新** 新增三个接口：记忆辅助、错因分析、学习计划生成。

**章节来源**
- [apps/server/src/app.ts:424-464](file://apps/server/src/app.ts#L424-L464)
- [apps/server/src/app.ts:362-369](file://apps/server/src/app.ts#L362-L369)
- [apps/server/src/app.ts:488-566](file://apps/server/src/app.ts#L488-L566)

### 请求/响应示例（路径引用）
- 智能讲解
  - 请求：POST /api/ai/explain
  - 示例请求体：{ "questionId": 123, "prompt": "请详细解释这道题的解题思路" }
  - 示例响应：{ "content": "本题考点：...。章节：...。参考答案：...。讲解：..." }
- 相似题目推荐
  - 请求：POST /api/ai/similar
  - 示例请求体：{ "questionId": 123 }
  - 示例响应：{ "question": { "question": "...", "type": "单选", "options": [...], "referenceAnswer": "A", "explanation": "围绕...复习..." } }
- 章节总结
  - 请求：POST /api/ai/summary
  - 示例请求体：{ "chapter": "VPN 与密码学隧道" }
  - 示例响应：{ "content": "VPN 与密码学隧道 知识点总结：重点关注 IPSec、隧道、SA、IKE、证书、CA、加密、传输模式、SSL VPN、AH、ESP、NAT-T、DSVPN、L2TP、GRE、PKI、证书、CA、加密、隧道、传输模式。建议先刷未做题，再复刷错题和高频题，最后用模拟考试检验掌握情况。" }
- 学习建议
  - 请求：GET /api/study-plan/today
  - 示例响应：{ "task": { "dailyQuestionGoal": 60, "remainingDays": 30, "todayDueCount": 12, "unattemptedCount": 25, "phases": ["第一轮完成未做题","第二轮复刷错题和模糊题","最后阶段模拟考试和高频题"], "summary": "距离考试 30 天，今日建议刷 60 题，待复习 12 题。" } }
- 记忆辅助
  - 请求：POST /api/ai/memory
  - 示例请求体：{ "questionId": 123, "kind": "mnemonic" }
  - 示例响应：{ "content": "口诀：定义场景先对齐，默认边界再排雷。用法：看到...，先问"它解决什么问题"，再核对参考答案 A。" }
- 错因分析
  - 请求：POST /api/ai/mistakes
  - 示例响应：{ "content": "错因判断：你多选题失分更集中，建议开启"多选专项训练"，重点练漏选和干扰项排除。薄弱知识点：...，错 5 次，已做 20 次。总体表现：累计答题 150，正确率 78%，错题 12 道。训练建议：先复盘错题解析，再做 10-20 道同题型专项。" }
- 学习计划生成
  - 请求：POST /api/ai/study-plan
  - 示例请求体：{ "remainingDays": 30, "dailyHours": 2, "totalQuestions": 1000, "targetScore": 80 }
  - 示例响应：{ "content": "每日任务：每天 2 小时，完成新题 40 道、错题/复习题 24 道，结束前用 10 分钟记录错因。每周目标：每周至少完成 216 道题，把正确率稳定推到 80% 附近。模拟考试安排：未来 30 天安排 4 次模拟考试，最后 3 天只做复盘和高频题。" }

**更新** 新增三个接口的请求响应示例。

**章节来源**
- [apps/server/src/app.ts:424-464](file://apps/server/src/app.ts#L424-L464)
- [apps/server/src/app.ts:526-566](file://apps/server/src/app.ts#L526-L566)
- [apps/server/src/app.ts:628-723](file://apps/server/src/app.ts#L628-L723)
- [apps/server/src/db/mysql-repository.ts:533-560](file://apps/server/src/db/mysql-repository.ts#L533-L560)
- [apps/server/src/db/memory-repository.ts:417-437](file://apps/server/src/db/memory-repository.ts#L417-L437)

### AI服务集成与数据处理流程（扩展建议）
- NLP模型集成
  - 在buildLocalExplanation中接入外部模型（如对话式讲解、知识点标注）
  - 在buildSimilarQuestion中引入向量检索或语义相似度计算
  - 在createMemoryAid中支持多种记忆辅助类型的AI生成
- 数据处理
  - 使用question-classification.json作为预分类数据源，结合Repository进行查询
  - 对HTML进行净化与图片回写，确保前端渲染一致
  - AI兼容客户端提供统一的错误处理和降级机制
- 性能优化
  - 引入Redis缓存常见讲解与相似题
  - 合理设置MySQL连接池与查询索引
  - 前端批量请求与防抖
  - AI请求超时控制和重试机制

**更新** 新增AI兼容客户端的集成方案和性能优化建议。

**章节来源**
- [apps/server/src/app.ts:424-464](file://apps/server/src/app.ts#L424-L464)
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)
- [apps/server/src/core/question-bank.ts:188-227](file://apps/server/src/core/question-bank.ts#L188-L227)
- [apps/server/src/ai/openai-compatible-client.ts:73-197](file://apps/server/src/ai/openai-compatible-client.ts#L73-L197)
- [apps/server/src/config.ts:96-110](file://apps/server/src/config.ts#L96-L110)
- [data/classified/question-classification.json:1-800](file://data/classified/question-classification.json#L1-L800)