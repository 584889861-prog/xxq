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
      scene: '实际部署前检查配置边界',
      ask: '哪项说法最符合该知识点的正确处理方式',
      right: '先确认适用场景，再匹配策略或协议行为',
      wrongOptions: ['只看设备型号即可判断', '忽略已有会话或路由状态', '把相邻模块的默认行为直接套用'],
      explanation: '这类题通常考适用场景和边界条件，先定位对象，再排除偷换场景的选项。',
    },
    {
      scene: '故障排查时定位业务不通原因',
      ask: '优先排查哪一类因素最合理',
      right: '检查流量是否命中对应策略、路由或隧道条件',
      wrongOptions: ['直接认定是物理链路故障', '先删除全部安全策略', '默认所有高频题答案都相同'],
      explanation: '排障题要按流量路径思考，关注命中条件、转发路径和安全处理动作。',
    },
    {
      scene: '考前复盘易混概念',
      ask: '下面哪项最不容易和其他概念混淆',
      right: '把对象、动作、前提条件三者同时核对',
      wrongOptions: ['只背关键词不看题干限定', '把判断题结论直接迁移到单选题', '忽略题目中的例外条件'],
      explanation: '复盘题重点是防止关键词误导，要把对象、动作和条件一起看。',
    },
    {
      scene: '管理员调整安全策略后验证结果',
      ask: '哪项验证方法更符合规范',
      right: '结合策略命中、日志记录和业务流量结果一起验证',
      wrongOptions: ['只看界面是否保存成功', '只验证一条无关流量', '关闭日志以避免干扰判断'],
      explanation: '配置类题不能只看是否保存，要结合命中、日志和实际业务结果综合判断。',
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
    return `${title}：把 ${question.knowledgePoint} 当成安全体系里的“规则开关”，题目问的就是开关何时打开、打开后保护什么。\n${coreText}\n边界：${trapHint}`;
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
