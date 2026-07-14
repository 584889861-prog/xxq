import assert from 'node:assert/strict';
import test from 'node:test';

import { buildAnswerCorrectionReports } from './correction-report.mjs';

test('reports corrected answers with evidence, agents, and hashes without treating ambiguity as a correction', () => {
  const reports = buildAnswerCorrectionReports({
    originalQuestionBank: {
      questions: [
        { questionNumber: 1, question: '题目 *一*', referenceAnswer: 'A' },
        { questionNumber: 2, question: '疑义题', referenceAnswer: 'B' },
      ],
    },
    contentDocuments: [
      {
        questionNumber: 1,
        status: 'corrected',
        originalAnswer: 'A',
        finalAnswer: 'B',
        gradingAnswer: 'B',
        authorAgent: 'author:alpha',
        reviewerAgent: 'reviewer:bravo',
        adjudicatorAgent: 'adjudicator:charlie',
        inputContentHash: `sha256:${'1'.repeat(64)}`,
        correction: {
          required: true,
          originalAnswer: 'A',
          newAnswer: 'B',
          reason: '定义 [证据] 支持 B。',
          evidenceIds: ['q001-evidence-01'],
        },
        evidence: [{
          evidenceId: 'q001-evidence-01',
          sourceId: 'official-source',
          sourceUrl: 'https://example.com/course.pdf',
          locator: { kind: 'page', pageNumber: 7, sectionTitle: '定义' },
        }],
        provenance: {
          analysisContentHash: `sha256:${'2'.repeat(64)}`,
          independentAnswerContentHash: `sha256:${'3'.repeat(64)}`,
          reviewContentHash: `sha256:${'4'.repeat(64)}`,
          reviewedContentHash: `sha256:${'2'.repeat(64)}`,
          adjudicationContentHash: `sha256:${'5'.repeat(64)}`,
        },
      },
      {
        questionNumber: 2,
        status: 'ambiguous',
        originalAnswer: 'B',
        finalAnswer: null,
        gradingAnswer: null,
        authorAgent: 'author:delta',
        reviewerAgent: 'reviewer:echo',
        adjudicatorAgent: 'adjudicator:foxtrot',
        inputContentHash: `sha256:${'6'.repeat(64)}`,
        correction: { required: false, originalAnswer: 'B', newAnswer: null, reason: null, evidenceIds: [] },
        evidence: [],
        provenance: {},
      },
    ],
  });

  assert.equal(reports.answerCorrections.items.length, 1);
  assert.equal(reports.answerCorrections.items[0].originalAnswer, 'A');
  assert.equal(reports.answerCorrections.items[0].correctedAnswer, 'B');
  assert.equal(reports.answerCorrections.items[0].reason, '定义 [证据] 支持 B。');
  assert.equal(reports.answerCorrections.items[0].evidence[0].pageNumber, 7);
  assert.deepEqual(reports.answerCorrections.items[0].agents, {
    author: 'author:alpha',
    reviewer: 'reviewer:bravo',
    adjudicator: 'adjudicator:charlie',
  });
  assert.equal(reports.answerCorrections.items[0].hashes.inputContentHash, `sha256:${'1'.repeat(64)}`);
  assert.match(reports.answerCorrections.items[0].hashes.contentHash, /^sha256:[a-f0-9]{64}$/u);
  assert.equal(reports.ambiguousQuestions.items.length, 1);
  assert.equal(reports.ambiguousQuestions.items[0].gradingEligible, false);
  assert.equal('correctedAnswer' in reports.ambiguousQuestions.items[0], false);
  assert.match(reports.answerCorrectionsMarkdown, /题目 \\\*一\\\*/u);
  assert.match(reports.answerCorrectionsMarkdown, /定义 \\\[证据\\\] 支持 B。/u);
  assert.match(reports.answerCorrectionsMarkdown, /author:alpha \/ reviewer:bravo \/ adjudicator:charlie/u);
  assert.match(reports.answerCorrectionsMarkdown, /输入哈希：sha256:/u);
  assert.doesNotMatch(reports.answerCorrectionsMarkdown, /<script|javascript:/iu);
  assert.match(reports.answerCorrectionsMarkdown, /\n$/u);
  assert.doesNotMatch(reports.answerCorrectionsMarkdown, /\n\n$/u);
  assert.match(reports.ambiguousQuestionsMarkdown, /\n$/u);
  assert.doesNotMatch(reports.ambiguousQuestionsMarkdown, /\n\n$/u);
});
