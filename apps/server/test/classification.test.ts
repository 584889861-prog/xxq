import { describe, expect, it } from 'vitest';
import { buildHeuristicClassification, validateClassificationCoverage } from '../src/core/classification.js';
import { loadQuestionBankFromFile } from '../src/core/question-bank.js';

const RAW_BANK_FILE = new URL('../../../data/raw/xiaoqiqiao_1337_questions_with_images.json', import.meta.url);
const COURSEWARE_CHAPTER_NAMES = [
  '防火墙高可靠性技术',
  '防火墙流量管理',
  '防火墙虚拟系统',
  '防火墙智能选路',
  'IPSec VPN 技术与应用',
  'SSL VPN 技术与应用',
  '网络攻击与防范',
  '漏洞防御与渗透测试',
  '内容安全过滤技术',
  '应急响应',
  '网络接入控制',
  '企业网络安全综合案例',
] as const;

describe('classification', () => {
  it('generates a complete chapter and knowledge point mapping for every question', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const classification = buildHeuristicClassification(questionBank.questions);

    expect(classification).toHaveLength(910);
    expect(() => validateClassificationCoverage(questionBank.questions, classification)).not.toThrow();
    expect(classification.every((item) => item.chapter.length > 0)).toBe(true);
    expect(classification.every((item) => item.knowledgePoint.length > 0)).toBe(true);
    expect([...new Set(classification.map((item) => item.chapter))].sort()).toEqual([...COURSEWARE_CHAPTER_NAMES].sort());
  });

  it('maps representative questions to the matching courseware chapters', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const classificationByQuestionNumber = new Map(
      buildHeuristicClassification(questionBank.questions).map((item) => [item.questionNumber, item]),
    );

    expect(classificationByQuestionNumber.get(1)?.chapter).toBe('IPSec VPN 技术与应用');
    expect(classificationByQuestionNumber.get(7)?.chapter).toBe('防火墙流量管理');
    expect(classificationByQuestionNumber.get(48)?.chapter).toBe('网络接入控制');
    expect(classificationByQuestionNumber.get(780)?.chapter).toBe('应急响应');
  });

  it('rejects missing question numbers and empty knowledge points', () => {
    const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
    const classification = buildHeuristicClassification(questionBank.questions).slice(1);
    classification[0] = { ...classification[0]!, knowledgePoint: '' };

    expect(() => validateClassificationCoverage(questionBank.questions, classification)).toThrow(/classification/i);
  });
});
