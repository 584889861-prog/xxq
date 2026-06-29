import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const componentDirectory = dirname(fileURLToPath(import.meta.url));
const companionPath = resolve(componentDirectory, 'Live2DStudyCompanion.tsx');
const publicOutfitRoot = resolve(componentDirectory, '../../public/live2d/study-companion/outfits');

const NEW_COMPANION_OUTFIT_IDS = [
  'street-sailor-pink',
  'yellow-vest-uniform',
  'plaid-jacket-uniform',
  'retro-garden-dress',
  'rabbit-sleepwear',
  'retro-gym-sport',
  'cat-chef',
  'summer-swim',
  'hoodie-backpack',
  'white-lolita',
];
const COMPANION_POSE_IMAGE_FILENAMES = [
  'q-companion-idle.png',
  'q-companion-cheer.png',
  'q-companion-correct.png',
  'q-companion-thinking.png',
];
const MINIMUM_COMPANION_IMAGE_BYTES = 100_000;

describe('Live2DStudyCompanion generated outfit assets', () => {
  it('registers the generated outfit pack in the companion selector', () => {
    const source = readFileSync(companionPath, 'utf8');

    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      expect(source).toContain(`id: '${outfitId}'`);
      expect(source).toContain(`/live2d/study-companion/outfits/${outfitId}/q-companion`);
    }
  });

  it('keeps all generated outfit pose files available for static rendering', () => {
    for (const outfitId of NEW_COMPANION_OUTFIT_IDS) {
      for (const poseFilename of COMPANION_POSE_IMAGE_FILENAMES) {
        const assetPath = resolve(publicOutfitRoot, outfitId, poseFilename);

        expect(existsSync(assetPath), `${outfitId}/${poseFilename}`).toBe(true);
        expect(statSync(assetPath).size, `${outfitId}/${poseFilename}`).toBeGreaterThan(
          MINIMUM_COMPANION_IMAGE_BYTES,
        );
      }
    }
  });
});
