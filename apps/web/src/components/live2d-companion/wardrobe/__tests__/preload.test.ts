import { describe, expect, it } from 'vitest';

import { createWardrobePreloadQueue } from '../preload';

const TOP_IMAGE_PATTERN = '/live2d/study-companion/layers-production/top/top-a/q-companion-{pose}.png';
const SHOES_IMAGE_PATTERN = '/live2d/study-companion/layers-production/shoes/shoes-a/q-companion-{pose}.png';

describe('createWardrobePreloadQueue', () => {
  it('prioritizes the current pose before idle fallback and removes duplicate image patterns', () => {
    const preloadQueue = createWardrobePreloadQueue({
      currentPose: 'cheer',
      imagePatterns: [TOP_IMAGE_PATTERN, TOP_IMAGE_PATTERN],
    });

    expect(preloadQueue).toEqual([
      '/live2d/study-companion/layers-production/top/top-a/q-companion-cheer.png',
      '/live2d/study-companion/layers-production/top/top-a/q-companion-idle.png',
    ]);
  });

  it('keeps distinct image patterns in stable order before idle fallback and removes duplicates', () => {
    const preloadQueue = createWardrobePreloadQueue({
      currentPose: 'correct',
      imagePatterns: [TOP_IMAGE_PATTERN, SHOES_IMAGE_PATTERN, TOP_IMAGE_PATTERN],
    });

    expect(preloadQueue).toEqual([
      '/live2d/study-companion/layers-production/top/top-a/q-companion-correct.png',
      '/live2d/study-companion/layers-production/shoes/shoes-a/q-companion-correct.png',
      '/live2d/study-companion/layers-production/top/top-a/q-companion-idle.png',
      '/live2d/study-companion/layers-production/shoes/shoes-a/q-companion-idle.png',
    ]);
  });

  it('returns one idle asset when current pose already is idle', () => {
    const preloadQueue = createWardrobePreloadQueue({
      currentPose: 'idle',
      imagePatterns: [SHOES_IMAGE_PATTERN, SHOES_IMAGE_PATTERN],
    });

    expect(preloadQueue).toEqual([
      '/live2d/study-companion/layers-production/shoes/shoes-a/q-companion-idle.png',
    ]);
  });

  it('returns an empty queue for empty image patterns', () => {
    expect(createWardrobePreloadQueue({ currentPose: 'thinking', imagePatterns: [] })).toEqual([]);
  });

  it('rejects remote URLs and traversal paths', () => {
    expect(() =>
      createWardrobePreloadQueue({
        currentPose: 'cheer',
        imagePatterns: ['https://example.com/q-companion-{pose}.png?token=secret-value'],
      }),
    ).toThrow(/^invalid wardrobe asset path$/u);

    expect(() =>
      createWardrobePreloadQueue({
        currentPose: 'cheer',
        imagePatterns: ['/live2d/study-companion/layers-production/../q-companion-{pose}.png'],
      }),
    ).toThrow(/^invalid wardrobe asset path$/u);
  });
});
