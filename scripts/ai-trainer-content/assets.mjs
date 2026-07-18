import { createHash } from 'node:crypto';
import {
  lstatSync,
  readFileSync,
  realpathSync,
} from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';

const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/u;
const WINDOWS_DRIVE_PATTERN = /^[A-Za-z]:/u;
const ENCODED_CHARACTER_PATTERN = /%/u;
const AGENT_LOCAL_HOST_SUFFIX_PATTERN = /(?:^|\.)(?:localhost|local|internal|home|lan)$/u;
const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;

function invalidPath(code = 'UNSAFE_LOCAL_PATH') {
  return { valid: false, code };
}

function formatQuestionDirectory(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

function validateKindSpecificPath(relativePath, { pathKind, questionNumber }) {
  const questionDirectory = Number.isInteger(questionNumber)
    ? formatQuestionDirectory(questionNumber)
    : null;
  if (pathKind === 'published-image') {
    if (!questionDirectory
      || relativePath !== `data/raw/images/ai-trainer-${questionDirectory}-teaching.webp`) {
      return invalidPath('INVALID_PUBLISHED_IMAGE_PATH');
    }
    return { valid: true };
  }
  if (pathKind === 'evidence') {
    if (!questionDirectory
      || !relativePath.startsWith(`data/ai-trainer-content/questions/${questionDirectory}/evidence/`)) {
      return invalidPath('INVALID_EVIDENCE_PATH');
    }
  }
  if (pathKind === 'prompt') {
    const expectedPattern = questionDirectory
      ? new RegExp(`^data/ai-trainer-content/questions/${questionDirectory}/visuals/prompt-v[0-9]+\\.txt$`, 'u')
      : /$a/u;
    if (!expectedPattern.test(relativePath)) {
      return invalidPath('INVALID_PROMPT_PATH');
    }
  }
  if (pathKind === 'source-image') {
    const expectedPattern = questionDirectory
      ? new RegExp(`^data/ai-trainer-content/questions/${questionDirectory}/visuals/[A-Za-z0-9][A-Za-z0-9._-]*\\.(?:png|jpe?g|webp)$`, 'u')
      : /$a/u;
    if (!expectedPattern.test(relativePath)) {
      return invalidPath('INVALID_SOURCE_IMAGE_PATH');
    }
  }
  return { valid: true };
}

export function inspectRepositoryRelativePath(relativePath, options = {}) {
  if (typeof relativePath !== 'string'
    || relativePath.length === 0
    || relativePath.length > 512
    || CONTROL_CHARACTER_PATTERN.test(relativePath)
    || ENCODED_CHARACTER_PATTERN.test(relativePath)
    || relativePath.includes('\\')
    || relativePath.includes(':')
    || relativePath.startsWith('/')
    || relativePath.startsWith('//')
    || WINDOWS_DRIVE_PATTERN.test(relativePath)) {
    return invalidPath();
  }
  const pathSegments = relativePath.split('/');
  if (pathSegments.some((pathSegment) => pathSegment.length === 0 || pathSegment === '.' || pathSegment === '..')) {
    return invalidPath();
  }
  return validateKindSpecificPath(relativePath, options);
}

function parseIpv4Address(hostname) {
  if (isIP(hostname) !== 4) {
    return null;
  }
  return hostname.split('.').map(Number);
}

function isUnsafeIpv4Address(ipv4Octets) {
  const [firstOctet, secondOctet, thirdOctet] = ipv4Octets;
  return firstOctet === 0
    || firstOctet === 10
    || (firstOctet === 100 && secondOctet >= 64 && secondOctet <= 127)
    || firstOctet === 127
    || (firstOctet === 169 && secondOctet === 254)
    || (firstOctet === 172 && secondOctet >= 16 && secondOctet <= 31)
    || (firstOctet === 192 && secondOctet === 0 && (thirdOctet === 0 || thirdOctet === 2))
    || (firstOctet === 192 && secondOctet === 88 && thirdOctet === 99)
    || (firstOctet === 192 && secondOctet === 168)
    || (firstOctet === 198 && (secondOctet === 18 || secondOctet === 19))
    || (firstOctet === 198 && secondOctet === 51 && thirdOctet === 100)
    || (firstOctet === 203 && secondOctet === 0 && thirdOctet === 113)
    || firstOctet >= 224;
}

function expandIpv6Address(hostname) {
  let normalizedHostname = hostname.toLowerCase();
  const ipv4TailMatch = normalizedHostname.match(/(?:^|:)([0-9]+(?:\.[0-9]+){3})$/u);
  let ipv4Words = [];
  if (ipv4TailMatch) {
    const ipv4Octets = parseIpv4Address(ipv4TailMatch[1]);
    if (!ipv4Octets) return null;
    ipv4Words = [
      (ipv4Octets[0] << 8) | ipv4Octets[1],
      (ipv4Octets[2] << 8) | ipv4Octets[3],
    ];
    normalizedHostname = normalizedHostname.slice(0, -ipv4TailMatch[1].length).replace(/:$/u, '');
  }
  const halves = normalizedHostname.split('::');
  if (halves.length > 2) return null;
  const leftWords = halves[0] ? halves[0].split(':').map((word) => Number.parseInt(word, 16)) : [];
  const rightWords = halves[1] ? halves[1].split(':').map((word) => Number.parseInt(word, 16)) : [];
  const missingWordCount = 8 - leftWords.length - rightWords.length - ipv4Words.length;
  if ((halves.length === 1 && missingWordCount !== 0) || missingWordCount < 0) return null;
  return [
    ...leftWords,
    ...Array.from({ length: missingWordCount }, () => 0),
    ...rightWords,
    ...ipv4Words,
  ];
}

function hasIpv6Prefix(ipv6Words, prefixWords, prefixLength) {
  let remainingBits = prefixLength;
  for (let wordIndex = 0; remainingBits > 0; wordIndex += 1) {
    const comparedBitCount = Math.min(16, remainingBits);
    const bitMask = comparedBitCount === 16 ? 0xffff : (0xffff << (16 - comparedBitCount)) & 0xffff;
    if ((ipv6Words[wordIndex] & bitMask) !== (prefixWords[wordIndex] & bitMask)) {
      return false;
    }
    remainingBits -= comparedBitCount;
  }
  return true;
}

function isUnsafeIpv6Address(hostname) {
  const ipv6Words = expandIpv6Address(hostname);
  if (!ipv6Words) return true;
  const isIpv4Mapped = ipv6Words.slice(0, 5).every((word) => word === 0) && ipv6Words[5] === 0xffff;
  if (isIpv4Mapped) {
    return isUnsafeIpv4Address([
      ipv6Words[6] >> 8,
      ipv6Words[6] & 0xff,
      ipv6Words[7] >> 8,
      ipv6Words[7] & 0xff,
    ]);
  }
  const unsafePrefixes = [
    { words: [0, 0, 0, 0, 0, 0, 0, 0], bits: 128 },
    { words: [0, 0, 0, 0, 0, 0, 0, 1], bits: 128 },
    { words: [0xfc00], bits: 7 },
    { words: [0xfe80], bits: 10 },
    { words: [0xff00], bits: 8 },
    { words: [0x0100, 0, 0, 0], bits: 64 },
    { words: [0x0064, 0xff9b, 0x0001], bits: 48 },
    { words: [0x2001, 0x0002], bits: 48 },
    { words: [0x2001, 0x0010], bits: 28 },
    { words: [0x2001, 0x0020], bits: 28 },
    { words: [0x2001, 0x0db8], bits: 32 },
  ].map(({ words, bits }) => ({
    words: [...words, ...Array.from({ length: 8 - words.length }, () => 0)],
    bits,
  }));
  return unsafePrefixes.some(({ words, bits }) => hasIpv6Prefix(ipv6Words, words, bits));
}

export function inspectSourceUrl(sourceUrl) {
  if (typeof sourceUrl !== 'string'
    || sourceUrl.length === 0
    || sourceUrl.length > 2048
    || CONTROL_CHARACTER_PATTERN.test(sourceUrl)
    || /\s/u.test(sourceUrl)) {
    return { valid: false, code: 'UNSAFE_SOURCE_URL' };
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(sourceUrl);
  } catch {
    return { valid: false, code: 'UNSAFE_SOURCE_URL' };
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)
    || parsedUrl.username
    || parsedUrl.password
    || !parsedUrl.hostname) {
    return { valid: false, code: 'UNSAFE_SOURCE_URL' };
  }
  const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/gu, '').replace(/\.$/u, '');
  if (hostname === 'localhost'
    || hostname === 'metadata.google.internal'
    || AGENT_LOCAL_HOST_SUFFIX_PATTERN.test(hostname)
    || (!hostname.includes('.') && isIP(hostname) === 0)) {
    return { valid: false, code: 'UNSAFE_SOURCE_URL' };
  }
  const ipVersion = isIP(hostname);
  if ((ipVersion === 4 && isUnsafeIpv4Address(parseIpv4Address(hostname)))
    || (ipVersion === 6 && isUnsafeIpv6Address(hostname))) {
    return { valid: false, code: 'UNSAFE_SOURCE_URL' };
  }
  return { valid: true };
}

function isPathInsideRoot(rootPath, candidatePath) {
  const relativePath = path.relative(rootPath, candidatePath);
  return relativePath === '' || (!relativePath.startsWith(`..${path.sep}`) && relativePath !== '..' && !path.isAbsolute(relativePath));
}

function hasExpectedImageSignature(relativePath, fileBuffer) {
  const lowercasePath = relativePath.toLowerCase();
  if (lowercasePath.endsWith('.png')) {
    return fileBuffer.length >= 8
      && fileBuffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (lowercasePath.endsWith('.jpg') || lowercasePath.endsWith('.jpeg')) {
    return fileBuffer.length >= 4
      && fileBuffer[0] === 0xff
      && fileBuffer[1] === 0xd8
      && fileBuffer.at(-2) === 0xff
      && fileBuffer.at(-1) === 0xd9;
  }
  if (lowercasePath.endsWith('.webp')) {
    return fileBuffer.length >= 12
      && fileBuffer.subarray(0, 4).toString('ascii') === 'RIFF'
      && fileBuffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return true;
}

export function verifyRepositoryFile({
  projectRoot,
  relativePath,
  pathKind,
  questionNumber,
  expectedSha256,
}) {
  const pathInspection = inspectRepositoryRelativePath(relativePath, { pathKind, questionNumber });
  if (!pathInspection.valid) return pathInspection;
  if (typeof projectRoot !== 'string' || projectRoot.length === 0) {
    return { valid: false, code: 'FILE_UNAVAILABLE' };
  }
  try {
    const realProjectRoot = realpathSync(projectRoot);
    const unresolvedFilePath = path.join(projectRoot, ...relativePath.split('/'));
    const realFilePath = realpathSync(unresolvedFilePath);
    if (!isPathInsideRoot(realProjectRoot, realFilePath)) {
      return { valid: false, code: 'SYMLINK_ESCAPE' };
    }
    const fileStatistics = lstatSync(realFilePath);
    if (!fileStatistics.isFile() || fileStatistics.size === 0) {
      return { valid: false, code: 'EMPTY_ASSET' };
    }
    const fileBuffer = readFileSync(realFilePath);
    if (['published-image', 'source-image'].includes(pathKind)
      && !hasExpectedImageSignature(relativePath, fileBuffer)) {
      return { valid: false, code: 'INVALID_ASSET_FORMAT' };
    }
    const sha256 = `sha256:${createHash('sha256').update(fileBuffer).digest('hex')}`;
    if (expectedSha256 !== undefined
      && (!HASH_PATTERN.test(expectedSha256) || expectedSha256 !== sha256)) {
      return { valid: false, code: 'ASSET_HASH_MISMATCH' };
    }
    return {
      valid: true,
      sha256,
      byteLength: fileBuffer.byteLength,
    };
  } catch {
    return { valid: false, code: 'FILE_UNAVAILABLE' };
  }
}
