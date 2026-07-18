import { createHash } from 'node:crypto';

const HASH_PREFIX = 'sha256:';

function normalizeText(value) {
  return value.normalize('NFC').replaceAll('\r\n', '\n').replaceAll('\r', '\n');
}

function requireText(value, fieldName) {
  if (typeof value !== 'string') {
    throw new TypeError(`${fieldName} must be a string`);
  }
  return normalizeText(value);
}

function normalizeJsonValue(value, fieldPath, activeObjects) {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new TypeError(`${fieldPath} must be JSON-compatible`);
    }
    return value;
  }
  if (typeof value === 'string') {
    return normalizeText(value);
  }
  if (Array.isArray(value)) {
    if (activeObjects.has(value)) {
      throw new TypeError(`${fieldPath} must be JSON-compatible`);
    }
    activeObjects.add(value);
    const normalizedArray = value.map((item, itemIndex) => normalizeJsonValue(
      item,
      `${fieldPath}[${itemIndex}]`,
      activeObjects,
    ));
    activeObjects.delete(value);
    return normalizedArray;
  }
  if (typeof value !== 'object' || value === undefined || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new TypeError(`${fieldPath} must be JSON-compatible`);
  }
  if (activeObjects.has(value)) {
    throw new TypeError(`${fieldPath} must be JSON-compatible`);
  }
  activeObjects.add(value);
  const normalizedEntries = Object.entries(value).map(([propertyName, propertyValue]) => {
    if (propertyValue === undefined) {
      throw new TypeError(`${fieldPath}.${propertyName} must be JSON-compatible`);
    }
    return [
      normalizeText(propertyName),
      normalizeJsonValue(propertyValue, `${fieldPath}.${propertyName}`, activeObjects),
    ];
  });
  activeObjects.delete(value);
  normalizedEntries.sort(([leftPropertyName], [rightPropertyName]) => (
    leftPropertyName < rightPropertyName ? -1 : leftPropertyName > rightPropertyName ? 1 : 0
  ));
  const normalizedObject = {};
  for (const [propertyName, propertyValue] of normalizedEntries) {
    if (Object.hasOwn(normalizedObject, propertyName)) {
      throw new TypeError(`${fieldPath} contains duplicate normalized property names`);
    }
    normalizedObject[propertyName] = propertyValue;
  }
  return normalizedObject;
}

export function canonicalizeJson(value) {
  return JSON.stringify(normalizeJsonValue(value, '$', new Set()));
}

export function computeSha256(value) {
  const serializedValue = typeof value === 'string' ? value : canonicalizeJson(value);
  return `${HASH_PREFIX}${createHash('sha256').update(serializedValue, 'utf8').digest('hex')}`;
}

export function computeInputContentHash({ question, options, sourceAnswer }) {
  const normalizedQuestion = requireText(question, 'question');
  if (!Array.isArray(options)) {
    throw new TypeError('options must be an array');
  }
  const normalizedOptions = options.map((option, optionIndex) => {
    if (typeof option !== 'object' || option === null || Array.isArray(option)) {
      throw new TypeError(`options[${optionIndex}] must be an object`);
    }
    return {
      key: requireText(option.key, `options[${optionIndex}].key`),
      text: requireText(option.text, `options[${optionIndex}].text`),
    };
  });
  const normalizedSourceAnswer = requireText(sourceAnswer, 'sourceAnswer');
  return computeSha256({
    question: normalizedQuestion,
    options: normalizedOptions,
    sourceAnswer: normalizedSourceAnswer,
  });
}

export function computeReviewedContentHash(analysisDocument) {
  return computeSha256(analysisDocument);
}
