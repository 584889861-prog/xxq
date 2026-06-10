# AI 辅助学习

<cite>
**本文引用的文件**
- [apps/server/src/app.ts](file://apps/server/src/app.ts)
- [apps/server/src/config.ts](file://apps/server/src/config.ts)
- [apps/server/src/index.ts](file://apps/server/src/index.ts)
- [apps/server/src/ai/openai-compatible-client.ts](file://apps/server/src/ai/openai-compatible-client.ts)
- [apps/server/src/ai/prompt-security.ts](file://apps/server/src/ai/prompt-security.ts)
- [apps/server/src/core/types.ts](file://apps/server/src/core/types.ts)
- [apps/server/src/core/classification.ts](file://apps/server/src/core/classification.ts)
- [apps/server/src/core/question-bank.ts](file://apps/server/src/core/question-bank.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/db/mysql-repository.ts](file://apps/server/src/db/mysql-repository.ts)
- [apps/server/src/db/schema.sql](file://apps/server/src/db/schema.sql)
- [apps/server/src/scripts/generate-classification.ts](file://apps/server/src/scripts/generate-classification.ts)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/web/src/constants.ts](file://apps/web/src/constants.ts)
- [apps/web/src/App.tsx](file://apps/web/src/App.tsx)
- [apps/server/package.json](file://apps/server/package.json)
- [packages/shared/src/index.ts](file://packages/shared/src/index.ts)
- [data/classified/question-classification.json](file://data/classified/question-classification.json)
</cite>

## 更新摘要
**所做更改**
- 新增提示净化与安全约束机制，防止提示词注入攻击
- 扩展内存辅助类型支持，新增类比解释和速记法两种类型
- 增强 AI 客户端的安全性与稳定性，包括输入长度限制和模式检测
- 优化变体种子参数支持，提升相似题目生成的可控性
- 完善前端 AI 工具集成，支持更多记忆口诀类型

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [依赖关系分析](#依赖关系分析)
7. [性能考虑](#性能考虑)
8. [故障排查指南](#故障排查指南)
9. [结论](#结论)
10. [附录](#附录)

## 简介
本文件面向 XiaoQiqiao 学习平台的 AI 辅助学习功能，系统性阐述以下能力的设计与实现：
- 智能讲解：基于本地题库与结构化元数据，生成面向知识点与章节的讲解摘要
- 相似题目推荐：以题干关键词与知识点为核心，构造语义近似的题目，支持变体种子参数
- 章节总结：按章节聚合知识点，给出复习建议与优先级提示
- 记忆口诀生成：提供多种记忆技巧，包括口诀、类比、速记法等，支持七种记忆类型
- 错因分析：基于用户作答统计和错题样本，提供针对性训练建议
- 学习计划生成：根据用户学习目标和进度，制定个性化备考计划
- 知识图谱应用：通过章节规则、知识点抽取与标签体系，构建题目的语义拓扑
- 个性化推荐与学习建议：结合用户作答状态与弱项，动态调整练习模式与目标
- 智能答疑：在现有接口基础上，可扩展接入外部大模型 API 实现问答增强
- AI 配置管理：支持环境变量配置和运行时切换，提供灵活的服务集成方案
- 性能优化与成本控制：缓存策略、查询索引与批处理
- 调试工具与效果评估：分类覆盖率校验、统计指标与前端 API 客户端

## 项目结构
后端采用 Express + MySQL，核心模块包括：
- 应用入口与路由：统一暴露 /api/... 接口，含认证、练习、答题、统计、AI 辅助等功能
- AI 客户端：OpenAI 兼容客户端，支持多种 AI 服务提供商
- 提示安全：内置提示净化与安全约束机制，防止提示词注入攻击
- 数据层：MySQL 关系型存储，提供用户、题目、章节、知识点、作答记录等表
- 核心逻辑：题库加载与归一化、分类与难度推断、评分与状态更新
- 脚本：生成分类文件、导入题库

```mermaid
graph TB
subgraph "Web 前端"
FE["apps/web/src/api/client.ts"]
CONST["apps/web/src/constants.ts"]
APPTSX["apps/web/src/App.tsx"]
END
subgraph "Server 后端"
APP["apps/server/src/app.ts"]
CFG["apps/server/src/config.ts"]
IDX["apps/server/src/index.ts"]
AI["apps/server/src/ai/openai-compatible-client.ts"]
SEC["apps/server/src/ai/prompt-security.ts"]
REPO_IF["apps/server/src/db/repository.ts"]
MYSQL_REPO["apps/server/src/db/mysql-repository.ts"]
TYPES["apps/server/src/core/types.ts"]
CLASS["apps/server/src/core/classification.ts"]
QBANK["apps/server/src/core/question-bank.ts"]
SCHEMA["apps/server/src/db/schema.sql"]
SCRIPT["apps/server/src/scripts/generate-classification.ts"]
END
subgraph "数据"
DB["MySQL 表: users, questions, chapters, knowledge_points, study_plans, ..."]
CLASS_JSON["data/classified/question-classification.json"]
END
FE --> APP
CONST --> FE
APPTXS --> FE
APP --> AI
APP --> SEC
APP --> REPO_IF
REPO_IF --> MYSQL_REPO
MYSQL_REPO --> DB
APP --> TYPES
APP --> CLASS
APP --> QBANK
SCRIPT --> CLASS
CLASS --> CLASS_JSON
CFG --> APP
IDX --> CFG
IDX --> AI
SCHEMA --> DB
```

**图表来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/config.ts:37-111](file://apps/server/src/config.ts#L37-L111)
- [apps/server/src/index.ts:1-19](file://apps/server/src/index.ts#L1-L19)
- [apps/server/src/ai/openai-compatible-client.ts:73-197](file://apps/server/src/ai/openai-compatible-client.ts#L73-L197)
- [apps/server/src/ai/prompt-security.ts:1-32](file://apps/server/src/ai/prompt-security.ts#L1-L32)

**章节来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/db/schema.sql:158-165](file://apps/server/src/db/schema.sql#L158-L165)

## 核心组件
- 应用与路由
  - 提供 /api/ai/explain、/api/ai/similar、/api/ai/summary、/api/ai/memory、/api/ai/mistakes、/api/ai/study-plan 六个 AI 相关接口，均需登录态
  - 内置 Zod 参数校验，确保输入规范
  - 支持 AI 助手与本地回退机制
- OpenAI 兼容客户端
  - 提供统一的 StudyAiAssistant 接口
  - 支持记忆口诀、错因分析、学习计划生成等高级功能
  - 支持多种 AI 服务提供商（OpenAI、本地部署等）
  - 实现变体种子参数支持，基于种子生成稳定的相似题目变体
  - 集成温度控制机制，针对不同任务设置合适的生成温度
  - **新增**：内置提示净化与安全约束机制，防止提示词注入攻击
- 提示安全模块
  - **新增**：提供 AI_USER_PROMPT_MAX_LENGTH 常量，限制用户提示长度
  - **新增**：实现控制字符清理、多余空白处理和提示词注入检测
  - **新增**：支持安全提示词验证，防止恶意指令注入
- AI 配置管理
  - 通过环境变量配置 AI 服务参数
  - 支持运行时启用/禁用 AI 功能
- 数据仓库接口
  - 统一抽象 StudyRepository，定义搜索、练习、答题、统计、计划等能力
- MySQL 实现
  - 基于连接池封装 CRUD 与聚合查询，支持按章节、知识点、标签、难度等筛选
- 分类与难度推断
  - 基于章节规则与题干关键词，推断章节、知识点、难度与标签
- 题库加载与归一化
  - 规范化 HTML、图片引用与答案约束，构建标准化题库对象
- 知识图谱
  - 章节集合、知识点与标签构成轻量知识图谱，支撑相似度与推荐

**章节来源**
- [apps/server/src/app.ts:450-566](file://apps/server/src/app.ts#L450-L566)
- [apps/server/src/ai/openai-compatible-client.ts:28-35](file://apps/server/src/ai/openai-compatible-client.ts#L28-L35)
- [apps/server/src/ai/prompt-security.ts:12-31](file://apps/server/src/ai/prompt-security.ts#L12-L31)
- [apps/server/src/config.ts:22-29](file://apps/server/src/config.ts#L22-L29)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)
- [apps/server/src/core/question-bank.ts:53-72](file://apps/server/src/core/question-bank.ts#L53-L72)

## 架构总览
AI 辅助学习由"数据+规则+接口+AI 客户端+安全模块"五部分组成：
- 数据：题库、章节、知识点、用户状态、作答记录、学习计划
- 规则：章节关键词规则、知识点抽取、难度与标签推断
- 接口：讲题、相似题、章节总结、记忆口诀、错因分析、学习计划；可扩展智能答疑
- AI 客户端：OpenAI 兼容接口，支持多种服务提供商
- 安全模块：提示净化与安全约束，防止提示词注入攻击

```mermaid
sequenceDiagram
participant C as "客户端"
participant S as "后端应用(app.ts)"
participant PS as "提示安全(p.prompt-security.ts)"
participant A as "AI 客户端(openai-compatible-client.ts)"
participant R as "仓库(mysql-repository.ts)"
participant D as "数据库(schema.sql)"
C->>S : POST /api/ai/explain {questionId, prompt}
S->>PS : sanitizeAiUserPrompt(prompt)
PS-->>S : 净化后的提示
S->>R : getQuestion(userId, questionId)
R->>D : SELECT ... JOIN chapters/knowledge_points
D-->>R : 题目数据
R-->>S : StudyQuestion
S->>A : explainQuestion(question, sanitizedPrompt)
A->>A : requestModelText(messages, {temperature : 0.2})
A-->>S : 讲解内容
S-->>C : {content}
C->>S : POST /api/ai/similar {questionId, variantSeed?}
S->>PS : sanitizeAiUserPrompt(variantSeed, 80)
PS-->>S : 净化后的种子
S->>R : getQuestion(userId, questionId)
R-->>S : StudyQuestion
S->>A : createSimilarQuestion(question, sanitizedSeed)
A->>A : requestModelText(messages, {temperature : 0.75})
A-->>S : 相似题目
S-->>C : {question}
C->>S : POST /api/ai/memory {questionId, kind}
S->>R : getQuestion(userId, questionId)
R-->>S : StudyQuestion
S->>A : createMemoryAid(question, kind)
A-->>S : 记忆口诀内容
S-->>C : {content}
C->>S : POST /api/ai/mistakes
S->>R : getStats(userId)
S->>R : searchQuestions(scope : wrong, limit : 30)
R->>D : SELECT ... WHERE scope = 'wrong'
D-->>R : 错题列表
R-->>S : stats, wrongQuestions
S->>A : analyzeMistakes(input)
A-->>S : 错因分析
S-->>C : {content}
C->>S : POST /api/ai/study-plan {remainingDays, dailyHours, ...}
S->>R : getStats(userId)
S->>R : getTodayStudyTask(userId)
R->>D : SELECT ... FROM study_plans
D-->>R : 学习计划
R-->>S : stats, todayTask
S->>A : generateStudyPlan(input)
A-->>S : 学习计划
S-->>C : {content}
```

**图表来源**
- [apps/server/src/app.ts:450-566](file://apps/server/src/app.ts#L450-L566)
- [apps/server/src/ai/openai-compatible-client.ts:75-196](file://apps/server/src/ai/openai-compatible-client.ts#L75-L196)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)
- [apps/server/src/db/mysql-repository.ts:502-561](file://apps/server/src/db/mysql-repository.ts#L502-L561)
- [apps/server/src/db/schema.sql:158-165](file://apps/server/src/db/schema.sql#L158-L165)

## 详细组件分析

### 智能讲解（/api/ai/explain）
- 输入：questionId、prompt（可选）
- 流程：根据 questionId 查询题目，调用 AI 助手生成讲解，若 AI 不可用则使用本地回退
- 输出：content 字符串
- 特点：支持自定义讲解提示，完全基于本地题库与结构化元数据，无需外部调用
- **新增**：内置提示净化机制，自动清理控制字符和多余空白，限制提示长度

```mermaid
flowchart TD
Start(["接收请求"]) --> Parse["参数校验(AI_EXPLAIN_SCHEMA)"]
Parse --> Sanitize["提示净化(sanitizeAiUserPrompt)"]
Sanitize --> GetQ["查询题目(getQuestion)"]
GetQ --> Found{"找到题目?"}
Found --> |否| Err["返回 404"]
Found --> |是| RunAI["runAiAssistant(explainQuestion)"]
RunAI --> Fallback{"AI 可用?"}
Fallback --> |是| AI["AI 助手生成讲解<br/>温度: 0.2"]
Fallback --> |否| Local["本地回退(buildLocalExplanation)"]
AI --> Return["返回 content"]
Local --> Return
```

**图表来源**
- [apps/server/src/app.ts:450-467](file://apps/server/src/app.ts#L450-L467)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/app.ts:628-638](file://apps/server/src/app.ts#L628-L638)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)

**章节来源**
- [apps/server/src/app.ts:450-467](file://apps/server/src/app.ts#L450-L467)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/app.ts:628-638](file://apps/server/src/app.ts#L628-L638)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)

### 相似题目推荐（/api/ai/similar）
- 输入：questionId、variantSeed（可选）
- 流程：查询题目，调用 AI 助手生成类似题目，若 AI 不可用则使用本地回退
- 输出：新的题目对象（题干、类型、选项、参考答案、解析）
- 特点：AI 生成 JSON 格式的题目，启发式构造，适配不同题型，提升练习多样性
- **新增**：支持变体种子参数，基于种子生成稳定的相似题目变体
- **新增**：内置提示净化机制，限制种子长度至80字符

```mermaid
flowchart TD
Start(["接收请求"]) --> Parse["参数校验(AI_QUESTION_SCHEMA)<br/>支持 variantSeed"]
Parse --> Sanitize["提示净化(sanitizeAiUserPrompt)<br/>长度限制: 80字符"]
Sanitize --> GetQ["查询题目(getQuestion)"]
GetQ --> Found{"找到题目?"}
Found --> |否| Err["返回 404"]
Found --> |是| RunAI["runAiAssistant(createSimilarQuestion)"]
RunAI --> Fallback{"AI 可用?"}
Fallback --> |是| AI["AI 助手生成题目<br/>温度: 0.75<br/>基于种子生成变体"]
Fallback --> |否| Local["本地回退(buildSimilarQuestion)<br/>基于种子生成变体"]
AI --> Return["返回新题目"]
Local --> Return
```

**图表来源**
- [apps/server/src/app.ts:469-486](file://apps/server/src/app.ts#L469-L486)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/app.ts:640-650](file://apps/server/src/app.ts#L640-L650)
- [apps/server/src/app.ts:676-735](file://apps/server/src/app.ts#L676-L735)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)

**章节来源**
- [apps/server/src/app.ts:469-486](file://apps/server/src/app.ts#L469-L486)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/app.ts:640-650](file://apps/server/src/app.ts#L640-L650)
- [apps/server/src/app.ts:676-735](file://apps/server/src/app.ts#L676-L735)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)

### 章节总结（/api/ai/summary）
- 输入：chapter
- 流程：按章节检索题目（限制数量），调用 AI 助手生成总结，若 AI 不可用则使用本地回退
- 输出：content 字符串
- 特点：聚焦高频与核心知识点，给出阶段性复习建议

```mermaid
flowchart TD
Start(["接收请求"]) --> Parse["参数校验(AI_SUMMARY_SCHEMA)"]
Parse --> Search["按章节检索(searchQuestions)"]
Search --> RunAI["runAiAssistant(summarizeChapter)"]
RunAI --> Fallback{"AI 可用?"}
Fallback --> |是| AI["AI 助手生成总结"]
Fallback --> |否| Local["本地回退(buildChapterSummary)"]
AI --> Return["返回 content"]
Local --> Return
```

**图表来源**
- [apps/server/src/app.ts:507-524](file://apps/server/src/app.ts#L507-L524)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/app.ts:652-655](file://apps/server/src/app.ts#L652-L655)

**章节来源**
- [apps/server/src/app.ts:507-524](file://apps/server/src/app.ts#L507-L524)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/app.ts:652-655](file://apps/server/src/app.ts#L652-L655)

### 记忆口诀生成（/api/ai/memory）
- 输入：questionId、kind（mnemonic、analogy、speed、knowledgeSummary、cheatSheet）
- 流程：查询题目，调用 AI 助手生成指定类型的记忆技巧
- 输出：content 字符串
- 特点：提供多种记忆方法，包括口诀、类比、速记法、知识点总结、考前小抄
- **新增**：支持七种记忆类型，每种类型都有专门的生成策略
- **新增**：内置提示净化机制，确保用户输入的安全性

```mermaid
flowchart TD
Start(["接收请求"]) --> Parse["参数校验(AI_MEMORY_SCHEMA)"]
Parse --> GetQ["查询题目(getQuestion)"]
GetQ --> Found{"找到题目?"}
Found --> |否| Err["返回 404"]
Found --> |是| RunAI["runAiAssistant(createMemoryAid)"]
RunAI --> AI["AI 助手生成记忆口诀<br/>温度: 0.2"]
AI --> Return["返回 content"]
```

**图表来源**
- [apps/server/src/app.ts:488-505](file://apps/server/src/app.ts#L488-L505)
- [apps/server/src/ai/openai-compatible-client.ts:140-160](file://apps/server/src/ai/openai-compatible-client.ts#L140-L160)

**章节来源**
- [apps/server/src/app.ts:488-505](file://apps/server/src/app.ts#L488-L505)
- [apps/server/src/ai/openai-compatible-client.ts:140-160](file://apps/server/src/ai/openai-compatible-client.ts#L140-L160)

### 错因分析（/api/ai/mistakes）
- 输入：无
- 流程：获取用户统计数据和错题样本，调用 AI 助手分析错因
- 输出：content 字符串
- 特点：基于统计和错题样本判断用户主要失分模式，给出可执行训练建议

```mermaid
flowchart TD
Start(["接收请求"]) --> GetStats["getStats(userId)"]
GetStats --> GetWrong["searchQuestions(scope: wrong, limit: 30)"]
GetWrong --> RunAI["runAiAssistant(analyzeMistakes)"]
RunAI --> AI["AI 助手分析错因"]
AI --> Return["返回 content"]
```

**图表来源**
- [apps/server/src/app.ts:526-542](file://apps/server/src/app.ts#L526-L542)
- [apps/server/src/ai/openai-compatible-client.ts:161-180](file://apps/server/src/ai/openai-compatible-client.ts#L161-L180)

**章节来源**
- [apps/server/src/app.ts:526-542](file://apps/server/src/app.ts#L526-L542)
- [apps/server/src/ai/openai-compatible-client.ts:161-180](file://apps/server/src/ai/openai-compatible-client.ts#L161-L180)

### 学习计划生成（/api/ai/study-plan）
- 输入：remainingDays、dailyHours、totalQuestions、targetScore 等
- 流程：获取用户统计数据和今日学习任务，调用 AI 助手生成学习计划
- 输出：content 字符串
- 特点：根据用户学习目标和进度，制定个性化备考计划

```mermaid
flowchart TD
Start(["接收请求"]) --> Parse["参数校验(AI_STUDY_PLAN_SCHEMA)"]
Parse --> GetStats["getStats(userId)"]
GetStats --> GetTask["getTodayStudyTask(userId)"]
GetTask --> RunAI["runAiAssistant(generateStudyPlan)"]
RunAI --> AI["AI 助手生成学习计划"]
AI --> Return["返回 content"]
```

**图表来源**
- [apps/server/src/app.ts:544-566](file://apps/server/src/app.ts#L544-L566)
- [apps/server/src/ai/openai-compatible-client.ts:181-195](file://apps/server/src/ai/openai-compatible-client.ts#L181-L195)

**章节来源**
- [apps/server/src/app.ts:544-566](file://apps/server/src/app.ts#L544-L566)
- [apps/server/src/ai/openai-compatible-client.ts:181-195](file://apps/server/src/ai/openai-compatible-client.ts#L181-L195)

### AI 讲题算法与语义匹配技术
- 章节规则匹配
  - 基于关键词集合与题干/解析/参考答案的组合文本，计算匹配得分，选择最高分章节
  - 若无匹配，默认归入"防火墙基础与安全区域"
- 知识点抽取
  - 从题干中抽取主题词，结合题型动作（流程、场景、配置、默认、易错、匹配）生成"知识点"
  - 对常见术语进行规范化（如 IPSec、NAT-T、URL 过滤等）
- 难度与标签推断
  - 根据题型、图像数量、答案约束、关键词等综合判定难度
  - 标签包括"高频""重点""易错"，并自动标注高频知识点
- 语义匹配
  - 通过关键词匹配与规则打分实现语义近似，用于相似题构造与章节归类

```mermaid
flowchart TD
Q["输入 Question"] --> Text["构建可检索文本(buildSearchableText)"]
Text --> Score["章节规则打分(CHAPTER_RULES)"]
Score --> Select["选择最佳章节"]
Select --> KP["抽取知识点(buildKnowledgePoint)"]
KP --> Diff["推断难度(inferDifficulty)"]
Diff --> Tags["推断标签(inferTags)"]
Tags --> Out["输出分类结果"]
```

**图表来源**
- [apps/server/src/core/classification.ts:144-173](file://apps/server/src/core/classification.ts#L144-L173)
- [apps/server/src/core/classification.ts:175-187](file://apps/server/src/core/classification.ts#L175-L187)
- [apps/server/src/core/classification.ts:189-230](file://apps/server/src/core/classification.ts#L189-L230)
- [apps/server/src/core/classification.ts:232-246](file://apps/server/src/core/classification.ts#L232-L246)
- [apps/server/src/core/classification.ts:248-274](file://apps/server/src/core/classification.ts#L248-L274)

**章节来源**
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)

### 知识图谱应用
- 章节与知识点
  - 章节集合固定，知识点按章节唯一，形成两级树形结构
- 标签体系
  - "高频""重点""易错"等标签作为节点属性，用于筛选与推荐
- 分类文件
  - 生成并持久化的分类 JSON 文件，覆盖全部 910 题，确保覆盖率与一致性

```mermaid
erDiagram
CHAPTERS {
string name PK
}
KNOWLEDGE_POINTS {
bigint id PK
bigint chapter_id FK
string name
}
QUESTIONS {
bigint id PK
bigint chapter_id FK
bigint knowledge_point_id FK
string difficulty
string source_type
}
CHAPTERS ||--o{ KNOWLEDGE_POINTS : "包含"
KNOWLEDGE_POINTS ||--o{ QUESTIONS : "包含"
```

**图表来源**
- [apps/server/src/db/schema.sql:16-55](file://apps/server/src/db/schema.sql#L16-L55)
- [apps/server/src/core/classification.ts:3-18](file://apps/server/src/core/classification.ts#L3-L18)
- [data/classified/question-classification.json:1-100](file://data/classified/question-classification.json#L1-L100)

**章节来源**
- [apps/server/src/db/schema.sql:16-55](file://apps/server/src/db/schema.sql#L16-L55)
- [apps/server/src/core/classification.ts:3-18](file://apps/server/src/core/classification.ts#L3-L18)
- [apps/server/src/scripts/generate-classification.ts:1-13](file://apps/server/src/scripts/generate-classification.ts#L1-L13)
- [data/classified/question-classification.json:1-100](file://data/classified/question-classification.json#L1-L100)

### 个性化推荐与学习建议
- 练习模式
  - 支持顺序、随机、章节、知识点、错题、收藏、未答、高频、到期复习、重复等模式
  - 结合用户状态（收藏、重要、掌握程度、复习等级、下次复习时间）动态筛选
- 学习计划与任务
  - 设置考试日期、每日目标、提醒时间
  - 计算剩余天数、今日待复习数，生成"今日建议刷 X 题，待复习 Y 题"的摘要
- 弱项与趋势
  - 基于作答记录统计章节准确率、弱知识点 Top N、考试趋势

```mermaid
sequenceDiagram
participant C as "客户端"
participant S as "后端应用"
participant R as "仓库"
participant D as "数据库"
C->>S : POST /api/practice/sessions {mode, filters}
S->>R : createPracticeSession(...)
R->>D : INSERT practice_sessions
D-->>R : 返回 sessionId
C->>S : GET /api/practice/sessions/ : id/questions
S->>R : getPracticeQuestions(userId, sessionId)
R->>D : SELECT question_ids
D-->>R : question_ids
R->>R : getQuestionsByIdsForUser(...)
R-->>S : StudyQuestion[]
S-->>C : 题目列表
```

**图表来源**
- [apps/server/src/app.ts:223-252](file://apps/server/src/app.ts#L223-L252)
- [apps/server/src/db/mysql-repository.ts:39-54](file://apps/server/src/db/mysql-repository.ts#L39-L54)
- [apps/server/src/db/mysql-repository.ts:403-405](file://apps/server/src/db/mysql-repository.ts#L403-L405)
- [apps/server/src/db/mysql-repository.ts:627-655](file://apps/server/src/db/mysql-repository.ts#L627-L655)

**章节来源**
- [apps/server/src/app.ts:223-252](file://apps/server/src/app.ts#L223-L252)
- [apps/server/src/db/mysql-repository.ts:212-247](file://apps/server/src/db/mysql-repository.ts#L212-L247)
- [apps/server/src/db/mysql-repository.ts:501-560](file://apps/server/src/db/mysql-repository.ts#L501-L560)

### AI 配置管理
- 环境变量配置
  - 支持 AI_OPENAI_API_KEY、AI_OPENAI_BASE_URL、AI_OPENAI_MODEL 等环境变量
  - 默认超时时间为 45 秒，最大输出 token 为 4096
  - 支持温度控制和响应内容存储配置
- 运行时切换
  - 通过 config.ai 配置决定是否启用 AI 助手
  - 支持多种 AI 服务提供商（OpenAI、本地部署等）
- 安全考虑
  - API 密钥通过环境变量管理
  - 支持响应内容存储控制
  - **新增**：内置提示净化机制，防止提示词注入攻击

```mermaid
flowchart TD
Config["loadConfig()"] --> LoadAI["loadAiConfig()"]
LoadAI --> CheckKey{"AI_OPENAI_API_KEY 存在?"}
CheckKey --> |否| Disabled["返回 undefined"]
CheckKey --> |是| Enabled["返回 AI 配置<br/>包含温度、存储等参数"]
Enabled --> Create["createOpenAiCompatibleAssistant()"]
Disabled --> Create
Create --> App["createApp(aiAssistant)"]
```

**图表来源**
- [apps/server/src/config.ts:37-111](file://apps/server/src/config.ts#L37-L111)
- [apps/server/src/index.ts:6-14](file://apps/server/src/index.ts#L6-L14)

**章节来源**
- [apps/server/src/config.ts:22-29](file://apps/server/src/config.ts#L22-L29)
- [apps/server/src/config.ts:96-110](file://apps/server/src/config.ts#L96-L110)
- [apps/server/src/index.ts:6-14](file://apps/server/src/index.ts#L6-L14)

### 智能答疑（可扩展）
- 当前接口未直接对接外部大模型，但可在此基础上扩展：
  - 在 /api/ai/explain 或新增 /api/ai/chat 中接入第三方 LLM API
  - 将用户问题与上下文（当前题目、知识点、历史作答）拼接后发送
  - 返回流式或非流式回答，前端渲染
- 注意事项
  - 控制上下文长度，避免超出模型上下文窗口
  - 对敏感信息脱敏，仅传递必要字段
  - 增加重试与降级策略，保障稳定性

### 题库加载与归一化
- 加载与校验
  - 读取 JSON，校验总数与题型分布
- 归一化
  - 图片去重与公共路径映射、HTML 清洗与图片补全、答案约束提取、参考答案标准化
- 输出
  - 标准化 Question 对象，便于后续分类与展示

```mermaid
flowchart TD
Load["读取题库(JSON)"] --> Normalize["normalizeQuestion(...)"]
Normalize --> Images["图片归一化(normalizeQuestionImagesForStorage)"]
Images --> Sanitize["HTML 清洗(sanitizeQuestionHtml)"]
Sanitize --> Out["标准化题库"]
```

**图表来源**
- [apps/server/src/core/question-bank.ts:53-72](file://apps/server/src/core/question-bank.ts#L53-L72)
- [apps/server/src/core/question-bank.ts:111-134](file://apps/server/src/core/question-bank.ts#L111-L134)
- [apps/server/src/core/question-bank.ts:229-272](file://apps/server/src/core/question-bank.ts#L229-L272)

**章节来源**
- [apps/server/src/core/question-bank.ts:53-72](file://apps/server/src/core/question-bank.ts#L53-L72)
- [apps/server/src/core/question-bank.ts:111-134](file://apps/server/src/core/question-bank.ts#L111-L134)

### 变体种子参数支持与温度控制机制
- **变体种子参数支持**
  - 在 createSimilarQuestion 接口中新增 variantSeed 参数
  - 基于种子字符串生成稳定的哈希值，确保相同种子产生相同的题目变体
  - 支持用户自定义种子，实现个性化的题目变体生成
  - **新增**：内置提示净化机制，限制种子长度至80字符
- **温度控制机制**
  - 默认温度值：0.2，适用于需要稳定输出的任务（讲解、记忆口诀、章节总结）
  - 相似题目温度值：0.75，提高创造性，生成更多样化的题目变体
  - 通过不同的温度值平衡稳定性和创造性
- **记忆口诀类型扩展**
  - 支持七种记忆类型：mnemonic（口诀）、analogy（类比）、speed（速记法）、knowledgeSummary（知识点总结）、cheatSheet（考前小抄）
  - 每种类型都有专门的生成策略和输出格式
  - **新增**：内置提示净化机制，确保用户输入的安全性

```mermaid
flowchart TD
Seed["接收 variantSeed 参数"] --> Sanitize["提示净化(sanitizeAiUserPrompt)<br/>长度限制: 80字符"]
Sanitize --> Hash["生成哈希值<br/>hashText(seedSource)"]
Hash --> Index["计算变体索引<br/>variantIndex = hashValue % variants.length"]
Index --> Variant["选择变体模板"]
Variant --> Generate["生成相似题目<br/>基于模板和种子"]
Generate --> Temperature["应用温度控制<br/>SIMILAR_QUESTION_TEMPERATURE = 0.75"]
Temperature --> Output["返回相似题目"]
```

**图表来源**
- [apps/server/src/ai/openai-compatible-client.ts:100-124](file://apps/server/src/ai/openai-compatible-client.ts#L100-L124)
- [apps/server/src/app.ts:676-735](file://apps/server/src/app.ts#L676-L735)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)

**章节来源**
- [apps/server/src/ai/openai-compatible-client.ts:100-124](file://apps/server/src/ai/openai-compatible-client.ts#L100-L124)
- [apps/server/src/app.ts:676-735](file://apps/server/src/app.ts#L676-L735)
- [apps/server/src/ai/prompt-security.ts:12-27](file://apps/server/src/ai/prompt-security.ts#L12-L27)

### 提示净化与安全约束机制
- **新增**：内置提示净化模块，提供多层次的安全防护
- **长度限制**：AI_USER_PROMPT_MAX_LENGTH 默认500字符，防止过长输入
- **控制字符清理**：移除ASCII控制字符（U+0000-U+001F、U+007F）
- **多余空白处理**：将多个连续空白字符压缩为单个空格
- **提示词注入检测**：检测并阻止系统提示、越狱、指令注入等恶意模式
- **安全验证**：提供 isSafeAiUserPrompt 函数进行安全检查

```mermaid
flowchart TD
Input["用户输入提示"] --> Normalize["标准化处理<br/>移除控制字符<br/>压缩空白字符<br/>修剪两端"]
Normalize --> LengthCheck["长度检查<br/>不超过500字符"]
LengthCheck --> PatternCheck["模式检测<br/>系统提示词注入<br/>越狱指令<br/>开发者消息"]
PatternCheck --> Safe{"安全验证通过?"}
Safe --> |是| Output["返回净化后提示"]
Safe --> |否| Reject["拒绝请求<br/>返回错误"]
```

**图表来源**
- [apps/server/src/ai/prompt-security.ts:12-31](file://apps/server/src/ai/prompt-security.ts#L12-L31)

**章节来源**
- [apps/server/src/ai/prompt-security.ts:12-31](file://apps/server/src/ai/prompt-security.ts#L12-L31)

## 依赖关系分析
- 应用层依赖仓库接口和 AI 客户端，仓库层依赖 MySQL 实现与核心分类/题库模块
- AI 客户端提供统一接口，支持多种服务提供商
- 分类脚本依赖题库加载与分类模块，生成分类 JSON
- 前端通过统一 API 客户端发起请求，遵循后端接口契约
- **新增**：前端常量文件支持记忆口诀类型的定义
- **新增**：提示安全模块为所有 AI 接口提供统一的安全防护

```mermaid
graph LR
APP["app.ts"] --> AI["openai-compatible-client.ts"]
APP --> SEC["prompt-security.ts"]
APP --> REPO_IF["repository.ts"]
REPO_IF --> MYSQL_REPO["mysql-repository.ts"]
APP --> TYPES["types.ts"]
APP --> CLASS["classification.ts"]
APP --> QBANK["question-bank.ts"]
SCRIPT["generate-classification.ts"] --> CLASS
CLASS --> CLASS_JSON["question-classification.json"]
FE["web client.ts"] --> APP
CONST["web constants.ts"] --> FE
APPTXS["web App.tsx"] --> FE
CFG["config.ts"] --> APP
IDX["index.ts"] --> CFG
IDX --> AI
SEC --> APP
```

**图表来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/ai/openai-compatible-client.ts:73-197](file://apps/server/src/ai/openai-compatible-client.ts#L73-L197)
- [apps/server/src/ai/prompt-security.ts:1-32](file://apps/server/src/ai/prompt-security.ts#L1-L32)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)
- [apps/server/src/core/classification.ts:97-173](file://apps/server/src/core/classification.ts#L97-L173)
- [apps/server/src/core/question-bank.ts:53-72](file://apps/server/src/core/question-bank.ts#L53-L72)
- [apps/server/src/scripts/generate-classification.ts:1-13](file://apps/server/src/scripts/generate-classification.ts#L1-L13)
- [apps/server/src/config.ts:37-111](file://apps/server/src/config.ts#L37-L111)
- [apps/server/src/index.ts:1-19](file://apps/server/src/index.ts#L1-L19)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)
- [apps/web/src/constants.ts:40-45](file://apps/web/src/constants.ts#L40-L45)
- [apps/web/src/App.tsx:108-115](file://apps/web/src/App.tsx#L108-L115)

**章节来源**
- [apps/server/src/app.ts:148-571](file://apps/server/src/app.ts#L148-L571)
- [apps/server/src/ai/openai-compatible-client.ts:73-197](file://apps/server/src/ai/openai-compatible-client.ts#L73-L197)
- [apps/server/src/ai/prompt-security.ts:1-32](file://apps/server/src/ai/prompt-security.ts#L1-L32)
- [apps/server/src/db/repository.ts:187-236](file://apps/server/src/db/repository.ts#L187-L236)
- [apps/server/src/db/mysql-repository.ts:40-54](file://apps/server/src/db/mysql-repository.ts#L40-L54)

## 性能考虑
- 数据库层面
  - 为 questions 建立多列索引（type、chapter、knowledge_point、difficulty），减少筛选开销
  - 使用连接池与批量查询，避免 N+1 查询
- 应用层面
  - 对高频接口（如 /api/ai/similar、/api/ai/summary）增加内存缓存（章节-知识点-题目集合）
  - 限制返回条数（如章节总结 limit=20），避免超大数据集
  - AI 请求添加超时控制和错误降级
  - **新增**：温度控制减少不必要的高创造性输出，降低模型负载
  - **新增**：提示净化机制减少无效请求，提升系统安全性
- 分类与脚本
  - 分类生成脚本一次性执行，避免运行时重复计算
- 前端交互
  - 使用分页与懒加载，避免一次性渲染大量题目
  - **新增**：前端常量定义支持记忆口诀类型，减少重复定义
  - **新增**：支持七种记忆类型，提供更丰富的学习体验
- AI 服务
  - 支持响应内容存储控制，减少不必要的数据传输
  - 限制单次请求的最大 token 数量
  - **新增**：变体种子参数支持，避免重复生成相同题目
  - **新增**：内置安全约束，防止恶意请求影响系统稳定性

## 故障排查指南
- 参数校验失败
  - 检查请求体是否符合 Zod Schema（如 questionId、chapter、limit、kind、variantSeed 等）
  - **新增**：变体种子参数长度限制（1-80字符）
  - **新增**：提示长度限制（1-500字符）
- 题目不存在
  - /api/ai/explain 与 /api/ai/similar 在找不到题目时返回 404
- 登录态失效
  - 所有 /api/... 接口需要登录态，未登录返回 401
- AI 助手不可用
  - 检查 AI 配置是否正确设置，API 密钥是否有效
  - 查看 AI 服务响应状态码和错误信息
  - **新增**：检查温度参数和响应内容存储配置
- 分类覆盖率异常
  - 使用分类脚本生成分类文件，并通过覆盖率校验函数验证
- 前端请求失败
  - 使用统一 API 客户端封装 fetch，错误时抛出异常，便于定位
  - **新增**：检查记忆口诀类型常量定义是否正确
  - **新增**：验证提示净化机制是否正常工作
- 安全相关问题
  - **新增**：检查提示词注入检测是否生效
  - **新增**：验证控制字符清理是否正确执行
  - **新增**：确认长度限制是否按预期工作

**章节来源**
- [apps/server/src/app.ts:549-566](file://apps/server/src/app.ts#L549-L566)
- [apps/server/src/app.ts:450-467](file://apps/server/src/app.ts#L450-L467)
- [apps/server/src/app.ts:469-486](file://apps/server/src/app.ts#L469-L486)
- [apps/server/src/app.ts:725-737](file://apps/server/src/app.ts#L725-L737)
- [apps/server/src/scripts/generate-classification.ts:1-13](file://apps/server/src/scripts/generate-classification.ts#L1-L13)
- [apps/web/src/api/client.ts:131-147](file://apps/web/src/api/client.ts#L131-L147)
- [apps/server/src/ai/prompt-security.ts:12-31](file://apps/server/src/ai/prompt-security.ts#L12-L31)

## 结论
XiaoQiqiao 平台的 AI 辅助学习以"规则+知识图谱+AI 客户端+安全模块"为核心，实现了本地化的智能讲解、相似题推荐、章节总结，以及新增的记忆口诀生成、错因分析和学习计划生成功能。通过 OpenAI 兼容客户端和灵活的配置管理，平台能够无缝集成多种 AI 服务提供商，提供更强大的 AI 辅助学习能力。

**主要新增功能**：
- **提示净化与安全约束**：内置多层次安全防护，防止提示词注入攻击
- **内存辅助类型扩展**：支持七种记忆类型，提供更丰富的学习体验
- **变体种子参数支持**：实现基于种子的稳定题目变体生成，支持用户自定义种子
- **温度控制机制**：针对不同任务设置合适的温度值，平衡稳定性和创造性
- **增强的相似题目生成**：基于变体种子生成更多样化的题目变体
- **前端工具集成**：支持更多记忆口诀类型，提升用户体验

原有的本地 AI 功能与新 AI 兼容客户端结合，形成了可扩展、可维护且安全的体系。通过内置的安全机制，平台能够在享受 AI 能力的同时，有效防范潜在的安全风险。未来可在保持本地能力的基础上，按需接入更多外部大模型 API，进一步增强智能答疑与个性化建议。

## 附录
- 环境变量与配置
  - 通过环境变量加载数据库、会话密钥、管理员账号、AI 服务配置等
  - 支持多种 AI 服务提供商的配置方式
  - **新增**：支持温度控制和响应内容存储配置
- 依赖与脚本
  - 包含开发、构建、测试、分类生成与题库导入脚本
- **新增**：前端常量定义
  - 支持七种记忆口诀类型的前端定义，便于统一管理和使用
- **新增**：安全配置
  - 提示净化配置，包括长度限制、模式检测和安全验证
- **新增**：内存辅助类型
  - 支持 mnemonic、analogy、speed、knowledgeSummary、cheatSheet 五种类型
  - **新增**：类比解释和速记法两种类型，丰富学习资源

**章节来源**
- [apps/server/src/config.ts:23-41](file://apps/server/src/config.ts#L23-L41)
- [apps/server/src/config.ts:96-110](file://apps/server/src/config.ts#L96-L110)
- [apps/server/package.json:7-14](file://apps/server/package.json#L7-L14)
- [apps/web/src/constants.ts:40-45](file://apps/web/src/constants.ts#L40-L45)
- [packages/shared/src/index.ts:1-32](file://packages/shared/src/index.ts#L1-L32)
- [apps/server/src/ai/prompt-security.ts:1-32](file://apps/server/src/ai/prompt-security.ts#L1-L32)