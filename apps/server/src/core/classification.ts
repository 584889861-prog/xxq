import type { DifficultyLevel, Question, QuestionClassification } from './types.js';

export const CHAPTERS = [
  '防火墙基础与安全区域',
  '安全策略与访问控制',
  '路由选路、NAT 与智能 DNS',
  'VPN 与密码学隧道',
  '高可靠性与双机热备',
  '虚拟系统与资源管理',
  '带宽管理与 QoS',
  '身份认证与准入控制',
  '内容安全与上网行为管控',
  '入侵防御、漏洞与攻击基础',
  'DDoS 与流量清洗',
  'WAF、云安全与安全产品场景',
  '威胁检测、沙箱与安全联动',
  '日志审计、主机运维与诊断',
] as const;

type ChapterName = (typeof CHAPTERS)[number];

interface ChapterRule {
  chapter: ChapterName;
  keywords: string[];
}

const CHAPTER_RULES: ChapterRule[] = [
  {
    chapter: 'VPN 与密码学隧道',
    keywords: ['IPSec', 'IKE', 'SA', 'AH', 'ESP', 'NAT-T', 'DSVPN', 'SSL VPN', 'L2TP', 'GRE', 'PKI', '证书', 'CA', '加密', '隧道', '传输模式']
  },
  {
    chapter: '身份认证与准入控制',
    keywords: ['Portal', 'MAC认证', 'MAC 认证', '802.1X', '802. 1X', 'NAC', 'AAA', 'RADIUS', 'LDAP', 'AD域', 'Active Directory', 'iMaster', '准入', '认证逃生', '授权VLAN']
  },
  {
    chapter: 'DDoS 与流量清洗',
    keywords: ['DDoS', 'Anti-DDoS', 'Flood', 'SYN Flood', 'UDP Flood', 'ICMP Flood', 'HTTP Flood', '清洗', '引流', '虚假源', '异常流量', '会话检查']
  },
  {
    chapter: '高可靠性与双机热备',
    keywords: ['双机热备', '主备', '负载分担', 'VRRP', 'VGMP', 'HRP', '心跳', '会话备份', '状态同步', 'BFD', 'Eth-Trunk', 'Link-Group', 'Bypass', '故障切换']
  },
  {
    chapter: '安全策略与访问控制',
    keywords: ['安全策略', 'ACL', '策略匹配', '策略命中', 'permit', 'deny', '源地址', '目的地址', '黑名单', '白名单', '访问控制', '父子策略']
  },
  {
    chapter: '路由选路、NAT 与智能 DNS',
    keywords: ['NAT', 'NAPT', 'NAT Server', '路由', '策略路由', '静态路由', '智能选路', '源进源出', 'ISP', '多出口', '智能DNS', 'DNS']
  },
  {
    chapter: '内容安全与上网行为管控',
    keywords: ['URL', 'DNS过滤', '内容过滤', '文件过滤', '邮件过滤', '反病毒', '应用控制', '安全配置文件', '关键字', '上传', '下载']
  },
  {
    chapter: '入侵防御、漏洞与攻击基础',
    keywords: ['IPS', '入侵防御', '签名', '特征库', '漏洞', '零日', 'SQL注入', 'SQL 注入', 'XSS', '扫描', '木马', '僵尸网络', '钓鱼', '恶意域名']
  },
  {
    chapter: 'WAF、云安全与安全产品场景',
    keywords: ['WAF', '云WAF', 'HSS', 'CFW', 'EdgeFW', 'DBSS', '云数据中心', '云服务器', '网站防护', '数据库防护', '安全产品']
  },
  {
    chapter: '威胁检测、沙箱与安全联动',
    keywords: ['HiSec', 'CIS', 'FireHunter', '沙箱', 'APT', '威胁情报', '诱捕', '采集器', '分析器', '态势感知', '联动']
  },
  {
    chapter: '虚拟系统与资源管理',
    keywords: ['虚拟系统', '根系统', 'Virtual-if', 'VPN实例', '资源类', '资源分配', '多租户', '虚拟接口']
  },
  {
    chapter: '带宽管理与 QoS',
    keywords: ['带宽', 'QoS', 'DSCP', '限速', '优先级', '流量分类', '保证带宽', '最大带宽', '带宽通道']
  },
  {
    chapter: '日志审计、主机运维与诊断',
    keywords: ['日志', '审计', '告警', 'display', 'debug', 'netstat', 'top', 'messages', 'tracert', '诊断', '应急响应', '主机']
  },
  {
    chapter: '防火墙基础与安全区域',
    keywords: ['防火墙', '接口', '透明模式', '安全区域', 'Trust', 'Untrust', 'DMZ', '会话', '状态检测', '二层', '三层']
  }
];

const ERROR_PRONE_TERMS = ['错误的是', '不属于', '不包括', '无法', '只', '必须', '默认', '推荐', '不支持'];
const IMPORTANT_TERMS = ['协议', '机制', '配置', '顺序', '部署', '场景', '产品能力', '诊断', '命令', '默认', '推荐', '组网'];
const HIGH_FREQUENCY_CHAPTERS = new Set<ChapterName>([
  'VPN 与密码学隧道',
  '身份认证与准入控制',
  'DDoS 与流量清洗',
  '入侵防御、漏洞与攻击基础',
  '内容安全与上网行为管控',
  '安全策略与访问控制',
]);

export function buildHeuristicClassification(questions: Question[]): QuestionClassification[] {
  const firstPassClassification = questions.map((question) => classifyQuestion(question));
  const knowledgePointCounts = countKnowledgePoints(firstPassClassification);

  return firstPassClassification.map((classification) => {
    const tags = new Set(classification.tags);
    if ((knowledgePointCounts.get(classification.knowledgePoint) ?? 0) >= 3) {
      tags.add('高频');
    }

    return {
      ...classification,
      tags: [...tags]
    };
  });
}

export function validateClassificationCoverage(
  questions: Pick<Question, 'questionNumber'>[],
  classificationItems: QuestionClassification[]
): void {
  const expectedQuestionNumbers = new Set(questions.map((question) => question.questionNumber));
  const seenQuestionNumbers = new Set<number>();

  for (const classificationItem of classificationItems) {
    if (!expectedQuestionNumbers.has(classificationItem.questionNumber)) {
      throw new Error(`classification contains unknown question ${classificationItem.questionNumber}`);
    }
    if (seenQuestionNumbers.has(classificationItem.questionNumber)) {
      throw new Error(`classification duplicates question ${classificationItem.questionNumber}`);
    }
    if (!CHAPTERS.includes(classificationItem.chapter as ChapterName)) {
      throw new Error(`classification uses invalid chapter for question ${classificationItem.questionNumber}`);
    }
    if (classificationItem.knowledgePoint.trim().length === 0) {
      throw new Error(`classification has empty knowledge point for question ${classificationItem.questionNumber}`);
    }
    seenQuestionNumbers.add(classificationItem.questionNumber);
  }

  for (const expectedQuestionNumber of expectedQuestionNumbers) {
    if (!seenQuestionNumbers.has(expectedQuestionNumber)) {
      throw new Error(`classification missing question ${expectedQuestionNumber}`);
    }
  }
}

function classifyQuestion(question: Question): QuestionClassification {
  const searchableText = buildSearchableText(question);
  const chapterScores = CHAPTER_RULES.map((rule) => {
    const matchedTerms = rule.keywords.filter((keyword) => searchableText.toLocaleLowerCase().includes(keyword.toLocaleLowerCase()));
    return {
      chapter: rule.chapter,
      matchedTerms,
      score: matchedTerms.length
    };
  }).sort((left, right) => right.score - left.score);

  const bestMatch = chapterScores[0];
  const selectedChapter = bestMatch && bestMatch.score > 0 ? bestMatch.chapter : '防火墙基础与安全区域';
  const matchedTerms = bestMatch?.matchedTerms ?? [];
  const difficulty = inferDifficulty(question, searchableText);
  const knowledgePoint = buildKnowledgePoint(question, selectedChapter, matchedTerms);
  const tags = inferTags(question, searchableText, selectedChapter, difficulty);

  return {
    questionNumber: question.questionNumber,
    chapter: selectedChapter,
    knowledgePoint,
    tags,
    difficulty,
    matchedTerms,
    sourceField: question.explanation.length > 0 ? 'explanation' : 'question',
    secondaryChapter: chapterScores[1] && chapterScores[1].score > 0 ? chapterScores[1].chapter : null,
    confidence: Math.min(1, Math.max(0.35, (bestMatch?.score ?? 0) / 4))
  };
}

function buildSearchableText(question: Question): string {
  const correctOptionText = question.options
    .filter((option) => option.isReference)
    .map((option) => option.text)
    .join(' ');

  return [
    question.explanation,
    question.question,
    correctOptionText,
    question.answerText
  ].join(' ');
}

function buildKnowledgePoint(question: Question, chapter: ChapterName, matchedTerms: string[]): string {
  const directTopicMatch = question.question.match(/(?:关于|对于|使用|采用|配置|实现)([^，。?？,]{2,24})/u);
  const topicFromQuestion = directTopicMatch?.[1]?.replace(/[“”"']/gu, '').trim();
  const primaryTerm = matchedTerms[0] ?? topicFromQuestion ?? chapter.replace(/[、与]/gu, '').slice(0, 10);
  const action = inferQuestionAction(question.question);
  const rawKnowledgePoint = `${primaryTerm}${action}`;

  return normalizeKnowledgePoint(rawKnowledgePoint);
}

function inferQuestionAction(questionText: string): string {
  if (questionText.includes('流程') || questionText.includes('顺序')) {
    return '流程顺序';
  }
  if (questionText.includes('场景') || questionText.includes('组网')) {
    return '场景辨析';
  }
  if (questionText.includes('配置') || questionText.includes('命令')) {
    return '配置命令';
  }
  if (questionText.includes('默认') || questionText.includes('缺省')) {
    return '默认行为';
  }
  if (questionText.includes('错误') || questionText.includes('不支持')) {
    return '易错辨析';
  }
  if (questionText.includes('对应') || questionText.includes('匹配')) {
    return '概念匹配';
  }
  return '核心概念';
}

function normalizeKnowledgePoint(knowledgePoint: string): string {
  return knowledgePoint
    .replace(/IPSec VPN/giu, 'IPSec')
    .replace(/NAT-T/giu, 'NAT穿越')
    .replace(/URL过滤/gu, 'URL分类')
    .replace(/802\. 1X/gu, '802.1X')
    .replace(/Active Directory/giu, 'AD域')
    .replace(/\s+/gu, '')
    .slice(0, 40);
}

function inferDifficulty(question: Question, searchableText: string): DifficultyLevel {
  if (question.type === '拖拽' || question.type === '连线') {
    return '困难';
  }
  if (question.type === '填空' && /英文|缩写|全大写|全小写/u.test(question.answerConstraint ?? question.question)) {
    return '困难';
  }
  if (/IPSec|IKE|SA|AH|ESP|Portal|VGMP|HRP|Anti-DDoS|清洗顺序/u.test(searchableText)) {
    return question.type === '判断' ? '中等' : '困难';
  }
  if (question.type === '多选' || question.images.length > 0 || /配置|部署|协议字段|场景|组网/u.test(searchableText)) {
    return '中等';
  }
  return '简单';
}

function inferTags(question: Question, searchableText: string, chapter: ChapterName, difficulty: DifficultyLevel): string[] {
  const tags = new Set<string>();

  if (HIGH_FREQUENCY_CHAPTERS.has(chapter)) {
    tags.add('高频');
  }
  if (IMPORTANT_TERMS.some((term) => searchableText.includes(term))) {
    tags.add('重点');
  }
  if (
    ERROR_PRONE_TERMS.some((term) => question.question.includes(term)) ||
    question.type === '多选' ||
    question.type === '填空' ||
    question.type === '拖拽' ||
    question.type === '连线' ||
    (question.explanation.length === 0 && question.images.length > 0) ||
    difficulty === '困难'
  ) {
    tags.add('易错');
  }

  if (tags.size === 0) {
    tags.add('重点');
  }

  return [...tags];
}

function countKnowledgePoints(classificationItems: QuestionClassification[]): Map<string, number> {
  const knowledgePointCounts = new Map<string, number>();

  for (const classificationItem of classificationItems) {
    knowledgePointCounts.set(
      classificationItem.knowledgePoint,
      (knowledgePointCounts.get(classificationItem.knowledgePoint) ?? 0) + 1
    );
  }

  return knowledgePointCounts;
}
