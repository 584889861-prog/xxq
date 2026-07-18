import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeInputContentHash,
  computeReviewedContentHash,
} from './hash.mjs';

const BASE_INPUT = {
  question: '题干\r\n第二行',
  options: [
    { key: 'A', text: '甲' },
    { key: 'B', text: '乙' },
  ],
  sourceAnswer: 'A',
};

test('input hash includes the question, every ordered option pair, and source answer only', () => {
  const baseHash = computeInputContentHash(BASE_INPUT);

  assert.match(baseHash, /^sha256:[a-f0-9]{64}$/u);
  assert.notEqual(baseHash, computeInputContentHash({ ...BASE_INPUT, question: '另一题' }));
  assert.notEqual(baseHash, computeInputContentHash({
    ...BASE_INPUT,
    options: BASE_INPUT.options.map((option) => option.key === 'B' ? { ...option, text: '丙' } : option),
  }));
  assert.notEqual(baseHash, computeInputContentHash({
    ...BASE_INPUT,
    options: [...BASE_INPUT.options].reverse(),
  }));
  assert.notEqual(baseHash, computeInputContentHash({ ...BASE_INPUT, sourceAnswer: 'B' }));
  assert.equal(baseHash, computeInputContentHash({
    ...BASE_INPUT,
    unrelatedMetadata: { importedAt: '2099-01-01', selected: true },
    options: BASE_INPUT.options.map((option) => ({ ...option, html: '<b>ignored</b>' })),
  }));
});

test('hash normalization is explicit for Unicode and line endings without collapsing meaningful whitespace', () => {
  assert.equal(
    computeInputContentHash(BASE_INPUT),
    computeInputContentHash({ ...BASE_INPUT, question: '题干\n第二行' }),
  );
  assert.equal(
    computeInputContentHash({ ...BASE_INPUT, question: 'Cafe\u0301' }),
    computeInputContentHash({ ...BASE_INPUT, question: 'Caf\u00e9' }),
  );
  assert.notEqual(
    computeInputContentHash({ ...BASE_INPUT, question: '题干' }),
    computeInputContentHash({ ...BASE_INPUT, question: '题干 ' }),
  );
});

test('input hash rejects malformed hash inputs instead of stringifying ambiguous values', () => {
  assert.throws(() => computeInputContentHash({ ...BASE_INPUT, question: null }), /question/u);
  assert.throws(() => computeInputContentHash({ ...BASE_INPUT, options: [{ key: 'A' }] }), /options\[0\]\.text/u);
  assert.throws(() => computeInputContentHash({ ...BASE_INPUT, sourceAnswer: 1 }), /sourceAnswer/u);
});

test('reviewed content hash uses stable object keys and preserves array order', () => {
  const analysisDocument = {
    schemaVersion: 1,
    questionNumber: 1,
    explanation: {
      examPoint: '考点',
      reasoningSteps: ['第一步', '第二步'],
    },
  };
  const reorderedObjectKeys = {
    explanation: {
      reasoningSteps: ['第一步', '第二步'],
      examPoint: '考点',
    },
    questionNumber: 1,
    schemaVersion: 1,
  };
  const reorderedArray = structuredClone(analysisDocument);
  reorderedArray.explanation.reasoningSteps.reverse();

  assert.equal(
    computeReviewedContentHash(analysisDocument),
    computeReviewedContentHash(reorderedObjectKeys),
  );
  assert.notEqual(
    computeReviewedContentHash(analysisDocument),
    computeReviewedContentHash(reorderedArray),
  );
});

test('canonical JSON keeps value type boundaries unambiguous', () => {
  assert.notEqual(computeReviewedContentHash({ value: '1' }), computeReviewedContentHash({ value: 1 }));
  assert.notEqual(computeReviewedContentHash({ value: ['a,b'] }), computeReviewedContentHash({ value: ['a', 'b'] }));
  assert.throws(() => computeReviewedContentHash({ value: undefined }), /JSON-compatible/u);
});
