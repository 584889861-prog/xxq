import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createCompanionVisualReviewEvidenceDraft,
  renderCompanionVisualContactSheetHtml,
  writeCompanionVisualReviewEvidenceDraft,
} from './create-companion-visual-review-evidence-draft.mjs';

test('creates pending evidence entries with a shared contact sheet path', () => {
  const queue = createQueueFixture();
  const draft = createCompanionVisualReviewEvidenceDraft({
    queue,
    contactSheetPath: 'docs/superpowers/audits/contact-sheet.html',
  });

  assert.equal(draft.status, 'draft');
  assert.equal(draft.totalEvidenceItemCount, 1);
  assert.equal(draft.items[0].itemId, 'school-q');
  assert.equal(draft.items[0].finalDecision, 'pending');
  assert.equal(draft.items[0].contactSheet, 'docs/superpowers/audits/contact-sheet.html');
  assert.equal(draft.items[0].checks[queue.items[0].checks[0]], 'pending');
});

test('renders a contact sheet with item images and checks', () => {
  const html = renderCompanionVisualContactSheetHtml(createQueueFixture());

  assert.match(html, /看板娘换装视觉复核 Contact Sheet/u);
  assert.match(html, /school-q/u);
  assert.match(html, /q-companion-idle\.png/u);
  assert.match(html, /body-action-fit/u);
  assert.doesNotMatch(html, /production-approved/u);
});

test('writes evidence JSON and contact sheet HTML', async () => {
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'companion-visual-evidence-'));
  const evidencePath = path.join(temporaryDirectory, 'evidence.json');
  const contactSheetPath = path.join(temporaryDirectory, 'contact-sheet.html');
  const queue = createQueueFixture();
  const evidenceDraft = createCompanionVisualReviewEvidenceDraft({ queue, contactSheetPath });

  await writeCompanionVisualReviewEvidenceDraft({
    evidenceDraft,
    queue,
    evidencePath,
    contactSheetPath,
  });

  assert.equal(JSON.parse(await readFile(evidencePath, 'utf8')).totalEvidenceItemCount, 1);
  assert.match(await readFile(contactSheetPath, 'utf8'), /school-q/u);
});

function createQueueFixture() {
  return {
    generatedAt: '2026-07-03T00:00:00.000Z',
    status: 'pending',
    totalReviewItemCount: 1,
    requiredPoses: ['idle', 'correct'],
    requiredViewports: ['1920x1080', '390x844'],
    items: [
      {
        reviewId: 'top-school-q-visual-review',
        itemId: 'school-q',
        slot: 'top',
        label: '校园 Q 版',
        status: 'pending',
        approvedForProduction: false,
        poses: ['idle', 'correct'],
        imagePaths: {
          idle: '/live2d/study-companion/layers-imagegen/top/school-q/q-companion-idle.png',
          correct: '/live2d/study-companion/layers-imagegen/top/school-q/q-companion-correct.png',
        },
        checks: [
          'body-action-fit: four poses match the current body silhouette and action anchors',
          'slot-only-pixels: no body, face, skin, hand, leg, background, text, watermark, or merged outfit pixels',
        ],
      },
    ],
  };
}
