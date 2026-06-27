import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIRECTORY, '..');
const ROOT_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'xiaoqiqiao_1337_questions_with_images.json');
const RAW_QUESTION_BANK_PATH = path.join(PROJECT_ROOT, 'data', 'raw', 'xiaoqiqiao_1337_questions_with_images.json');
const CLASSIFICATION_PATH = path.join(PROJECT_ROOT, 'data', 'classified', 'question-classification.json');
const DEPLOY_UPDATE_PATH = path.join(PROJECT_ROOT, 'deploy', 'question-explanation-updates.json');
const EXPECTED_QUESTION_COUNT = 910;
const EXAM_ID = 1337;
const GENERATED_BY = 'scripts/rewrite-question-explanations.mjs';
const QUESTION_IMAGE_PUBLIC_PATH_PREFIX = '/question-images/';
const REQUIRED_HEADINGS = ['考点：', '选项区别：', '为什么这样选：', '记忆方法：', '易错点：'];
const BANNED_EMPTY_PHRASES = [
  '符合题干限定范围',
  '超出范围或条件不完整',
  '对象、动作和场景',
  '对象、条件或动作少了一环',
  '最贴合题干限定',
  '范围或条件不满足',
  '表述可成立，用来排除',
  '题干整句成立才选',
];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const OPTION_PREVIEW_LENGTH = 58;
const EXISTING_EXPLANATION_PREVIEW_LENGTH = 180;
const MAX_OPTION_ANALYSIS_COUNT = 8;

const DOMAIN_HINTS = [
  {
    pattern: /IPSec|IPsec|IKE|ESP|AH|VPN|NAT穿越|GRE|SA|隧道|证书|PKI|加密|对称密钥|非对称|Keepalive/u,
    focus: '隧道协商、封装方式、认证方式和流量转发边界',
    memory: 'IPSec 题按“协商 IKE/SA、封装 AH/ESP、穿越 NAT、回到路由/策略”四步排查。',
    trap: '容易把 AH 与 ESP、传输模式与隧道模式、点到点与点到多点、隧道故障与路由故障混为一谈。'
  },
  {
    pattern: /虚拟系统|根系统|资源类|Console|管理口|管理员|引流表/u,
    focus: '根系统与虚拟系统的资源归属、管理边界和分流规则',
    memory: '虚拟系统先分清“谁拥有资源、谁能管理设备、报文归哪个系统”。',
    trap: '最容易把根系统能力下放给虚拟系统，或把管理口、Console、系统升级这类设备级操作看成普通业务资源。'
  },
  {
    pattern: /双机热备|HRP|主备|负载分担|VRRP|BFD|Eth-Trunk|Bypass|心跳|抢占/u,
    focus: '设备级高可靠、链路级高可靠、状态同步和切换条件',
    memory: '高可靠题按“设备、链路、状态、切换触发”四类归位。',
    trap: '常见误区是把 VRRP、BFD、Eth-Trunk、HRP 的职责互相替换，或忽略主备/负载分担模式差异。'
  },
  {
    pattern: /NAT|Server-map|智能DNS|策略路由|全局选路|路由|ISP|DNS|缺省路由|出接口/u,
    focus: '地址转换、会话映射、选路条件和 DNS 回应改写流程',
    memory: 'NAT/选路题先看原始报文，再看转换表项，最后看回程和命中条件。',
    trap: '容易只看目的地址或出口，不看 server-map、DNS 回应、策略路由动作和回程路径是否匹配。'
  },
  {
    pattern: /安全策略|ACL|安全区域|Trust|Untrust|DMZ|会话|域间|包过滤|访问控制|动作/u,
    focus: '安全域、策略匹配顺序、会话建立和访问控制动作',
    memory: '安全策略题按“区域方向、对象条件、服务端口、动作结果”四格核对。',
    trap: '最容易漏看方向、默认动作、父子策略顺序，或把路由可达误认为策略放行。'
  },
  {
    pattern: /认证|AAA|NAC|Portal|802\.?1X|MAC认证|RADIUS|LDAP|Kerberos|AD|用户|准入|授权/u,
    focus: '接入认证、账号校验、授权下发和认证报文交互',
    memory: '认证题按“客户端、接入设备、认证服务器、授权结果”四个角色画链路。',
    trap: '容易混淆 Portal、802.1X、MAC 认证的触发方式，或把认证、授权、计费放在同一个步骤里。'
  },
  {
    pattern: /DDoS|DoS|Flood|源认证|清洗|黑洞|引流|限速|会话分析|畸形报文|首包丢弃|SYN|ICMP|Teardrop|Land/u,
    focus: '攻击类型识别、流量检测顺序、源认证和清洗动作',
    memory: 'DDoS 题先识别攻击面，再看检测机制，最后看清洗/限速/阻断动作。',
    trap: '容易把异常报文攻击、泛洪攻击、扫描攻击和应用层认证混成一类。'
  },
  {
    pattern: /URL|内容过滤|关键字|邮件过滤|文件过滤|行为管理|黑名单|白名单|分类|恶意URL|HTTP|HTTPS/u,
    focus: '内容安全的匹配顺序、检测对象、响应动作和例外规则',
    memory: '内容安全题按“报文是否可解析、名单优先级、分类/关键字、响应动作”排序。',
    trap: '容易忽略黑白名单优先级、HTTPS 解密前提、关键字权重和阻断/告警动作差异。'
  },
  {
    pattern: /入侵防御|IPS|IDS|漏洞|攻击|病毒|木马|SQL注入|中间人|零日|签名|沙箱|威胁/u,
    focus: '威胁类型、检测依据、防御动作和特征库/漏洞库边界',
    memory: '威胁题先辨攻击特征，再看检测来源，最后对应阻断、告警或联动处置。',
    trap: '容易把漏洞、攻击行为、恶意文件和日志告警混为一谈。'
  },
  {
    pattern: /WAF|Web应用防火墙|云安全|Anti-DDoS|HSS|CFW|堡垒机|数据库安全|云防火墙|安全产品/u,
    focus: '安全产品的部署位置、防护对象、能力边界和适用场景',
    memory: '云安全产品题按“保护谁、挡什么、部署在哪、输出什么结果”四问定位。',
    trap: '容易把网络层防护、主机防护、Web 应用防护和审计运维产品互相替代。'
  },
  {
    pattern: /日志|审计|诊断|display|debug|top|CPU|内存|命令|备份|升级|运维/u,
    focus: '运维诊断命令、日志审计字段、升级顺序和故障定位依据',
    memory: '运维题先看命令对象，再看输出能证明什么，最后确认是否足以得出结论。',
    trap: '容易把单个指标当成最终结论，或把查看配置、查看协商结果、查看统计信息混用。'
  },
  {
    pattern: /带宽|QoS|限速|通道|队列|保证带宽|最大带宽|带宽策略/u,
    focus: '带宽策略匹配、通道调度、限速与保证带宽的区别',
    memory: '带宽题按“匹配策略、进入通道、分配带宽、拥塞处理”理解。',
    trap: '容易把保证带宽、最大带宽、带宽复用和队列调度看成同一个动作。'
  },
  {
    pattern: /SSL VPN|Web代理|文件共享|端口转发|网络扩展|虚拟网关|主机检查/u,
    focus: 'SSL VPN 资源发布方式、接入检查和远程访问范围',
    memory: 'SSL VPN 题按“浏览器访问、文件访问、TCP 转发、全网段扩展”区分资源方式。',
    trap: '容易把 Web 代理、端口转发、网络扩展的访问范围混淆。'
  }
];

const CHAPTER_HINTS = {
  'VPN 与密码学隧道': DOMAIN_HINTS[0],
  '虚拟系统与资源管理': DOMAIN_HINTS[1],
  '高可靠性与双机热备': DOMAIN_HINTS[2],
  '路由选路、NAT 与智能 DNS': DOMAIN_HINTS[3],
  '安全策略与访问控制': DOMAIN_HINTS[4],
  '防火墙基础与安全区域': DOMAIN_HINTS[4],
  '身份认证与准入控制': DOMAIN_HINTS[5],
  'DDoS 与流量清洗': DOMAIN_HINTS[6],
  '内容安全与上网行为管控': DOMAIN_HINTS[7],
  '入侵防御、漏洞与攻击基础': DOMAIN_HINTS[8],
  'WAF、云安全与安全产品场景': DOMAIN_HINTS[9],
  '日志审计、主机运维与诊断': DOMAIN_HINTS[10],
  '带宽管理与 QoS': DOMAIN_HINTS[11],
  '威胁检测、沙箱与安全联动': DOMAIN_HINTS[8]
};

async function main() {
  const rootPayload = await readJson(ROOT_QUESTION_BANK_PATH);
  const rawPayload = await readJson(RAW_QUESTION_BANK_PATH);
  const classifications = await readJson(CLASSIFICATION_PATH);
  const rootQuestions = getQuestions(rootPayload);
  const rawQuestions = getQuestions(rawPayload);
  const classificationByQuestionNumber = new Map(
    classifications.map((classification) => [classification.questionNumber, classification])
  );
  const rawQuestionByNumber = new Map(
    rawQuestions.map((question) => [question.questionNumber, question])
  );

  assertQuestionCount(rootQuestions, 'root question bank');
  assertQuestionCount(rawQuestions, 'raw question bank');
  assertQuestionCount(classifications, 'classification file');

  const updates = [];
  for (const question of rootQuestions) {
    const classification = classificationByQuestionNumber.get(question.questionNumber);
    if (!classification) {
      throw new Error(`Missing classification for question ${question.questionNumber}`);
    }

    const explanation = createStructuredExplanation(question, classification);
    const explanationHtml = createImageOnlyExplanationHtml(question);
    validateExplanation(question.questionNumber, explanation);
    question.explanation = explanation;
    question.explanationHtml = explanationHtml;

    const rawQuestion = rawQuestionByNumber.get(question.questionNumber);
    if (!rawQuestion) {
      throw new Error(`Missing raw question ${question.questionNumber}`);
    }
    rawQuestion.explanation = explanation;
    rawQuestion.explanationHtml = explanationHtml;

    updates.push({
      questionNumber: question.questionNumber,
      explanation,
      explanationHtml,
    });
  }

  await writeJson(ROOT_QUESTION_BANK_PATH, rootPayload);
  await writeJson(RAW_QUESTION_BANK_PATH, rawPayload);
  await mkdir(path.dirname(DEPLOY_UPDATE_PATH), { recursive: true });
  await writeJson(DEPLOY_UPDATE_PATH, {
    version: 1,
    examId: EXAM_ID,
    total: updates.length,
    generatedBy: GENERATED_BY,
    generatedAt: new Date().toISOString(),
    fields: ['explanation', 'explanationHtml'],
    updates,
  });

  process.stdout.write(`rewrote ${updates.length} question explanations\n`);
}

function createStructuredExplanation(question, classification) {
  const referenceAnswer = resolveReferenceAnswer(question);
  const referenceValues = parseReferenceValues(referenceAnswer, question.type);
  const domainProfile = resolveDomainProfile(question, classification);
  const questionMode = resolveQuestionMode(question);
  const mapping = extractMappingItems(question, referenceValues);
  const optionSummary = mapping
    ? createMappingDifference(question, mapping)
    : createOptionDifference(question, referenceValues, questionMode, domainProfile);
  const why = createWhySelection(question, referenceValues, questionMode, domainProfile, mapping);
  const memory = createMemoryMethod(question, classification, questionMode, domainProfile, mapping);
  const trap = createTrapHint(question, classification, questionMode, domainProfile);
  const focus = [
    `- ${classification.knowledgePoint}`,
    `- 重点看：${domainProfile.focus}`
  ].join('\n');

  return [
    `考点：\n${focus}`,
    `选项区别：${optionSummary}`,
    `为什么这样选：${why}`,
    `记忆方法：${memory}`,
    `易错点：\n${trap}`
  ].join('\n\n');
}

function createImageOnlyExplanationHtml(question) {
  const imageSources = collectExplanationImageSources(question);
  return imageSources
    .map((imageSource) => `<p><img src="${escapeHtmlAttribute(imageSource)}" alt=""></p>`)
    .join('');
}

function collectExplanationImageSources(question) {
  const imageSources = [];
  const seenSources = new Set();
  const addImageSource = (imageSource) => {
    const normalizedImageSource = normalizeText(imageSource);
    if (!normalizedImageSource || seenSources.has(normalizedImageSource)) {
      return;
    }

    seenSources.add(normalizedImageSource);
    imageSources.push(normalizedImageSource);
  };

  for (const image of question.explanationImages ?? []) {
    addImageSource(resolveQuestionImagePublicPath(image));
  }

  for (const image of question.images ?? []) {
    if (image.field === 'explanationHtml') {
      addImageSource(resolveQuestionImagePublicPath(image));
    }
  }

  if (imageSources.length === 0) {
    for (const match of String(question.explanationHtml ?? '').matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/giu)) {
      addImageSource(match[1]);
    }
  }

  return imageSources;
}

function resolveQuestionImagePublicPath(image) {
  if (image.publicPath) {
    return image.publicPath;
  }

  if (image.relativePath) {
    return `${QUESTION_IMAGE_PUBLIC_PATH_PREFIX}${path.basename(image.relativePath)}`;
  }

  return image.url ?? '';
}

function createOptionDifference(question, referenceValues, questionMode, domainProfile) {
  if (!Array.isArray(question.options) || question.options.length === 0) {
    return `这类${question.type}题没有可见选项，要把空格或匹配关系放回 ${domainProfile.focus} 中判断。`;
  }

  if (question.type === '填空') {
    const answerText = resolveReferenceAnswer(question);
    return `\n- 填「${answerText}」：对应题干限定的对象或协议名称。\n- 核对点：看清英文全称/缩写、大小写和空格前后限定。`;
  }

  if (question.type === '判断') {
    const expectedAnswer = referenceValues[0] ?? resolveReferenceAnswer(question);
    const positiveOption = findOptionByText(question.options, '对');
    const negativeOption = findOptionByText(question.options, '错');
    return [
      '',
      `- ${positiveOption?.key ?? '对'}：题干整句成立才选。`,
      `- ${negativeOption?.key ?? '错'}：题干有对象、条件或结论错误就选。`,
      `- 本题方向：${expectedAnswer}。`
    ].join('\n');
  }

  const selectedKeys = new Set(resolveReferenceOptionKeys(question, referenceValues));
  const optionAnalyses = question.options
    .slice(0, MAX_OPTION_ANALYSIS_COUNT)
    .map((option) => {
      const selected = selectedKeys.has(option.key) || option.isReference === true;
      const preview = shorten(cleanOptionText(option.text), OPTION_PREVIEW_LENGTH);
      return `- ${option.key} ${describeSelectionLabel(selected, questionMode)}：「${preview}」${describeOptionRole(option.text, selected, questionMode, domainProfile)}`;
    });

  return `\n${optionAnalyses.join('\n')}`;
}

function describeOptionRole(optionText, selected, questionMode, domainProfile) {
  if (questionMode === 'negative') {
    return selected
      ? `：错误表述，疑点在 ${inferOptionRisk(optionText, domainProfile)}。`
      : '：表述可成立，用来排除。';
  }

  if (questionMode === 'scope') {
    return selected
      ? '：符合题干限定范围。'
      : '：超出范围或条件不完整。';
  }

  return selected
    ? '：最符合题干限定。'
    : `：与关键条件不一致，疑点在 ${inferOptionRisk(optionText, domainProfile)}。`;
}

function describeSelectionLabel(selected, questionMode) {
  if (questionMode === 'negative') {
    return selected ? '应选' : '不选';
  }

  return selected ? '保留' : '排除';
}

function createMappingDifference(question, mapping) {
  const renderedPairs = mapping.pairs
    .slice(0, MAX_OPTION_ANALYSIS_COUNT)
    .map((pair) => `- ${pair.source || pair.leftKey} -> ${pair.target || pair.rightKey}`);
  const suffix = mapping.pairs.length > MAX_OPTION_ANALYSIS_COUNT
    ? `\n- 其余 ${mapping.pairs.length - MAX_OPTION_ANALYSIS_COUNT} 组：按同一对象/定义关系匹配。`
    : '';
  return `\n${renderedPairs.join('\n')}${suffix}`;
}

function createWhySelection(question, referenceValues, questionMode, domainProfile, mapping) {
  if (mapping) {
    return '\n- 匹配项必须同时满足“对象名称”和“作用/顺序”。\n- 不能只按选项出现顺序拖拽。';
  }

  if (question.type === '填空') {
    const answerText = resolveReferenceAnswer(question);
    return `\n- 空格前后限定词锁定了 ${domainProfile.focus}。\n- 所以要写标准术语「${answerText}」。`;
  }

  if (question.type === '判断') {
    const answerText = referenceValues[0] ?? resolveReferenceAnswer(question);
    return `\n- 结论方向：${answerText}。\n- 判断题看整句话：主语、动作、条件、结论有一处不成立就不能判对。`;
  }

  const selectedKeys = resolveReferenceOptionKeys(question, referenceValues);
  const selectedText = selectedKeys.join('、') || resolveReferenceAnswer(question);

  if (questionMode === 'negative') {
    return `\n- 选中：${selectedText}。\n- 理由：它们是错误/例外表述；未选项虽然有相似关键词，但规则本身成立。`;
  }

  if (questionMode === 'scope') {
    return `\n- 选中：${selectedText}。\n- 理由：它们同时符合题干限定的对象、动作和场景；未选项范围或条件不满足。`;
  }

  return `\n- 选中：${selectedText}。\n- 理由：它最贴合题干限定；其他选项少了对象、条件或动作中的一环。`;
}

function createMemoryMethod(question, classification, questionMode, domainProfile, mapping) {
  const modeHint = {
    negative: '遇到“错误/不支持/不是”先把正确描述划掉，最后留下的才是答案。',
    scope: '遇到“哪些/包括/属于”要按对象、动作、条件三项同时成立来选。',
    positive: '单选先找最贴合题干限定的完整表述，多选不要漏掉同一规则下的并列项。',
    assertion: '判断题不要背关键词，要把主语、动作、限定条件和结论连起来验证。',
    fill: '填空题要把大小写、缩写/全称要求和空格前后的限定词一起背。',
    mapping: '匹配/排序题先给左右两侧编号，再按定义、作用或流程顺序逐个连线。'
  }[mapping ? 'mapping' : question.type === '填空' ? 'fill' : questionMode];
  const reviewHint = '复习时优先背规则边界和识别顺序，不要只背选项位置。';

  return [`\n- ${domainProfile.memory}`, `- ${modeHint}`, `- ${reviewHint}`]
    .filter(Boolean)
    .join('\n');
}

function createTrapHint(question, classification, questionMode, domainProfile) {
  const absoluteTrap = hasAbsoluteWording(question)
    ? '题干或选项里有“只能、必须、所有、不支持”等强限定词，要逐字核对。'
    : '';
  const modeTrap = {
    negative: '本题问的是错误/例外项，方向和普通“正确的是”相反。',
    scope: '多选题常见漏选来自只看到一个关键词，没有把同类并列能力一起纳入。',
    positive: '单选题的干扰项往往也含有章节关键词，但对象、条件或动作少了一环。',
    assertion: '判断题只要一句话里有一个条件不成立，整体就不能按“对”处理。',
    fill: '填空题容易错在大小写、英文全称/缩写要求或只背中文含义没有背标准写法。',
    mapping: '匹配题最怕左右两侧对象看反，排序题最怕把选项出现顺序当成流程顺序。'
  }[question.type === '拖拽' || question.type === '连线' ? 'mapping' : question.type === '填空' ? 'fill' : questionMode];

  return [domainProfile.trap, modeTrap, absoluteTrap]
    .filter(Boolean)
    .map((item) => `- ${item}`)
    .join('\n');
}

function resolveDomainProfile(question, classification) {
  const chapterProfile = CHAPTER_HINTS[classification.chapter];
  if (chapterProfile) {
    return chapterProfile;
  }

  const searchText = [
    question.question,
    question.explanation,
    question.answerText,
    ...(question.options ?? []).map((option) => option.text),
    classification.chapter,
    classification.knowledgePoint,
    ...(classification.matchedTerms ?? [])
  ].join(' ');

  return DOMAIN_HINTS.find((hint) => hint.pattern.test(searchText))
    ?? CHAPTER_HINTS[classification.chapter]
    ?? {
      focus: '题干对象、适用场景、处理动作和限制条件',
      memory: '通用题按“对象、动作、条件、结果”四步核对。',
      trap: '容易只凭熟悉词汇选项，而没有检查题干限定条件是否完全一致。'
    };
}

function resolveQuestionMode(question) {
  const text = normalizeText(question.question);
  if (question.type === '判断') {
    return 'assertion';
  }
  if (/错误|不正确|不属于|不是|不能|不支持|无法|无关|不包括|哪一项不是|哪项不是/u.test(text)) {
    return 'negative';
  }
  if (question.type === '多选' || /哪些|包括哪些|属于哪些|支持哪些|以下哪些项|选择哪些项/u.test(text)) {
    return 'scope';
  }
  return 'positive';
}

function createOriginalBasis(question) {
  const originalExplanation = cleanOriginalExplanation(question.explanation || '');
  if (originalExplanation) {
    return shorten(originalExplanation, EXISTING_EXPLANATION_PREVIEW_LENGTH);
  }

  const originalAnswerText = cleanOriginalExplanation(question.answerText || '');
  return originalAnswerText ? shorten(originalAnswerText, EXISTING_EXPLANATION_PREVIEW_LENGTH) : '';
}

function cleanOriginalExplanation(text) {
  const normalizedText = normalizeText(stripHtml(String(text)));
  if (REQUIRED_HEADINGS.every((heading) => normalizedText.includes(heading))) {
    return '';
  }

  return normalizedText
    .replace(/回答(正确|错误)[，,。\s]*/gu, '')
    .replace(/参考答案[：:]\s*[^。；;\n]+[。；;\s]*/gu, '')
    .replace(/^解析[：:]\s*/u, '')
    .trim();
}

function inferOptionRisk(optionText, domainProfile) {
  const text = normalizeText(optionText);
  if (/Console|管理口|根系统|虚拟系统|管理员/u.test(text)) {
    return '管理入口、资源归属或管理员权限被混淆';
  }
  if (/AH|ESP|加密|认证|完整性|证书|密钥|IKE|SA/u.test(text)) {
    return '加密、认证、完整性或协商阶段被混淆';
  }
  if (/NAT|DNS|路由|出接口|Server-map|策略路由/u.test(text)) {
    return '转换表项、选路条件或回程路径被混淆';
  }
  if (/Portal|802\.?1X|MAC|RADIUS|LDAP|认证|授权/u.test(text)) {
    return '认证触发方式、认证角色或授权结果被混淆';
  }
  if (/只能|必须|所有|任意|全部|只支持|不支持|不能|无法/u.test(text)) {
    return '绝对化限定词和真实规则边界不一致';
  }
  if (/顺序|流程|第一步|最后|优先/u.test(text)) {
    return '处理顺序或优先级被放错';
  }
  return '对象、动作或限制条件没有完全对齐';
}

function hasAbsoluteWording(question) {
  const text = [
    question.question,
    ...(question.options ?? []).map((option) => option.text)
  ].join(' ');
  return /只能|必须|所有|任意|全部|只支持|不支持|不能|无法|一定/u.test(text);
}

function resolveReferenceAnswer(question) {
  const directAnswer = normalizeReferenceText(question.referenceAnswer ?? '');
  if (directAnswer) {
    return directAnswer;
  }

  const answerText = normalizeReferenceText(extractReferenceAnswer(question.answerText ?? ''));
  if (answerText) {
    return answerText;
  }

  const answerHtml = normalizeReferenceText(extractReferenceAnswer(stripHtml(question.answerHtml ?? '')));
  if (answerHtml) {
    return answerHtml;
  }

  throw new Error(`Missing reference answer for question ${question.questionNumber}`);
}

function extractReferenceAnswer(text) {
  const match = String(text).match(/参考答案[：:]\s*([^<\r\n]+)/u);
  return match?.[1] ?? '';
}

function normalizeReferenceText(value) {
  return normalizeText(value)
    .replace(/^参考答案[：:]\s*/u, '')
    .replace(/^答案[：:]\s*/u, '')
    .replace(/^回答(正确|错误)[，,。\s]*/u, '')
    .replace(/[。；;]$/u, '')
    .trim();
}

function parseReferenceValues(referenceAnswer, questionType) {
  const answer = normalizeReferenceText(referenceAnswer);
  const mappingPairs = answer.match(/[A-Z0-9]+-\d+/giu);
  if (mappingPairs?.length) {
    return mappingPairs.map((pair) => pair.toUpperCase());
  }

  if (questionType === '判断') {
    if (/错|错误|否|不正确/u.test(answer)) {
      return ['错'];
    }
    if (/对|正确|是/u.test(answer)) {
      return ['对'];
    }
  }

  return answer
    .split(/[，,、/;\s]+/u)
    .map((item) => normalizeText(item).toUpperCase())
    .filter(Boolean);
}

function resolveReferenceOptionKeys(question, referenceValues) {
  const optionKeys = new Set((question.options ?? []).map((option) => option.key));
  const keys = referenceValues.filter((value) => optionKeys.has(value));
  if (keys.length > 0) {
    return keys;
  }

  return (question.options ?? [])
    .filter((option) => option.isReference === true || referenceValues.includes(normalizeText(option.text).toUpperCase()))
    .map((option) => option.key);
}

function findOptionByText(options, text) {
  return options.find((option) => normalizeText(option.text) === text);
}

function extractMappingItems(question, referenceValues) {
  if (question.type !== '拖拽' && question.type !== '连线') {
    return null;
  }

  const pairs = referenceValues
    .map((value) => value.match(/^([A-Z0-9]+)-(\d+)$/u))
    .filter(Boolean)
    .map((match) => ({
      leftKey: match[1].toUpperCase(),
      rightKey: match[2],
    }));
  if (pairs.length === 0) {
    return null;
  }

  const optionHtml = (question.options ?? []).map((option) => option.html ?? '').join('\n');
  const connectionItems = extractConnectionItems(optionHtml);
  const dragItems = extractDragItems(optionHtml);
  const mappingItems = connectionItems.left.length > 0 || connectionItems.right.length > 0
    ? connectionItems
    : dragItems;
  const leftItemsAreNumeric = mappingItems.left.length > 0
    && mappingItems.left.every((item) => /^\d+$/u.test(item.text));
  const sourceMap = leftItemsAreNumeric
    ? createLetterItemMap(mappingItems.right)
    : createLetterItemMap(mappingItems.left);
  const targetMap = leftItemsAreNumeric
    ? createTextAndIndexItemMap(mappingItems.left)
    : createTextAndIndexItemMap(mappingItems.right);

  return {
    pairs: pairs.map((pair) => ({
      ...pair,
      source: sourceMap.get(pair.leftKey)?.text ?? '',
      target: targetMap.get(pair.rightKey)?.text ?? '',
    })),
  };
}

function extractConnectionItems(html) {
  return {
    left: [...html.matchAll(/<li\b[^>]*data-question=["']([^"']+)["'][^>]*>([\s\S]*?)<\/li>/giu)]
      .map((match) => ({ key: match[1].toUpperCase(), text: cleanOptionText(stripHtml(match[2])) }))
      .filter((item) => item.text),
    right: [...html.matchAll(/<li\b[^>]*data-answer=["']([^"']+)["'][^>]*>([\s\S]*?)<\/li>/giu)]
      .map((match) => ({ key: match[1], text: cleanOptionText(stripHtml(match[2])) }))
      .filter((item) => item.text),
  };
}

function extractDragItems(html) {
  return {
    left: [...html.matchAll(/class=["'][^"']*app_examPage_question_option_drop_text[^"']*["'][^>]*>([\s\S]*?)<\/div>/giu)]
      .map((match, index) => ({ key: LETTERS[index], text: cleanOptionText(stripHtml(match[1])) }))
      .filter((item) => item.text),
    right: [...html.matchAll(/class=["'][^"']*app_examPage_question_option_drop_option[^"']*["'][^>]*>([\s\S]*?)<\/div>/giu)]
      .map((match, index) => ({ key: String(index + 1), text: cleanOptionText(stripHtml(match[1])) }))
      .filter((item) => item.text),
  };
}

function createLetterItemMap(items) {
  return new Map(items.map((item, index) => [item.key || LETTERS[index], item]));
}

function createTextAndIndexItemMap(items) {
  const itemMap = new Map();
  items.forEach((item, index) => {
    itemMap.set(item.key || String(index + 1), item);
    itemMap.set(String(index + 1), item);
    if (/^\d+$/u.test(item.text)) {
      itemMap.set(item.text, item);
    }
  });
  return itemMap;
}

function cleanOptionText(text) {
  return normalizeText(text)
    .replace(/\(参考答案\)/gu, '')
    .replace(/参考答案/gu, '')
    .replace(/\s*答案[：:]\s*[A-Z，,、\s]+$/u, '')
    .trim();
}

function stripHtml(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style[\s\S]*?<\/style>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ');
}

function normalizeText(text) {
  return decodeHtml(String(text))
    .replace(/\s+/gu, ' ')
    .replace(/，\s*/gu, '，')
    .trim();
}

function decodeHtml(text) {
  return text
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/&quot;/giu, '"')
    .replace(/&#39;/giu, "'");
}

function escapeHtmlAttribute(text) {
  return String(text)
    .replace(/&/gu, '&amp;')
    .replace(/"/gu, '&quot;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;');
}

function shorten(text, maxLength) {
  const normalized = normalizeText(text);
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1)}…`;
}

function validateExplanation(questionNumber, explanation) {
  for (const heading of REQUIRED_HEADINGS) {
    if (!explanation.includes(heading)) {
      throw new Error(`Question ${questionNumber} explanation misses heading ${heading}`);
    }
  }

  if (/参考答案|回答正确|回答错误/u.test(explanation)) {
    throw new Error(`Question ${questionNumber} explanation repeats answer labels`);
  }

  for (const phrase of BANNED_EMPTY_PHRASES) {
    if (explanation.includes(phrase)) {
      throw new Error(`Question ${questionNumber} explanation contains empty phrase: ${phrase}`);
    }
  }

  if (explanation.length < 160) {
    throw new Error(`Question ${questionNumber} explanation is too short`);
  }
}

function getQuestions(payload) {
  return Array.isArray(payload) ? payload : payload.questions;
}

function assertQuestionCount(items, label) {
  if (!Array.isArray(items) || items.length !== EXPECTED_QUESTION_COUNT) {
    throw new Error(`${label} count mismatch: expected ${EXPECTED_QUESTION_COUNT}, received ${items?.length ?? 'unknown'}`);
  }
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function writeJson(filePath, payload) {
  await writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

void main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
