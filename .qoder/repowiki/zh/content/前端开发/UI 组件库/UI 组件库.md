# UI 组件库

<cite>
**本文引用的文件**   
- [apps/web/src/App.tsx](file://apps/web/src/App.tsx)
- [apps/web/src/main.tsx](file://apps/web/src/main.tsx)
- [apps/web/src/styles.css](file://apps/web/src/styles.css)
- [apps/web/src/api/client.ts](file://apps/web/src/api/client.ts)
- [apps/server/src/db/repository.ts](file://apps/server/src/db/repository.ts)
- [apps/server/src/core/types.ts](file://apps/server/src/core/types.ts)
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
本文件为 XiaoQiqiao 学习平台的 UI 组件库文档，聚焦于核心交互组件的设计与使用，包括 QuestionViewer、AnswerControl、ImageGallery 等。文档从系统架构、组件职责、数据流、事件与状态管理、组件通信（父子/兄弟）等方面进行深入剖析，并提供最佳实践建议（props 设计、样式封装、可访问性支持），帮助前端开发者快速理解并扩展组件。

## 项目结构
Web 前端采用 React + TypeScript 构建，入口在 main.tsx 中挂载 App；App.tsx 是应用主视图与业务面板的集合，包含仪表盘、练习、考试、题库管理、学习计划、统计等面板。样式通过 styles.css 统一管理，API 类型定义位于 api/client.ts，服务端类型与仓储接口位于 server 侧。

```mermaid
graph TB
subgraph "浏览器"
M["main.tsx<br/>应用入口"]
A["App.tsx<br/>主应用与面板"]
S["styles.css<br/>全局样式"]
end
subgraph "服务端"
R["repository.ts<br/>仓储接口/类型"]
T["types.ts<br/>核心类型"]
end
M --> A
A --> S
A --> R
R --> T
```

图表来源
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/App.tsx:1-1212](file://apps/web/src/App.tsx#L1-L1212)
- [apps/web/src/styles.css:1-826](file://apps/web/src/styles.css#L1-L826)
- [apps/server/src/db/repository.ts:30-229](file://apps/server/src/db/repository.ts#L30-L229)
- [apps/server/src/core/types.ts:60-116](file://apps/server/src/core/types.ts#L60-L116)

章节来源
- [apps/web/src/main.tsx:1-11](file://apps/web/src/main.tsx#L1-L11)
- [apps/web/src/App.tsx:1-1212](file://apps/web/src/App.tsx#L1-L1212)
- [apps/web/src/styles.css:1-826](file://apps/web/src/styles.css#L1-L826)
- [apps/server/src/db/repository.ts:30-229](file://apps/server/src/db/repository.ts#L30-L229)
- [apps/server/src/core/types.ts:60-116](file://apps/server/src/core/types.ts#L60-L116)

## 核心组件
本节梳理与题干展示、答案选择、图片展示相关的核心组件及其职责与接口。

- QuestionViewer
  - 职责：渲染题目元信息、题干内容（含 HTML 与图片）、答案控件、标签与知识点、以及在“已作答”状态下显示参考答案与解析。
  - 关键 props：question、selectedAnswers、answered、onSelectedAnswersChange
  - 关键行为：根据题型选择渲染 AnswerControl 或文本输入；在 answered 为真时显示参考答案与解析；调用 ImageGallery 展示题干/选项/答案/解析中的图片。
- AnswerControl
  - 职责：根据题型渲染不同答案输入方式：单选、多选、判断、填空、拖拽/连线映射。
  - 关键 props：question、selectedAnswers、disabled、onChange
  - 关键行为：根据题型切换 input/textarea/checkbox/radio；维护选中值数组；在 disabled 时阻止交互。
- ImageGallery
  - 职责：展示与当前上下文相关的图片资源。
  - 关键 props：images
  - 关键行为：遍历 images 渲染 img 标签；当 images 为空返回 null。

章节来源
- [apps/web/src/App.tsx:658-699](file://apps/web/src/App.tsx#L658-L699)
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)

## 架构总览
下图展示应用主流程：用户登录后进入仪表盘，选择练习/考试模式，进入对应面板；面板内通过 QuestionViewer 展示题目，AnswerControl 处理答案输入，ImageGallery 展示图片；同时支持收藏、标记、AI 辅助、互动记录等功能。

```mermaid
graph TB
U["用户"]
L["登录界面<br/>LoginScreen"]
D["仪表盘<br/>Dashboard"]
P["练习面板<br/>PracticePanel"]
E["考试面板<br/>ExamPanel"]
QV["QuestionViewer"]
AC["AnswerControl"]
IG["ImageGallery"]
U --> L
L --> D
D --> P
D --> E
P --> QV
E --> QV
QV --> AC
QV --> IG
```

图表来源
- [apps/web/src/App.tsx:221-273](file://apps/web/src/App.tsx#L221-L273)
- [apps/web/src/App.tsx:275-353](file://apps/web/src/App.tsx#L275-L353)
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)
- [apps/web/src/App.tsx:561-656](file://apps/web/src/App.tsx#L561-L656)
- [apps/web/src/App.tsx:658-699](file://apps/web/src/App.tsx#L658-L699)
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)

## 详细组件分析

### QuestionViewer 组件
- 功能要点
  - 渲染题目元信息（编号、类型、章节、难度）
  - 渲染题干 HTML 与图片
  - 嵌入 AnswerControl 并传递选中答案与变更回调
  - 在 answered 为真时显示参考答案与解析
  - 使用 HtmlContentWithImages 包装题干与答案解析的 HTML 与图片
- 属性接口
  - question: StudyQuestion
  - selectedAnswers: string[]
  - answered: boolean
  - onSelectedAnswersChange: (answers: string[]) => void
- 事件与状态
  - 通过 onSelectedAnswersChange 将子组件的变更回传给父面板
  - answered 控制是否展示参考答案与解析
- 组件间通信
  - 父组件（PracticePanel/ExamPanel）向 QuestionViewer 传递当前题目、选中答案、是否已作答、变更回调
  - QuestionViewer -> AnswerControl：向下传递题型、选项、禁用状态与变更回调
  - QuestionViewer -> ImageGallery：向下传递题干/答案/解析中的图片列表

```mermaid
sequenceDiagram
participant PP as "PracticePanel/ExamPanel"
participant QV as "QuestionViewer"
participant AC as "AnswerControl"
participant IG as "ImageGallery"
PP->>QV : 传入 question/selectedAnswers/answered/onSelectedAnswersChange
QV->>AC : 传入 question/selectedAnswers/disabled/onChange
QV->>IG : 传入题干/答案/解析中的图片
AC-->>QV : onChange(answers)
QV-->>PP : onSelectedAnswersChange(answers)
```

图表来源
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)
- [apps/web/src/App.tsx:658-699](file://apps/web/src/App.tsx#L658-L699)
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)

章节来源
- [apps/web/src/App.tsx:658-699](file://apps/web/src/App.tsx#L658-L699)

### AnswerControl 组件
- 功能要点
  - 单选/多选/判断：渲染 radio/checkbox，维护选中集合
  - 填空：单行输入框
  - 拖拽/连线：多行映射输入，按分隔符拆分
  - 选项图片：每个选项可携带图片，随选项一同渲染
- 属性接口
  - question: StudyQuestion
  - selectedAnswers: string[]
  - disabled: boolean
  - onChange: (answers: string[]) => void
- 事件与状态
  - onChange 回调用于向上游同步选中答案
  - disabled 为真时阻止用户交互
- 组件间通信
  - 向 QuestionViewer 回传选中答案
  - 与 ImageGallery 协作展示选项图片

```mermaid
flowchart TD
Start(["进入 AnswerControl"]) --> TypeCheck{"题型判断"}
TypeCheck --> |填空| InputSingle["渲染单行输入框"]
TypeCheck --> |拖拽/连线| InputMap["渲染多行映射输入框"]
TypeCheck --> |单选/多选/判断| Options["渲染选项列表"]
Options --> Select{"用户选择/取消选择"}
Select --> Update["更新选中答案数组"]
InputSingle --> OnChange["触发 onChange(answers)"]
InputMap --> OnChange
Update --> OnChange
OnChange --> End(["返回 QuestionViewer"])
```

图表来源
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)

章节来源
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)

### ImageGallery 组件
- 功能要点
  - 当 images 非空时渲染图片网格
  - 当 images 为空返回 null，避免无意义渲染
- 属性接口
  - images: QuestionImage[]
- 组件间通信
  - 由 QuestionViewer/HtmlContentWithImages 调用，展示题干/选项/答案/解析中的图片

```mermaid
flowchart TD
Start(["进入 ImageGallery"]) --> HasImages{"images 是否为空"}
HasImages --> |是| Null["返回 null"]
HasImages --> |否| Render["遍历渲染图片网格"]
Render --> End(["结束"])
```

图表来源
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)

章节来源
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)

### HtmlContentWithImages 组件
- 功能要点
  - 渲染 HTML 文本并自动补充缺失的图片（若 HTML 中未包含某些图片，则通过 ImageGallery 补充展示）
- 属性接口
  - className?: string
  - html: string
  - images: QuestionImage[]
- 关键逻辑
  - 过滤出 HTML 中未包含的图片，交给 ImageGallery 渲染

章节来源
- [apps/web/src/App.tsx:701-710](file://apps/web/src/App.tsx#L701-L710)

### 组件间通信机制
- 父子组件传递
  - PracticePanel/ExamPanel -> QuestionViewer：传入当前题目、选中答案、是否已作答、变更回调
  - QuestionViewer -> AnswerControl：传入题型、选项、禁用状态与变更回调
  - QuestionViewer -> ImageGallery：传入图片列表
- 兄弟组件协作
  - 练习面板内部：QuestionViewer 与 AnswerControl 通过 props 协作；辅助区（AI、互动）与 QuestionViewer 无直接耦合，通过外部状态（如 aiContent、interactions）驱动 UI 更新
- 事件处理
  - AnswerControl 的 onChange 通过 onSelectedAnswersChange 回传到 QuestionViewer，再由 QuestionViewer 传回 PracticePanel/ExamPanel
  - PracticePanel/ExamPanel 根据模式决定是否允许修改答案（例如考试模式）

章节来源
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)
- [apps/web/src/App.tsx:561-656](file://apps/web/src/App.tsx#L561-L656)
- [apps/web/src/App.tsx:658-699](file://apps/web/src/App.tsx#L658-L699)
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)

## 依赖关系分析
- 类型依赖
  - Web 前端使用 api/client.ts 中的 StudyQuestion、QuestionImage、QuestionOption 等类型
  - 服务端 repository.ts 定义了 StudyQuestion、PracticeSession、ExamSession、ExamReport、StudyStats 等接口，供前端通过 apiRequest 获取
- 数据模型关系
  - QuestionImage 字段标识图片归属（题干、答案、解析、选项等）
  - StudyQuestion 扩展自 Question，增加 id、章节、知识点、难度、来源、标签、状态等

```mermaid
erDiagram
QUESTION_IMAGE {
string field
string url
string relativePath
string localPath
string publicPath
}
QUESTION_OPTION {
string key
string text
string html
boolean isReference
}
STUDY_QUESTION {
number id
number questionNumber
string type
string question
string questionHtml
string referenceAnswer
string answerText
string answerHtml
string explanation
string explanationHtml
string answerConstraint
string chapter
string knowledgePoint
string difficulty
string source
string[] tags
}
QUESTION_IMAGE ||--o{ STUDY_QUESTION : "包含"
QUESTION_OPTION ||--o{ STUDY_QUESTION : "包含"
```

图表来源
- [apps/web/src/api/client.ts:14-55](file://apps/web/src/api/client.ts#L14-L55)
- [apps/server/src/db/repository.ts:35-42](file://apps/server/src/db/repository.ts#L35-L42)
- [apps/server/src/core/types.ts:62-83](file://apps/server/src/core/types.ts#L62-L83)

章节来源
- [apps/web/src/api/client.ts:14-55](file://apps/web/src/api/client.ts#L14-L55)
- [apps/server/src/db/repository.ts:35-42](file://apps/server/src/db/repository.ts#L35-L42)
- [apps/server/src/core/types.ts:62-83](file://apps/server/src/core/types.ts#L62-L83)

## 性能考量
- 图片渲染优化
  - ImageGallery 仅在 images 非空时渲染，避免空渲染开销
  - 图片最大高度限制，避免大图撑高布局导致重排
- 列表渲染
  - 选项列表使用网格布局，减少复杂计算
- 状态更新
  - AnswerControl 仅在用户交互时更新选中答案，避免不必要的重渲染
- 样式层面
  - 使用 CSS Grid/Flex 控制布局，减少 JS 计算

章节来源
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)
- [apps/web/src/styles.css:331-341](file://apps/web/src/styles.css#L331-L341)
- [apps/web/src/styles.css:343-368](file://apps/web/src/styles.css#L343-L368)

## 故障排查指南
- 图片未显示
  - 检查 QuestionImage 的 field、url、relativePath、publicPath 是否正确设置
  - 确认 HtmlContentWithImages 是否过滤出未包含在 HTML 中的图片
- 答案无法提交
  - 确认 PracticePanel/ExamPanel 的提交逻辑是否被禁用（如考试倒计时结束或已交卷）
  - 检查 AnswerControl 的 disabled 状态
- 交互异常
  - 检查 onSelectedAnswersChange 回调链路是否正确传递
  - 确认父组件状态更新逻辑（如 PracticePanel 的 selectedAnswers/answeredQuestions）

章节来源
- [apps/web/src/App.tsx:355-559](file://apps/web/src/App.tsx#L355-L559)
- [apps/web/src/App.tsx:561-656](file://apps/web/src/App.tsx#L561-L656)
- [apps/web/src/App.tsx:730-790](file://apps/web/src/App.tsx#L730-L790)
- [apps/web/src/App.tsx:701-710](file://apps/web/src/App.tsx#L701-L710)

## 结论
本文档系统梳理了 XiaoQiqiao 学习平台 UI 组件库中的 QuestionViewer、AnswerControl、ImageGallery 等核心组件，明确了它们的职责、属性接口、事件与状态管理、组件间通信机制，并结合样式与类型定义提供了可操作的扩展建议。遵循本文的最佳实践，前端开发者可以高效地复用与定制这些组件，提升开发效率与用户体验。

## 附录

### 组件复用最佳实践
- Props 设计
  - 明确必要与可选属性，避免过度耦合
  - 使用受控组件模式，统一通过回调回传状态变更
- 样式封装
  - 使用 CSS Grid/Flex 实现响应式布局
  - 为图片容器设置最大高度与边框，保证一致性
- 可访问性支持
  - 为按钮与输入控件提供语义化标签与提示
  - 为图片提供替代文本（alt），确保可读性

章节来源
- [apps/web/src/styles.css:331-341](file://apps/web/src/styles.css#L331-L341)
- [apps/web/src/styles.css:343-368](file://apps/web/src/styles.css#L343-L368)
- [apps/web/src/App.tsx:712-724](file://apps/web/src/App.tsx#L712-L724)