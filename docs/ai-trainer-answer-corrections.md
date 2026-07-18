# 人工智能训练师题库答案纠错说明

本文件只列出完成作者、独立复核和第三方裁决审计的正式修正。疑义题不作为答案修正。

## 第 39 题

- 题目：计算机在工作的时候会把程序使用频率高的数据和指令放在（ ）里。
- 原答案：D
- 修正答案：A
- 修正原因：题干没有限定具体缓存级别，按最通用的上位概念应选择A‘缓存’，不能把热点数据固定到二级缓存。
- 证据：q039-evidence-01｜Intel 64 and IA-32 Architectures Software Developer's Manual, Volume 1: Basic Architecture｜第 265 页（10.4.6.3 PREFETCHh Instructions）；q039-evidence-02｜Software Optimization Guide for AMD Family 10h and 12h Processors｜第 246 页（A.5 Processor Cache Operations and A.5.1 L1 Instruction Cache）
- 三角色：author:pilot-q039-cache-hierarchy / reviewer:q039\_blind\_20260713 / adjudicator:q039-best-answer-policy-20260717
- 输入哈希：sha256:d7e9243c976b1008ccce09772ab5256f533648b04799b81859c2f8aa61318df4
- 内容哈希：sha256:bc36651a78152ea8885d540d837c07c01903e29ed6fb4eba76f680b1cc06abd4

## 第 45 题

- 题目：计算机中存储数据的最小单位（ ）。
- 原答案：B
- 修正答案：A
- 修正原因：计算机存储数据的最小信息单位是位bit；字节byte通常由8位组成。
- 证据：q045-evidence-01｜FIPS 197: Advanced Encryption Standard, Update 1｜第 10 页（2.1 Terms and Acronyms）；q045-evidence-02｜《信息技术实训教程（微课版+电子活页）》第1章公开样章｜第 3 页（1.1.2 数据的表示、存储与处理；信息编码）；q045-evidence-03｜Glossary of Unicode Terms｜Byte；q045-evidence-04｜Glossary of Unicode Terms｜Byte——历史与现代用法说明；q045-evidence-05｜The RISC-V Instruction Set Manual, Volume I — Introduction, Document Version 20250508｜1.4. Memory；q045-evidence-06｜Ax51 User's Guide: BIT Assembler Statement｜BIT Assembler Statement——Description；q045-evidence-07｜Glossary of Unicode Terms｜Character；q045-evidence-08｜What is a data set?｜What is a data set?；q045-evidence-09｜The Unicode Standard, Version 17.0 — Chapter 3: Conformance｜3.9.3 UTF-8；D92；q045-evidence-10｜The Unicode Standard, Version 17.0 — Chapter 3: Conformance｜Table 3-6. UTF-8 Bit Distribution；first row；q045-evidence-11｜The Unicode Standard, Version 17.0 — Chapter 3: Conformance｜Table 3-6. UTF-8 Bit Distribution；third row
- 三角色：author:q045-storage-unit-addressability-audit-20260715 / reviewer:q045-strict-blind / adjudicator:q045-best-answer-policy-20260717
- 输入哈希：sha256:397420d5532c9ec555988b531f91b19e2153f0593cc91cf45f90780d507a1a34
- 内容哈希：sha256:970deaca2a036044694c79c6a2dad9fd472ac66557a5b3880a41914b235b001e

## 第 53 题

- 题目：机器学习需要精确标注的数据来运行模型，体现了数据标注中关于（ ）的挑战。
- 原答案：B
- 修正答案：C
- 修正原因：精确标注通常要求理解类别语义和业务场景，最直接体现领域知识挑战；计算复杂度描述算法资源消耗，不对应题干。
- 证据：q053-evidence-01｜What is Machine Learning?｜Page Summary and Types of ML Systems；q053-evidence-02｜Image Quality and Classification Accuracy｜Project Overview and Research Focus；q053-evidence-03｜complexity｜Definition；q053-evidence-04｜Image Labeling &amp; NLP｜Cross-Modal Weak Supervision；q053-evidence-05｜Human-in-the-loop Technical Document Annotation: Developing and Validating a System to Provide Machine-Assistance for Domain-Specific Text Analysis｜Abstract
- 三角色：author:q053-data-annotation-boundary-20260715 / reviewer:q053-fresh-blind / adjudicator:q053-best-answer-policy-20260717
- 输入哈希：sha256:38e686b479909997ce34aff54dc01cafd0b409ffd8c585d73a715f4afe9a1e8c
- 内容哈希：sha256:e02fc5a164285fccc8b7b40326274f3b3e391510c8ef89daf30d26dcd4f083be

## 第 72 题

- 题目：ETL 是通过建立（ ）进行数据整合和处理的，以下选项不正确的。
- 原答案：D
- 修正答案：B
- 修正原因：任务流程、转换调用和任务依赖构成ETL作业本身；时间调度是作业何时运行的执行策略，不是建立处理流程的组成。
- 证据：q072-evidence-01｜Basic concepts of ETL in PDI｜Basic concepts of ETL in PDI；q072-evidence-02｜Basic concepts of ETL in PDI｜Jobs；q072-evidence-03｜Basic concepts of ETL in PDI｜Jobs；q072-evidence-04｜Basic concepts of ETL in PDI｜Jobs；q072-evidence-05｜Schedule a transformation or job｜Schedule a transformation or job；q072-evidence-06｜Schedule a transformation or job｜Schedule a transformation or job；q072-evidence-07｜Transformation (job entry)｜Transformation job entry；q072-evidence-08｜Transformation (job entry)｜Transformation job entry example；q072-evidence-09｜Dags — Airflow 3.3.0 Documentation｜Dags；q072-evidence-10｜Dags — Airflow 3.3.0 Documentation｜Dags；q072-evidence-11｜Dags — Airflow 3.3.0 Documentation｜Task Dependencies
- 三角色：author:q072-strict-blind / reviewer:q072-etl-orchestration-blind-20260715 / adjudicator:q072-best-answer-policy-20260717
- 输入哈希：sha256:0b208d1d0c59252044914e943d5c6047c530a1ebf8acb86a5e3b9cec7eab4105
- 内容哈希：sha256:9ff0c353143b24eaf72c87b79affcb68880f294ca18c031933d8cebebd0a0f1c

## 第 89 题

- 题目：以下选项不属于无监督学习的算法。（ ）
- 原答案：C
- 修正答案：D
- 修正原因：密度聚类和BIRCH是无监督聚类算法；普通决策树默认需要标签进行分类或回归，D是最明确的不属于项。
- 证据：q089-evidence-01｜sklearn.cluster API Reference｜sklearn.cluster；q089-evidence-02｜sklearn.cluster API Reference｜Birch；q089-evidence-03｜sklearn.cluster API Reference｜HDBSCAN；q089-evidence-04｜2.3.10. BIRCH｜2.3.10. BIRCH；q089-evidence-05｜2.3.10. BIRCH｜How BIRCH works；q089-evidence-06｜1.10. Decision Trees｜1.10. Decision Trees；q089-evidence-07｜1.17. Neural network models (supervised)｜1.17.1. Multi-layer Perceptron；q089-evidence-08｜2.9. Neural network models (unsupervised)｜2.9.1. Restricted Boltzmann machines；q089-evidence-09｜Semi-supervised image classification using contrastive pretraining with SimCLR｜Introduction；q089-evidence-10｜Semi-supervised image classification using contrastive pretraining with SimCLR｜Introduction；q089-evidence-11｜Introduction to RL and Deep Q Networks｜DQN Agent
- 三角色：author:q089-unsupervised-algorithm-boundary-20260716 / reviewer:q089-blind-independent-20260716 / adjudicator:q089-best-answer-policy-20260717
- 输入哈希：sha256:23fb544460b55ef2ecf200f9acc8ffe2c6ec0f241297c5e484fe641c85257da2
- 内容哈希：sha256:e419527d9d9ee11f50388cb0e4d6f06df9624b7ff65d51435c5609bbe1d18a6c

## 第 98 题

- 题目：由条件概率表示的模型称为（ ）。
- 原答案：D
- 修正答案：B
- 修正原因：由条件概率P(y\|x)表示的模型在入门分类中属于监督/判别模型；‘非概率模型’与条件概率表述直接矛盾。
- 证据：q098-evidence-01｜15.097 Lecture 7: Naive Bayes｜第 1 页（Generative Model / Discriminative Model comparison table）；q098-evidence-02｜On Discriminative vs. Generative Classifiers: A comparison of logistic regression and naive Bayes｜第 1 页（1 Introduction）；q098-evidence-03｜On Discriminative vs. Generative Classifiers: A comparison of logistic regression and naive Bayes｜第 1 页（1 Introduction）；q098-evidence-04｜1.9. Naive Bayes｜1.9. Naive Bayes
- 三角色：author:pilot-q098-conditional-probability / reviewer:q098\_blind\_20260713 / adjudicator:q098-best-answer-policy-20260717
- 输入哈希：sha256:246f890c49950c102b00b4f91971b36407b997ab358ee20c4112e22c66bbfe99
- 内容哈希：sha256:4566a797d6b3caf1c0ea6e7fe10ba1961d36338885bd26887e7da0c21dc43006

## 第 131 题

- 题目：在对一些实时数据进行处理时，可使用（ ）技术下的交互式数据分析系统完成。
- 原答案：A
- 修正答案：B
- 修正原因：官方Apache Beam/Dataflow证据明确：无界PCollection来自持续更新源，必须采用流式管道并在数据到达时处理；窗口、watermark和触发器支持连续输出。批处理对有界输入要等全部输入处理后才输出，微批只是按时间片成批执行的近实时折中，仍非连续流处理。C线下采集、D线上采集描述数据获取入口，采集后可采用任一计算范式，不能作为本题答案。
- 证据：q131-evidence-01｜Introduction to graphs and tf.function｜Streaming pipelines；q131-evidence-02｜TensorFlow 1.x vs TensorFlow 2 — Behaviors and APIs｜Basic batch and streaming processing concepts
- 三角色：author:q131-stream-processing-20260716 / reviewer:q131-zero-contact-blind-20260716 / adjudicator:q131-independent-third-party-20260716
- 输入哈希：sha256:76d66d9d36e0dfc68572046fcda4715493ebe81ef211c36fc6bfbd07801fbd20
- 内容哈希：sha256:052c85979f0ba98f482beb15b76f75c69f13889df14be5f153ecc9e52d3b2d2a

## 第 152 题

- 题目：语音标注是标注员不断对语音信息进行（ ）。
- 原答案：A
- 修正答案：B
- 修正原因：阿里云PAI明确将Audio segmentation定义为利用波形图把音频分割成多段并匹配不同标签；NIST将Speaker Segmentation与Speech-to-Text Transcription列为独立任务，并要求识别不同说话人的语音时间区域。题干询问语音标注员持续进行的操作，只有B“分割”直接对应按时间边界形成片段并标注；A“翻译”是跨语言转换，故原答案A应纠正为B。
- 证据：q152-evidence-02｜阿里云PAI——语音类标注任务类型数据格式｜音频分割；q152-evidence-04｜NIST SP 500-257——The Rich Transcription 2004 Spring Meeting Recognition Evaluation｜第 1 页（Abstract）；q152-evidence-06｜NIST SP 500-257——The Rich Transcription 2004 Spring Meeting Recognition Evaluation｜第 2 页（3.1 Speaker Segmentation Tasks）
- 三角色：author:q152-audio-segmentation-correction / reviewer:q152-blind-review / adjudicator:q152-third-party
- 输入哈希：sha256:eefa882b06d92d5168e2d1ab35322ac864a66574fa128ce311957b6314380c76
- 内容哈希：sha256:d1afb5113e837be1e1d83e143b212a5a6f7843430866f454cc0ec330d4ac349e

## 第 189 题

- 题目：影响深度卷积神经网络算法的关键参数是
- 原答案：B
- 修正答案：C
- 修正原因：网络结构覆盖深度、宽度、卷积核、连接和下采样等关键设计，是比单一网络深度更通用的关键因素。
- 证据：q189-evidence-01｜Very Deep Convolutional Networks for Large-Scale Image Recognition｜Abstract；q189-evidence-02｜Deep Residual Learning for Image Recognition｜Abstract；q189-evidence-03｜Deep Residual Learning for Image Recognition｜Abstract
- 三角色：author:q189-cnn-depth-architecture-boundary / reviewer:q189-blind / adjudicator:q189-best-answer-policy-20260717
- 输入哈希：sha256:148a87bcd701e84a2c9e3cc1db86f80a6a5a31af3576ae70e753238fd22401bb
- 内容哈希：sha256:fe3ee8668a0375390b4fb6d8734d349aff07268b129b463bf95560b4db1d106b

## 第 204 题

- 题目：图像前处理对图像进行( )。
- 原答案：A
- 修正答案：B
- 修正原因：尺寸调整是最典型、最通用的图像前处理操作；查重属于数据集清洗，标注属于标签生产。
- 证据：q204-evidence-01｜Machine Learning Crash Course — Scrubbing numerical data｜Common data problems；q204-evidence-02｜What is Image Recognition?｜Normalization；q204-evidence-03｜Advanced cropping, resizing, resampling｜Image size, dimensions and resolution；q204-evidence-04｜What is data labeling?｜What is data labeling?
- 三角色：author:q204-image-preprocessing-scope / reviewer:q204-blind / adjudicator:q204-best-answer-policy-20260717
- 输入哈希：sha256:8f6d942df40ecddadd9ec124d4612a3a4b524e7519c6eb304289c0e97fcd02f2
- 内容哈希：sha256:9a9af6b67b4ad29820eab4061931072c420ff060127af862e6d2e88dd6b8bdff

## 第 215 题

- 题目：下面不属于分布式并行计算的类型有（ ）。
- 原答案：B
- 修正答案：D
- 修正原因：NVIDIA Megatron官方指南明确把数据并行定义为复制模型并拆分batch，把张量并行定义为跨GPU切分模型层，并说明这些方式可组合；PyTorch也正式提供DistributedDataParallel。因此B显然属于分布式深度学习并行类型，不能作为‘不属于’的答案。D‘键盘并行’没有定义任何计算切分机制，原答案B应纠正为D。
- 证据：q215-evidence-01｜Megatron Core Parallelism Strategies Guide｜Data Parallelism (DP)；q215-evidence-02｜Megatron Core Parallelism Strategies Guide｜Tensor Parallelism (TP)；q215-evidence-03｜Megatron Core Parallelism Strategies Guide｜Tensor Parallelism — When to Use；q215-evidence-04｜DistributedDataParallel API Reference｜Class summary
- 三角色：author:q215-distributed-parallelism-correction / reviewer:q215-blind / adjudicator:q215-official-parallelism-taxonomy
- 输入哈希：sha256:2066f3b3e90cac275b358027f1feb1f3cf44cfcde5732524bc76dc96627b24fd
- 内容哈希：sha256:00f7dfd1bb2cfe5c325a89b7aca54e6e796d189f899c0f9edaae93585dc6a02b

## 第 249 题

- 题目：下列选项中没有体现人工智能在消费品与电商领域行业的应用的是( )。
- 原答案：B
- 修正答案：D
- 修正原因：原B错误地排除了智能客服：阿里云官方明确将RetailBot定义为新零售领域智能客服；天猫精灵官方主要定位为AIoT智能设备和语音助手，因此按通常主要用途修正为D。
- 证据：q249-evidence-02｜什么是新零售智能助理｜什么是新零售智能助理；q249-evidence-04｜天猫精灵AI平台｜天猫精灵AI平台
- 三角色：author:q249-retail-ai-boundary / reviewer:q249-blind-agent / adjudicator:q249-retail-ai-correction
- 输入哈希：sha256:c681993047618e3e4558689f2d3a0a893dd4fb43c4616e2b4486dc70977177cb
- 内容哈希：sha256:be38f0e26b2849f30bcb772e5145cb5b325b2267926ff8eac688cfc16e9a35c7

## 第 282 题

- 题目：下列哪种说法是错误的 ( )
- 原答案：B
- 修正答案：D
- 修正原因：B按支持过程式范式理解成立；D把执行机制描述为逐条源语句临时编译，而主流CPython实际先将代码单元编译为代码对象/字节码，再由解释器执行。
- 证据：q282-evidence-01｜General Python FAQ — What is Python?｜What is Python?；q282-evidence-02｜Python Language Reference — Code objects｜Code objects；q282-evidence-03｜dis — Disassembler for Python bytecode｜dis — Disassembler for Python bytecode
- 三角色：author:q282-python-paradigm-bytecode / reviewer:q282-two-stage-20260718a / adjudicator:q282-mainstream-cpython-20260718
- 输入哈希：sha256:d1a572de6e0d46eefd165eb08feab25866e5e618b2be1f36ca7e6730f6e221b0
- 内容哈希：sha256:2414d7754cd3d51793e0acedf8b28165b8da68e25086448190da50790dede233

## 第 310 题

- 题目：工匠精神包含着以下方面。（ ）
- 原答案：BD
- 修正答案：AD
- 修正原因：工匠精神的核心职业品质包括敬业和专注；无私、和蔼、乐于助人属于相邻道德品质，但不是该题最典型构成。
- 证据：q310-evidence-01｜广州市公共职业指导服务——什么称为工匠精神？｜正文第一段；q310-evidence-02｜让工匠精神涵养时代气质——弘扬工匠精神大家谈｜什么是工匠精神；q310-evidence-03｜职业道德与工匠精神｜职业道德与工匠精神有各自特定的内涵；q310-evidence-04｜职业道德与工匠精神｜职业道德与工匠精神有各自特定的内涵；q310-evidence-05｜把工匠精神刻入职校学生的心中｜新时代工匠精神的内涵
- 三角色：author:author-q310-craftsman-spirit / reviewer:q310\_blind\_20260714 / adjudicator:q310-best-answer-policy-20260717
- 输入哈希：sha256:461388d7fc0f332986dc9d0d5a677289c5e530279af152121411b07a95352985
- 内容哈希：sha256:9a549353cdc862c6ae9f68c44fc9e73ca9fbe8f5cd5c9ac1aae910370b8d39b5

## 第 318 题

- 题目：将分布的、异构数据源中的数据抽取至临时中间层后，进行（ ）等操作，最后将数 据加载到目标数据库或数据文件。以下选项是正确的。
- 原答案：ABC
- 修正答案：AB
- 修正原因：按用户实际看到且不可变的当前题面，C的文字是“继承”，它不是ETL数据处理操作。清华大学出版社教材与厦门大学课程教材的高度同源句子均明确列为“清洗、转换、集成”，Microsoft与IBM官方资料也界定数据先Extract到暂存区，在Transform阶段清洗、转换和整合，最后Load到目标。故A、B正确，C必须从原答案中删除，计分答案由ABC纠正为AB。C与教材原词的差异高度可能来自OCR或转录异常，但没有原始编辑记录，不能断言其具体成因；若未来把C正式勘误为“集成”，答案才恢复ABC。
- 证据：q318-evidence-01｜人工智能与大数据技术导论｜第 81 页（书内第104页，第3.5.6节数据准备，2. ETL）；q318-evidence-02｜大数据技术基础｜第 24 页（书内第15页，第1.10节大数据技术）；q318-evidence-03｜Extract, transform, and load (ETL)｜Extract, transform, load (ETL) process；q318-evidence-04｜Extract, transform, and load (ETL)｜Extract, transform, load (ETL) process，典型转换操作；q318-evidence-05｜What is ETL (extract, transform, load)?｜How ETL works，Extract；q318-evidence-06｜What is ETL (extract, transform, load)?｜How ETL works，Transform；q318-evidence-07｜What is ETL (extract, transform, load)?｜How ETL works，Load
- 三角色：author:q318\_etl\_20260714 / reviewer:q318\_blind\_20260714 / adjudicator:q318\_20260714
- 输入哈希：sha256:7ff063106da3ccd215f63af5a2a003e4e5659d1d1f8088679a636e786d0754f0
- 内容哈希：sha256:7fdd8153e16b0d407e65399ee8bbfba5064014d7f7ddd7cc6b79d1fc4d5fa82f

## 第 346 题

- 题目：在大模型的推理过程中，哪些技术可以用来提高模型的能效？( )。
- 原答案：ABCD
- 修正答案：ABD
- 修正原因：量化、剪枝和蒸馏直接减少参数、计算或存储；异步推理主要改善并发和吞吐，不天然降低完成同一工作量的能耗。
- 证据：q346-evidence-00｜深圳市 2026 年人工智能训练师职业技能竞赛 500 道理论题库｜通知正文与附件列表；q346-evidence-01｜Deep Compression: Compressing Deep Neural Networks with Pruning, Trained Quantization and Huffman Coding｜第 1 页（Abstract）；q346-evidence-02｜Understanding Efficiency: Quantization, Batching, and Serving Strategies in LLM Energy Use｜第 1 页（Abstract）；q346-evidence-03｜Trim insignificant weights｜Overview；q346-evidence-04｜Data Formats and Tensors - Sparsity｜Sparsity；q346-evidence-05｜Optimizing TensorRT Performance｜Within-Inference Multi-Streaming；q346-evidence-06｜Optimizing TensorRT Performance｜Cross-Inference Multi-Streaming；q346-evidence-07｜Queueing Analysis of GPU-Based Inference Servers with Dynamic Batching: A Closed-Form Characterization｜第 1 页（Abstract）；q346-evidence-08｜LLM Inference Energy: A Longitudinal Analysis｜Putting It Together；q346-evidence-09｜LLM Inference Energy: A Longitudinal Analysis｜Putting It Together；q346-evidence-10｜DistilBERT, a distilled version of BERT: smaller, faster, cheaper and lighter｜第 1 页（Abstract）；q346-evidence-11｜Mitigating carbon footprint for knowledge distillation based deep learning model compression｜Carbon footprint for knowledge distillation
- 三角色：author:q346\_inference\_energy\_20260714 / reviewer:q346\_energy\_efficiency\_blind\_20260714 / adjudicator:q346-best-answer-policy-20260717
- 输入哈希：sha256:fd56b8f14b842bdd060652fadd8639f8e56adb2664031bb25bdd1ce0cf6db857
- 内容哈希：sha256:4f3c4df347c1bb4fbc7764a67237b9ce2231da90b5417461a6c70b97102a53f7

## 第 459 题

- 题目：Embedding 层输出的向量可以直接用于分类任务。（）
- 原答案：B
- 修正答案：A
- 修正原因：Embedding输出的向量可直接作为分类器的输入特征，再连接线性层或其他分类头完成分类。
- 证据：q459-evidence-00｜深圳市 2026 年人工智能训练师职业技能竞赛 500 道理论题库｜通知正文；q459-evidence-01｜tf.keras.layers.Embedding｜tf.keras.layers.Embedding；q459-evidence-02｜tf.keras.layers.Embedding｜Output shape；q459-evidence-03｜Word embeddings｜Using the Embedding layer；q459-evidence-04｜Embedding — PyTorch 2.13 documentation｜Shape；q459-evidence-05｜Linear — PyTorch 2.13 documentation｜Shape；q459-evidence-06｜BERT｜BertForSequenceClassification；q459-evidence-07｜CS 331B: Representation Learning in Computer Vision｜Course Description
- 三角色：author:q459\_embedding\_20260714 / reviewer:q459\_blind\_20260714 / adjudicator:q459-best-answer-policy-20260717
- 输入哈希：sha256:2d152740cbe2e0bc6a63cb9119ec81b1c525499bc94b2f45bc9c65087523c231
- 内容哈希：sha256:b630979248ad12780b39ad957ae662e5f2cb29dc1f0f7f5ebdda5ad333b14952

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
