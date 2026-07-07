import { COURSEWARE_CHAPTERS } from '@xqq-study/shared';
import type { DifficultyLevel, Question, QuestionClassification } from './types.js';

export const CHAPTERS = COURSEWARE_CHAPTERS;

type ChapterName = (typeof CHAPTERS)[number];
type ChapterKeyword = string | {
  term: string;
  weight: number;
};

interface ChapterRule {
  chapter: ChapterName;
  keywords: ChapterKeyword[];
}

const CHAPTER_RULES: ChapterRule[] = [
  {
    chapter: '企业网络安全综合案例',
    keywords: [
      { term: '企业综合案例', weight: 4 },
      { term: '企业网络安全综合案例', weight: 4 },
      { term: '综合案例', weight: 3 },
      { term: '大型企业网络安全部署', weight: 3 },
      { term: '企业网络安全方案', weight: 3 },
      { term: '安全需求', weight: 2 },
      { term: '方案设计', weight: 2 },
      { term: '通信网络设计', weight: 2 },
      { term: '边界区域设计', weight: 2 },
      { term: '计算环境设计', weight: 2 },
      { term: '管理中心设计', weight: 2 },
      '视频业务故障',
      'ASPF',
      '故障处理流程'
    ]
  },
  {
    chapter: '应急响应',
    keywords: [
      { term: '应急响应', weight: 4 },
      { term: 'WannaCry', weight: 4 },
      { term: 'HiSec Insight', weight: 3 },
      { term: '态势感知', weight: 3 },
      { term: '安全事件', weight: 3 },
      { term: '抑制阶段', weight: 3 },
      { term: '根除阶段', weight: 3 },
      { term: '恢复阶段', weight: 3 },
      { term: '总结阶段', weight: 3 },
      { term: '检测阶段', weight: 2 },
      { term: '日志分析', weight: 2 },
      { term: '溯源取证', weight: 2 },
      { term: '攻击溯源', weight: 2 },
      { term: 'PATH 环境变量', weight: 2 },
      { term: '$PATH', weight: 2 },
      'netstat',
      'top',
      'ps',
      'lastlog',
      'auth.log',
      'secure',
      'access.log',
      'crontab',
      'rc.local',
      '445端口',
      'Wireshark'
    ]
  },
  {
    chapter: '网络接入控制',
    keywords: [
      { term: '网络接入控制', weight: 4 },
      { term: '网络准入控制', weight: 4 },
      { term: 'Portal', weight: 3 },
      { term: 'MAC认证', weight: 3 },
      { term: 'MAC 认证', weight: 3 },
      { term: '802.1X', weight: 3 },
      { term: '802. 1X', weight: 3 },
      { term: 'NAC', weight: 3 },
      { term: 'iMaster', weight: 2 },
      'AAA',
      'RADIUS',
      'HWTACACS',
      'LDAP',
      'AD域',
      'Active Directory',
      '准入',
      '认证逃生',
      '授权VLAN',
      'WAC'
    ]
  },
  {
    chapter: 'SSL VPN 技术与应用',
    keywords: [
      { term: 'SSL VPN', weight: 4 },
      { term: 'SSL/TLS', weight: 3 },
      { term: '虚拟网关', weight: 2 },
      { term: 'Web代理', weight: 2 },
      { term: 'Web 代理', weight: 2 },
      { term: '文件共享', weight: 2 },
      { term: '端口转发', weight: 2 },
      { term: '网络扩展', weight: 2 },
      '网络资源',
      '移动办公',
      '出差员工'
    ]
  },
  {
    chapter: 'IPSec VPN 技术与应用',
    keywords: [
      { term: 'IPSec', weight: 4 },
      { term: 'IKE', weight: 2 },
      { term: 'IPSec SA', weight: 2 },
      { term: 'IKE SA', weight: 2 },
      { term: 'AH', weight: 2 },
      { term: 'ESP', weight: 2 },
      { term: 'NAT-T', weight: 2 },
      { term: 'NAT 穿越', weight: 2 },
      { term: 'DSVPN', weight: 2 },
      { term: 'L2TP', weight: 2 },
      { term: 'GRE', weight: 2 },
      'PKI',
      '证书',
      'CA',
      '加密',
      '隧道',
      '传输模式',
      'DPD'
    ]
  },
  {
    chapter: '内容安全过滤技术',
    keywords: [
      { term: '内容安全过滤', weight: 4 },
      { term: '内容过滤', weight: 3 },
      { term: 'URL过滤', weight: 3 },
      { term: 'URL 过滤', weight: 3 },
      { term: 'DNS过滤', weight: 3 },
      { term: 'DNS 过滤', weight: 3 },
      { term: '文件过滤', weight: 3 },
      { term: '邮件过滤', weight: 3 },
      { term: '应用行为控制', weight: 3 },
      { term: 'URL分类', weight: 2 },
      { term: 'URL 分类', weight: 2 },
      'URL',
      '安全配置文件',
      '关键字',
      '上传',
      '下载',
      '垃圾邮件',
      'RBL'
    ]
  },
  {
    chapter: '漏洞防御与渗透测试',
    keywords: [
      { term: '漏洞防御', weight: 4 },
      { term: '渗透测试', weight: 4 },
      { term: '网络攻击链', weight: 3 },
      { term: 'Linux 系统加固', weight: 3 },
      { term: '系统加固', weight: 3 },
      { term: 'WAF', weight: 3 },
      { term: 'IPS', weight: 3 },
      { term: '入侵防御', weight: 3 },
      { term: 'CVE', weight: 2 },
      { term: 'SQL注入', weight: 2 },
      { term: 'SQL 注入', weight: 2 },
      { term: 'XSS', weight: 2 },
      { term: 'Nmap', weight: 2 },
      { term: 'Metasploit', weight: 2 },
      { term: 'Kali', weight: 2 },
      '签名',
      '特征库',
      '漏洞',
      '零日',
      '弱口令',
      '缓冲区溢出',
      '木马',
      '僵尸网络',
      '钓鱼',
      '恶意域名',
      '口令策略',
      '服务启动管理',
      '补丁管理',
      'Tcpdump'
    ]
  },
  {
    chapter: '网络攻击与防范',
    keywords: [
      { term: '网络攻击与防范', weight: 4 },
      { term: 'DDoS', weight: 3 },
      { term: 'Anti-DDoS', weight: 3 },
      { term: 'AntiDDoS', weight: 3 },
      { term: 'Flood', weight: 3 },
      { term: 'SYN Flood', weight: 3 },
      { term: 'UDP Flood', weight: 3 },
      { term: 'ICMP Flood', weight: 3 },
      { term: 'HTTP Flood', weight: 3 },
      { term: '单包攻击', weight: 2 },
      { term: '扫描类攻击', weight: 2 },
      { term: '畸形报文', weight: 2 },
      { term: '特殊报文', weight: 2 },
      { term: '攻击防范', weight: 2 },
      '清洗',
      '引流',
      '虚假源',
      '异常流量',
      '会话检查'
    ]
  },
  {
    chapter: '防火墙高可靠性技术',
    keywords: [
      { term: '防火墙高可靠性', weight: 4 },
      { term: '高可靠性技术', weight: 3 },
      { term: '双机热备', weight: 3 },
      { term: '负载分担', weight: 2 },
      { term: '故障切换', weight: 2 },
      '主备',
      'VRRP',
      'VGMP',
      'HRP',
      '心跳',
      '会话备份',
      '状态同步',
      'BFD',
      'Eth-Trunk',
      'Link-Group',
      'Bypass',
      '免费 ARP'
    ]
  },
  {
    chapter: '防火墙流量管理',
    keywords: [
      { term: '防火墙流量管理', weight: 4 },
      { term: '带宽管理', weight: 3 },
      { term: '配额控制', weight: 3 },
      { term: '流量管理', weight: 3 },
      { term: '带宽策略', weight: 2 },
      { term: '带宽通道', weight: 2 },
      { term: '接口带宽', weight: 2 },
      { term: '保证带宽', weight: 2 },
      { term: '最大带宽', weight: 2 },
      'QoS',
      'DSCP',
      '限速',
      '优先级',
      '流量分类',
      '连接数限制'
    ]
  },
  {
    chapter: '防火墙虚拟系统',
    keywords: [
      { term: '防火墙虚拟系统', weight: 4 },
      { term: '虚拟系统', weight: 4 },
      { term: 'Virtual-if', weight: 3 },
      { term: '根系统', weight: 2 },
      { term: '资源类', weight: 2 },
      { term: '资源分配', weight: 2 },
      '虚拟化',
      'VPN实例',
      '多租户',
      '虚拟接口',
      '虚拟链路',
      'VSYS'
    ]
  },
  {
    chapter: '防火墙智能选路',
    keywords: [
      { term: '防火墙智能选路', weight: 4 },
      { term: '智能选路', weight: 4 },
      { term: '全局选路', weight: 3 },
      { term: '策略路由', weight: 3 },
      { term: 'PBR', weight: 3 },
      { term: '源进源出', weight: 3 },
      { term: '智能DNS', weight: 3 },
      { term: '智能 DNS', weight: 3 },
      { term: '多出口', weight: 2 },
      { term: '链路质量', weight: 2 },
      'NAT',
      'NAPT',
      'NAT Server',
      'ISP',
      'DNS',
      '健康检查',
      '等价路由'
    ]
  }
];

const ERROR_PRONE_TERMS = ['错误的是', '不属于', '不包括', '无法', '只', '必须', '默认', '推荐', '不支持'];
const IMPORTANT_TERMS = ['协议', '机制', '配置', '顺序', '部署', '场景', '产品能力', '诊断', '命令', '默认', '推荐', '组网'];
const HIGH_FREQUENCY_CHAPTERS = new Set<ChapterName>([
  'IPSec VPN 技术与应用',
  'SSL VPN 技术与应用',
  '网络接入控制',
  '网络攻击与防范',
  '漏洞防御与渗透测试',
  '内容安全过滤技术',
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

interface ValidateClassificationCoverageOptions {
  validateChapter?: boolean;
}

export function validateClassificationCoverage(
  questions: Pick<Question, 'questionNumber'>[],
  classificationItems: QuestionClassification[],
  options: ValidateClassificationCoverageOptions = {},
): void {
  const shouldValidateChapter = options.validateChapter ?? true;
  const expectedQuestionNumbers = new Set(questions.map((question) => question.questionNumber));
  const seenQuestionNumbers = new Set<number>();

  for (const classificationItem of classificationItems) {
    if (!expectedQuestionNumbers.has(classificationItem.questionNumber)) {
      throw new Error(`classification contains unknown question ${classificationItem.questionNumber}`);
    }
    if (seenQuestionNumbers.has(classificationItem.questionNumber)) {
      throw new Error(`classification duplicates question ${classificationItem.questionNumber}`);
    }
    if (shouldValidateChapter && !CHAPTERS.includes(classificationItem.chapter as ChapterName)) {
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
  const normalizedSearchableText = searchableText.toLocaleLowerCase();
  const chapterScores = CHAPTER_RULES.map((rule) => {
    const matchedTerms: string[] = [];
    let score = 0;

    for (const keyword of rule.keywords) {
      const chapterKeyword = normalizeChapterKeyword(keyword);
      if (!searchableTextIncludesTerm(searchableText, normalizedSearchableText, chapterKeyword.term)) {
        continue;
      }
      matchedTerms.push(chapterKeyword.term);
      score += chapterKeyword.weight;
    }

    return {
      chapter: rule.chapter,
      matchedTerms,
      score
    };
  }).sort((left, right) => right.score - left.score);

  const bestMatch = chapterScores[0];
  const selectedChapter = bestMatch && bestMatch.score > 0 ? bestMatch.chapter : '企业网络安全综合案例';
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

function normalizeChapterKeyword(keyword: ChapterKeyword): { term: string; weight: number } {
  if (typeof keyword === 'string') {
    return { term: keyword, weight: 1 };
  }
  return keyword;
}

function searchableTextIncludesTerm(searchableText: string, normalizedSearchableText: string, term: string): boolean {
  if (/^[a-z0-9]+$/iu.test(term)) {
    return new RegExp(`(?<![a-z0-9])${escapeRegExp(term)}(?![a-z0-9])`, 'iu').test(searchableText);
  }

  return normalizedSearchableText.includes(term.toLocaleLowerCase());
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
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
