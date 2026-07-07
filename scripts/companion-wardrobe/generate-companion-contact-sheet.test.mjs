import test from 'node:test';
import assert from 'node:assert/strict';

async function loadContactSheetPlanModule() {
  try {
    return await import('./generate-companion-contact-sheet.mjs');
  } catch (error) {
    assert.fail(error instanceof Error ? error.message : String(error));
  }
}

function createSampleCombinations() {
  return [
    {
      id: 'default',
      selection: {
        top: 'academy-cardigan',
        bottom: 'pleated-skirt',
      },
    },
    {
      id: 'mix-1',
      selection: {
        top: 'sailor-blouse',
        bottom: 'training-shorts',
      },
    },
  ];
}

test('creates plan entries in combination-major pose order', async () => {
  const { createContactSheetPlan } = await loadContactSheetPlanModule();
  const combinations = createSampleCombinations();

  const contactSheetPlan = createContactSheetPlan({
    poses: ['idle', 'correct'],
    combinations,
  });

  assert.deepEqual(
    contactSheetPlan.map((planEntry) => planEntry.id),
    ['default-idle', 'default-correct', 'mix-1-idle', 'mix-1-correct'],
  );
});

test('returns deterministic output for the same input', async () => {
  const { createContactSheetPlan } = await loadContactSheetPlanModule();
  const input = {
    poses: ['idle', 'correct'],
    combinations: createSampleCombinations(),
  };

  const firstContactSheetPlan = createContactSheetPlan(input);
  const secondContactSheetPlan = createContactSheetPlan(input);

  assert.deepEqual(secondContactSheetPlan, firstContactSheetPlan);
});

test('preserves selection objects without mutation', async () => {
  const { createContactSheetPlan } = await loadContactSheetPlanModule();
  const combinations = createSampleCombinations();
  const originalCombinationsSnapshot = structuredClone(combinations);

  const contactSheetPlan = createContactSheetPlan({
    poses: ['idle', 'correct'],
    combinations,
  });

  assert.strictEqual(contactSheetPlan[0].selection, combinations[0].selection);
  assert.strictEqual(contactSheetPlan[2].selection, combinations[1].selection);
  assert.deepEqual(combinations, originalCombinationsSnapshot);
});

test('returns an empty plan for empty combinations', async () => {
  const { createContactSheetPlan } = await loadContactSheetPlanModule();

  const contactSheetPlan = createContactSheetPlan({
    poses: ['idle', 'correct'],
    combinations: [],
  });

  assert.deepEqual(contactSheetPlan, []);
});
