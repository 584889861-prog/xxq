import type { LearningCenterSourceSummary, LearningCoursewareEvidence } from '@xqq-study/shared';

export interface LearningTopicDefinition {
  topicKey: string;
  topicName: string;
  examWeightPercent: number;
  matchTerms: string[];
}

interface LearningCoursewareEvidenceRule extends LearningCoursewareEvidence {
  matchTerms: string[];
}

export const LEARNING_PRACTICE_LIMIT = 20;
export const VERSION_SOURCE_NAME = 'HCIP-Security V4.0 版本说明.pdf';

export const LEARNING_TOPIC_DEFINITIONS: LearningTopicDefinition[] = [
  {
    topicKey: 'firewall-basics',
    topicName: '防火墙基础与安全区域',
    examWeightPercent: 8,
    matchTerms: ['防火墙基础', '安全区域', '状态检测', '会话表', '包过滤'],
  },
  {
    topicKey: 'security-policy',
    topicName: '防火墙安全策略',
    examWeightPercent: 10,
    matchTerms: ['安全策略', '策略匹配', 'nat', '地址转换', '域间策略'],
  },
  {
    topicKey: 'user-management-virtual-system',
    topicName: '用户管理与虚拟系统',
    examWeightPercent: 11,
    matchTerms: ['用户管理', '虚拟系统', '认证域', '在线用户', '管理员'],
  },
  {
    topicKey: 'high-availability-bandwidth',
    topicName: '高可靠性与带宽管理',
    examWeightPercent: 8,
    matchTerms: ['高可靠', '双机热备', 'hrp', '链路探测', '带宽管理', '智能选路'],
  },
  {
    topicKey: 'ipsec-vpn',
    topicName: 'IPSec VPN 技术与应用',
    examWeightPercent: 13,
    matchTerms: ['ipsec', 'ike', 'vpn', '隧道', 'ah', 'esp', 'sa'],
  },
  {
    topicKey: 'ssl-vpn',
    topicName: 'SSL VPN 技术与应用',
    examWeightPercent: 8,
    matchTerms: ['sslvpn', 'ssl vpn', '虚拟网关', '网络扩展', 'web代理'],
  },
  {
    topicKey: 'attack-defense',
    topicName: '网络攻击与防范',
    examWeightPercent: 13,
    matchTerms: ['攻击', '防范', 'ddos', 'flood', '扫描', '异常流量', '入侵'],
  },
  {
    topicKey: 'content-security',
    topicName: '内容安全过滤与防病毒',
    examWeightPercent: 10,
    matchTerms: ['内容安全', 'url过滤', '邮件过滤', '文件过滤', '应用行为控制', '防病毒'],
  },
  {
    topicKey: 'access-control',
    topicName: '网络接入控制',
    examWeightPercent: 15,
    matchTerms: ['接入控制', 'radius', 'ldap', '802.1x', 'portal', 'nac', 'mac认证', 'aaa'],
  },
  {
    topicKey: 'campus-security',
    topicName: '园区网安全解决方案',
    examWeightPercent: 4,
    matchTerms: ['园区网', '终端安全', '准入控制', '安全解决方案'],
  },
];

const FALLBACK_TOPIC: LearningTopicDefinition = {
  topicKey: 'question-bank-supplement',
  topicName: '题库补充知识',
  examWeightPercent: 0,
  matchTerms: [],
};

const COURSEWARE_EVIDENCE_LIBRARY: LearningCoursewareEvidenceRule[] = [
  {
    documentName: '01 防火墙基础技术.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 8,
    snippet: '防火墙通过安全区域、会话状态和访问控制策略组织流量转发与安全检查。',
    matchTerms: ['防火墙基础', '安全区域', '状态检测', '会话表', '包过滤'],
  },
  {
    documentName: '02 防火墙高可靠性技术.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 31,
    snippet: '双机热备通过主备状态、会话同步和链路监测保障业务连续性。',
    matchTerms: ['高可靠', '双机热备', 'hrp', '会话同步', '链路探测'],
  },
  {
    documentName: '03 防火墙用户管理技术.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 42,
    snippet: '用户管理围绕认证域、用户组、在线用户和策略引用建立访问身份。',
    matchTerms: ['用户管理', '认证域', '用户组', '在线用户'],
  },
  {
    documentName: '04 防火墙虚拟系统.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 17,
    snippet: '虚拟系统将一台防火墙划分为多个逻辑安全实例，分别承载资源和策略。',
    matchTerms: ['虚拟系统', 'vsys', '资源分配'],
  },
  {
    documentName: '05 防火墙安全策略.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 25,
    snippet: '安全策略根据源目区域、地址、服务和用户等条件进行匹配并决定动作。',
    matchTerms: ['安全策略', '策略匹配', '域间策略', '动作'],
  },
  {
    documentName: '06 IPSec VPN技术应用.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 23,
    snippet: 'IKE SA 保护协商过程，IPSec SA 保护数据流量，AH/ESP 提供完整性和加密能力。',
    matchTerms: ['ipsec', 'ike', 'vpn', '隧道', 'ah', 'esp', 'sa'],
  },
  {
    documentName: '07 SSL VPN技术与应用.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 19,
    snippet: 'SSL VPN 通过虚拟网关、角色授权和网络扩展向远程用户发布内网资源。',
    matchTerms: ['sslvpn', 'ssl vpn', '虚拟网关', '网络扩展', 'web代理'],
  },
  {
    documentName: '08 网络攻击与防范.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 14,
    snippet: '网络攻击防范重点识别 Flood、扫描和异常连接行为，并联动安全策略拦截。',
    matchTerms: ['攻击', '防范', 'ddos', 'flood', '扫描', '异常流量', '入侵'],
  },
  {
    documentName: '09 防火墙带宽管理.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 12,
    snippet: '带宽管理通过流量分类、通道和限速保障关键业务优先使用链路资源。',
    matchTerms: ['带宽管理', '限速', '通道', '流量分类'],
  },
  {
    documentName: '10 内容安全过滤技术.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 27,
    snippet: '内容安全过滤覆盖 URL、邮件、文件和应用行为，常与安全策略联动生效。',
    matchTerms: ['内容安全', 'url过滤', '邮件过滤', '文件过滤', '应用行为控制'],
  },
  {
    documentName: '11 防病毒技术应用.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 16,
    snippet: '防病毒检测依托病毒特征库和协议解析，对文件传输与邮件内容进行查杀。',
    matchTerms: ['防病毒', '病毒', '特征库', '查杀'],
  },
  {
    documentName: '12 网络接入控制.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 11,
    snippet: '网络接入控制结合 RADIUS、LDAP、Portal、802.1X 和 MAC 认证完成准入校验。',
    matchTerms: ['接入控制', 'radius', 'ldap', '802.1x', 'portal', 'nac', 'mac认证', 'aaa'],
  },
  {
    documentName: '13 园区网安全解决方案.pptx',
    sourceType: 'pptx',
    unitType: 'slide',
    unitNumber: 9,
    snippet: '园区网安全方案把边界防护、终端准入和用户身份统一到分层安全架构中。',
    matchTerms: ['园区网', '终端安全', '准入控制', '安全解决方案'],
  },
  {
    documentName: 'HCIP-Security V4.0 培训教材.pdf',
    sourceType: 'pdf',
    unitType: 'page',
    unitNumber: 1,
    snippet: '培训教材按章节覆盖防火墙、VPN、攻击防范、内容安全和接入控制等考试知识。',
    matchTerms: [],
  },
  {
    documentName: VERSION_SOURCE_NAME,
    sourceType: 'pdf',
    unitType: 'page',
    unitNumber: 6,
    snippet: '版本说明中的考点变更说明用于确定各专题在 V4.0 考试中的占比。',
    matchTerms: ['版本说明', '考点变更', '考试占比'],
  },
];

export const LEARNING_CENTER_SOURCE_SUMMARY: LearningCenterSourceSummary = {
  generatedAt: '2026-06-27T00:00:00.000+08:00',
  versionSourceName: VERSION_SOURCE_NAME,
  coursewareDocumentCount: new Set(COURSEWARE_EVIDENCE_LIBRARY.map((item) => item.documentName)).size,
  coursewareUnitCount: COURSEWARE_EVIDENCE_LIBRARY.length,
};

export function resolveLearningTopic(chapter: string, knowledgePoint: string): LearningTopicDefinition {
  const normalizedText = `${chapter} ${knowledgePoint}`.toLowerCase();
  return LEARNING_TOPIC_DEFINITIONS.find((topic) => (
    topic.matchTerms.some((term) => normalizedText.includes(term.toLowerCase()))
  )) ?? FALLBACK_TOPIC;
}

export function resolveCoursewareEvidence(chapter: string, knowledgePoint: string): LearningCoursewareEvidence[] {
  const normalizedText = `${chapter} ${knowledgePoint}`.toLowerCase();
  const matchedEvidence = COURSEWARE_EVIDENCE_LIBRARY
    .filter((evidence) => evidence.matchTerms.some((term) => normalizedText.includes(term.toLowerCase())))
    .slice(0, 2)
    .map(toPublicCoursewareEvidence);

  if (matchedEvidence.length > 0) {
    return matchedEvidence;
  }

  const fallbackEvidence = COURSEWARE_EVIDENCE_LIBRARY.find((evidence) => evidence.documentName === 'HCIP-Security V4.0 培训教材.pdf');
  return fallbackEvidence ? [toPublicCoursewareEvidence(fallbackEvidence)] : [];
}

function toPublicCoursewareEvidence(evidence: LearningCoursewareEvidenceRule): LearningCoursewareEvidence {
  const { matchTerms: _matchTerms, ...publicEvidence } = evidence;
  return publicEvidence;
}
