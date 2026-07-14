# 人工智能训练师题库答案纠错说明

本文件只列出完成作者、独立复核和第三方裁决审计的正式修正。疑义题不作为答案修正。

## 第 318 题

- 题目：将分布的、异构数据源中的数据抽取至临时中间层后，进行（ ）等操作，最后将数 据加载到目标数据库或数据文件。以下选项是正确的。
- 原答案：ABC
- 修正答案：AB
- 修正原因：按用户实际看到且不可变的当前题面，C的文字是“继承”，它不是ETL数据处理操作。清华大学出版社教材与厦门大学课程教材的高度同源句子均明确列为“清洗、转换、集成”，Microsoft与IBM官方资料也界定数据先Extract到暂存区，在Transform阶段清洗、转换和整合，最后Load到目标。故A、B正确，C必须从原答案中删除，计分答案由ABC纠正为AB。C与教材原词的差异高度可能来自OCR或转录异常，但没有原始编辑记录，不能断言其具体成因；若未来把C正式勘误为“集成”，答案才恢复ABC。
- 证据：q318-evidence-01｜人工智能与大数据技术导论｜第 81 页（书内第104页，第3.5.6节数据准备，2. ETL）；q318-evidence-02｜大数据技术基础｜第 24 页（书内第15页，第1.10节大数据技术）；q318-evidence-03｜Extract, transform, and load (ETL)｜Extract, transform, load (ETL) process；q318-evidence-04｜Extract, transform, and load (ETL)｜Extract, transform, load (ETL) process，典型转换操作；q318-evidence-05｜What is ETL (extract, transform, load)?｜How ETL works，Extract；q318-evidence-06｜What is ETL (extract, transform, load)?｜How ETL works，Transform；q318-evidence-07｜What is ETL (extract, transform, load)?｜How ETL works，Load
- 三角色：author:q318\_etl\_20260714 / reviewer:q318\_blind\_20260714 / adjudicator:q318\_20260714
- 输入哈希：sha256:7ff063106da3ccd215f63af5a2a003e4e5659d1d1f8088679a636e786d0754f0
- 内容哈希：sha256:7fdd8153e16b0d407e65399ee8bbfba5064014d7f7ddd7cc6b79d1fc4d5fa82f

## 第 484 题

- 题目：人工智能是对人类的感性和艺术的模拟。
- 原答案：A
- 修正答案：B
- 修正原因：当前锁定题干用“是”提出人工智能整体定义，却只列“感性和艺术”两个局部方向。国家标准中的人工智能及人工智能系统定义、并列的内容或预测或推荐或决策输出，以及推理、学习、感知、预测、规划和控制能力共同证明该外延过窄；“感知”也不能改读为“感性”。情感计算和计算创造力属于专门方向或子领域，不能反向穷尽人工智能。因此保留原答案 A 并正式纠正为 B。
- 证据：q484-evidence-01｜GB/T 41867-2022 信息技术 人工智能 术语｜第 4 页（3.1.2 人工智能，印刷页 1）；q484-evidence-02｜GB/T 41867-2022 信息技术 人工智能 术语｜第 5 页（3.1.8 人工智能系统，印刷页 2）；q484-evidence-06｜What is AI? Can you make a clear distinction between AI and non-AI systems?｜The revised definition；q484-evidence-07｜Recommendation on the Ethics of Artificial Intelligence｜第 10 页（I. Scope of application）；q484-evidence-09｜Computational Creativity: The Final Frontier?｜第 1 页（1 Boldly Ongoing）；q484-evidence-10｜Affective Computing for HCI｜Abstract
- 三角色：author:q484-ai-definition-boundaries / reviewer:q484\_sensibility\_art\_blind\_20260714 / adjudicator:q484-ai-definition-third-party-20260714
- 输入哈希：sha256:47dde084b9bc45bd6df5f251e83bf703a40eb5c936ba6f629c35f8ef1348057b
- 内容哈希：sha256:817c8b3848cedd35182f2119bcdc609460bced048f8f895552c3ddf2b42f994d

## 第 489 题

- 题目：数据处理者是体系的数据来源，为后续的数据处理提供充足的“养料”。
- 原答案：A
- 修正答案：B
- 修正原因：题干用“是”把数据处理者与体系的数据来源作无条件等同，混淆了处理活动主体和数据流通链路角色。数据处理是收集、存储、使用、加工、传输、提供、公开等活动集合；个人信息处理者的识别取决于是否自主决定处理目的和处理方式；数据提供方、使用方、服务方则按具体供给、使用和增值服务关系区分。同一主体可以随上下游关系兼任多个角色，但这种兼任不能推出概念等价。故保留原答案 A 的审计记录，并正式纠正为 B。
- 证据：q489-evidence-01｜中华人民共和国数据安全法｜第三条 第一章 总则；q489-evidence-02｜中华人民共和国个人信息保护法｜第四条 第一章 总则；q489-evidence-03｜中华人民共和国个人信息保护法｜第七十三条第一项 第八章 附则；q489-evidence-04｜可信数据空间 技术架构｜第 7 页（4 概述）；q489-evidence-05｜可信数据空间 技术架构｜第 9 页（5.2.1 概述）
- 三角色：author:q489-data-role-research / reviewer:q489\_data\_role\_blind\_20260714 / adjudicator:q489\_data\_role\_resolution\_20260714
- 输入哈希：sha256:bd8a873807c3a494d8363ddde460e927428a72634093c369b39c3fb2231e9a8d
- 内容哈希：sha256:af719127d8d1c9dc0edeea72b0ebd2882cc728de7c333b3f791cc7d01e9c7821
