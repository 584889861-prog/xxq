import { resolveWardrobeImagePath } from './manifest';
import type { CompanionPose } from './types';

const IDLE_FALLBACK_POSE: CompanionPose = 'idle';

type CreateWardrobePreloadQueueOptions = {
  currentPose: CompanionPose;
  imagePatterns: readonly string[];
};

export function createWardrobePreloadQueue({
  currentPose,
  imagePatterns,
}: CreateWardrobePreloadQueueOptions): string[] {
  const preloadImagePaths = new Set<string>();
  const preloadPoses = createPreloadPoseOrder(currentPose);

  for (const preloadPose of preloadPoses) {
    for (const imagePattern of imagePatterns) {
      preloadImagePaths.add(resolveWardrobeImagePath(imagePattern, preloadPose));
    }
  }

  return Array.from(preloadImagePaths);
}

function createPreloadPoseOrder(currentPose: CompanionPose): readonly CompanionPose[] {
  if (currentPose === IDLE_FALLBACK_POSE) {
    return [currentPose];
  }

  return [currentPose, IDLE_FALLBACK_POSE];
}
