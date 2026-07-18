import type { MemoryAidKind } from '@xqq-study/shared';
import type { StudyPlanGenerationInput } from './openai-compatible-client.js';
import type { StudyQuestion, StudyRepository } from '../db/repository.js';
import { logger } from '../infra/logger.js';

export function buildLocalExplanation(question: StudyQuestion, prompt?: string): string {
  const explanation = question.explanation || question.answerText || '当前题目没有文本解析，可先结合参考答案和题干关键词记忆。';
  return [
    prompt ? `你的问题：${prompt}` : 'AI 讲题',
    `本题考点：${question.knowledgePoint}`,
    `章节：${question.chapter}`,
    `参考答案：${question.referenceAnswer}`,
    `讲解：${explanation}`,
    `记忆提示：把“${question.knowledgePoint}”和适用场景、默认行为、易混边界一起记。`,
  ].join('\n');
}

export function buildSimilarQuestion(question: StudyQuestion, variantSeed = '') {
  const similarQuestionVariants = [
    {
      scene: '构建模型训练数据集前检查数据质量',
      ask: '哪项处理方式更符合人工智能数据治理要求',
      right: '先定义质量规则，再识别并处理缺失、重复和异常样本',
      wrongOptions: ['只增加数据量而不检查质量', '直接删除所有少数类别样本', '让训练集和测试集使用完全相同的数据'],
      explanation: '数据处理题要区分质量目标、处理动作和适用边界，避免把数据量等同于数据质量。',
    },
    {
      scene: '设计数据标注任务并开展质量抽检',
      ask: '优先落实哪项措施最合理',
      right: '明确标签体系和边界案例，并用一致性指标持续抽检',
      wrongOptions: ['让标注人员各自决定标签含义', '只检查标注数量不检查一致性', '发现分歧后随机保留一个标签'],
      explanation: '标注质量依赖统一规范、人员培训、抽检复核和分歧裁决闭环。',
    },
    {
      scene: '比较模型训练效果并决定是否进入下一轮评测',
      ask: '哪项判断方法更规范',
      right: '区分训练集、验证集和测试集，并结合任务目标选择评测指标',
      wrongOptions: ['只看训练集准确率就认定模型可用', '反复用测试集调参并报告最高结果', '忽略类别不平衡对指标的影响'],
      explanation: '模型评测要防止数据泄漏和指标误用，并让评测指标与真实任务目标一致。',
    },
    {
      scene: '人工智能产品上线后分析用户反馈并规划迭代',
      ask: '哪项运营方法更符合持续优化要求',
      right: '结合业务目标、模型指标和用户反馈形成可复核的迭代闭环',
      wrongOptions: ['只追求调用次数而忽略任务完成质量', '收到个别反馈后立即替换全部训练数据', '只记录正向反馈并删除失败样本'],
      explanation: '产品运营要同时观察业务效果、模型表现和用户反馈，再通过实验验证迭代是否有效。',
    },
  ] as const;
  const seedSource = `${question.id}:${question.questionNumber}:${variantSeed}:${Date.now()}`;
  const variantIndex = Math.abs(hashText(seedSource)) % similarQuestionVariants.length;
  const variant = similarQuestionVariants[variantIndex] ?? similarQuestionVariants[0];

  if (question.type === '判断') {
    const shouldUsePositiveAnswer = variantIndex % 2 === 0;
    return {
      question: `类似题（变体${variantIndex + 1}）：在${variant.scene}时，关于${question.knowledgePoint}，${shouldUsePositiveAnswer ? variant.right : variant.wrongOptions[0]}。判断对错。`,
      type: '判断',
      options: ['对', '错'],
      referenceAnswer: shouldUsePositiveAnswer ? '对' : '错',
      explanation: `${variant.explanation} 本题围绕 ${question.knowledgePoint}，重点检查是否准确识别原题同类边界。`,
    };
  }

  const options = [variant.right, ...variant.wrongOptions];
  const answerIndex = variantIndex % options.length;
  const rotatedOptions = [...options.slice(answerIndex), ...options.slice(0, answerIndex)];
  const referenceAnswer = String.fromCharCode('A'.charCodeAt(0) + rotatedOptions.indexOf(variant.right));

  return {
    question: `类似题（变体${variantIndex + 1}）：${variant.scene}时，围绕 ${question.knowledgePoint}，${variant.ask}？`,
    type: '单选',
    options: rotatedOptions,
    referenceAnswer,
    explanation: `${variant.explanation} 正确选项需要同时符合 ${question.knowledgePoint} 的场景、对象和处理动作。`,
  };
}

export function buildChapterSummary(chapter: string, questions: StudyQuestion[]): string {
  const knowledgePoints = [...new Set(questions.map((question) => question.knowledgePoint))].slice(0, 8);
  return `${chapter} 知识点总结：重点关注 ${knowledgePoints.join('、') || '当前章节核心概念'}。建议先刷未做题，再复刷错题和高频题，最后用模拟考试检验掌握情况。`;
}

export function buildMemoryAid(question: StudyQuestion, kind: MemoryAidKind): string {
  const memoryAidTitleMap: Record<MemoryAidKind, string> = {
    mnemonic: '口诀',
    analogy: '类比',
    speed: '速记法',
    knowledgeSummary: '知识点总结',
    cheatSheet: '考前小抄',
  };
  const title = memoryAidTitleMap[kind];
  const coreText = `${question.knowledgePoint}：先看定义，再看适用场景，最后排除和它边界相反的说法。`;
  const trapHint = buildQuestionTrapHint(question);

  if (kind === 'mnemonic') {
    return `${title}：定义场景先对齐，对象动作再排雷。\n用法：看到 ${question.knowledgePoint}，先问“它解决什么问题”，再核对参考答案 ${question.referenceAnswer}。\n易错点：${trapHint}`;
  }

  if (kind === 'analogy') {
    return `${title}：把 ${question.knowledgePoint} 当成人工智能训练流水线中的一个工位，依次确认输入数据、处理动作、输出结果和评测标准。\n${coreText}\n边界：${trapHint}`;
  }

  if (kind === 'speed') {
    return `${title}：题型 ${question.type}，先圈关键词“${question.knowledgePoint}”，再看选项是否偷换对象、场景或默认行为。\n答案锚点：${question.referenceAnswer}。`;
  }

  if (kind === 'cheatSheet') {
    return `${title}：\n1. 考点：${question.knowledgePoint}\n2. 章节：${question.chapter}\n3. 参考答案：${question.referenceAnswer}\n4. 易错：${trapHint}`;
  }

  return `${title}：${coreText}\n本题参考答案：${question.referenceAnswer}。\n复盘重点：${trapHint}`;
}

export function buildMistakeAnalysis(stats: Awaited<ReturnType<StudyRepository['getStats']>>, wrongQuestions: StudyQuestion[]): string {
  if (wrongQuestions.length === 0) {
    return '当前错题样本不足，暂时没有明显错因。建议先完成一组随机题或模拟考试，再生成错因分析。';
  }

  const unresolvedWrongTypeCounts = new Map<string, number>();
  for (const question of wrongQuestions) {
    unresolvedWrongTypeCounts.set(question.type, (unresolvedWrongTypeCounts.get(question.type) ?? 0) + question.state.wrongCount);
  }
  const topWrongType = [...unresolvedWrongTypeCounts.entries()].sort((left, right) => right[1] - left[1])[0];
  const topWeakPoint = stats.weakKnowledgePoints[0];
  const weakestChapter = stats.chapterAccuracy
    .filter((item) => item.answered > 0)
    .sort((left, right) => left.correctRate - right.correctRate)[0];
  const wrongQuestionPreview = wrongQuestions
    .slice(0, 5)
    .map((question) => `#${question.questionNumber} ${question.type}/${question.knowledgePoint}`)
    .join('；');
  const typeAdvice = topWrongType?.[0] === '多选'
    ? '你多选题失分更集中，建议开启“多选专项训练”，重点练漏选和干扰项排除。'
    : `你在${topWrongType?.[0] ?? '当前题型'}上失分较多，建议先做同题型专项，再回到混合训练。`;

  return [
    `待攻克错题样本：本次纳入 ${wrongQuestions.length} 道，${wrongQuestionPreview || '暂无可展示题号'}。`,
    `错因判断：${typeAdvice}`,
    topWeakPoint ? `薄弱知识点：${topWeakPoint.knowledgePoint}，历史错答 ${topWeakPoint.wrongCount} 次，已做 ${topWeakPoint.answered} 次。` : '薄弱知识点：当前样本有限，先扩大答题样本。',
    weakestChapter ? `薄弱章节：${weakestChapter.chapter}，当前正确率 ${weakestChapter.correctRate}%，建议先复盘该章节高频错题。` : '薄弱章节：当前章节样本有限，先完成至少一轮章节练习。',
    `总体表现：累计答题 ${stats.totalAnswered} 次，正确率 ${stats.correctRate}%，当前待攻克 ${stats.unresolvedWrongCount} 道，历史错答 ${stats.historicalWrongAnswerCount} 次。`,
    '训练建议：先复盘错题解析，再做 10-20 道同题型专项，最后用随机题验证是否还会漏选或误判。',
  ].join('\n');
}

export function buildAiStudyPlan(input: StudyPlanGenerationInput): string {
  const dailyQuestionTarget = Math.max(20, Math.ceil(input.totalQuestions / input.remainingDays));
  const reviewQuestionTarget = Math.ceil(dailyQuestionTarget * 0.4);
  const newQuestionTarget = Math.max(0, dailyQuestionTarget - reviewQuestionTarget);
  const mockExamCount = Math.max(1, Math.floor(input.remainingDays / 7));
  const weakPointText = input.stats.weakKnowledgePoints
    .slice(0, 3)
    .map((item) => `${item.knowledgePoint}(历史错答${item.wrongCount}次)`)
    .join('、') || '当前暂无明显薄弱点';
  const accuracyGap = Math.max(0, input.targetScore - input.stats.correctRate);

  return [
    `每日任务：每天 ${input.dailyHours} 小时，完成新题 ${newQuestionTarget} 道、待攻克错题/复习题 ${reviewQuestionTarget} 道，先处理 ${input.todayTask.todayDueCount} 道到期复习题。`,
    `每周目标：每周至少完成 ${dailyQuestionTarget * 6} 道题，当前正确率 ${input.stats.correctRate}%，距离目标约 ${accuracyGap} 分。`,
    `模拟考试安排：未来 ${input.remainingDays} 天安排 ${mockExamCount} 次模拟考试，最后 3 天只做复盘和高频题。`,
    `待攻克错题复习安排：优先处理 ${weakPointText}，答对后从待攻克队列移出，每次复盘记录“错因、正确边界、下次识别关键词”。`,
    `考前冲刺安排：最后阶段集中看高频题、错题、口诀和考前小抄，避免继续大量开新题。`,
  ].join('\n');
}

export async function runAiAssistant<T>(assistantCall: () => Promise<T> | undefined, fallback: () => T, taskName: string): Promise<T> {
  const startedAt = Date.now();
  try {
    const assistantResult = assistantCall();
    if (!assistantResult) {
      const fallbackResult = fallback();
      logger.info({ taskName, durationMs: Date.now() - startedAt, usedFallback: true }, 'AI assistant completed');
      return fallbackResult;
    }

    const result = await assistantResult;
    logger.info({ taskName, durationMs: Date.now() - startedAt, usedFallback: false }, 'AI assistant completed');
    return result;
  } catch (error) {
    const fallbackResult = fallback();
    logger.warn({ error, taskName, durationMs: Date.now() - startedAt, usedFallback: true }, 'AI assistant fallback used');
    return fallbackResult;
  }
}

function hashText(value: string): number {
  let hashValue = 0;
  for (const character of value) {
    hashValue = ((hashValue << 5) - hashValue + character.charCodeAt(0)) | 0;
  }
  return hashValue;
}

function buildQuestionTrapHint(question: StudyQuestion): string {
  if (question.type === '多选') {
    return '重点防漏选，逐个选项判断是否同时满足题干限定。';
  }

  if (question.type === '判断') {
    return '重点看绝对化表述和默认行为，遇到“必须、只能、所有”要回到定义核对。';
  }

  if (question.type === '填空') {
    return question.answerConstraint ? `注意答案格式：${question.answerConstraint}。` : '注意标准术语、大小写和缩写形式。';
  }

  return '重点排除偷换对象、场景或处理动作的干扰项。';
}
