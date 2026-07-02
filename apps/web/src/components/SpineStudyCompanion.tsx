import { useEffect, useRef } from 'react';

type SpineCompanionPose = 'idle' | 'cheer' | 'correct' | 'thinking';

type SpineStudyCompanionProps = {
  pose: SpineCompanionPose;
  onReady: () => void;
  onFallback: () => void;
};

type PixiApplicationLike = {
  canvas: HTMLCanvasElement;
  stage: {
    addChild: (child: unknown) => void;
  };
  init: (options: {
    width: number;
    height: number;
    backgroundAlpha: number;
    antialias: boolean;
    autoDensity: boolean;
    resolution: number;
  }) => Promise<void>;
  destroy: (removeView?: boolean, options?: { children?: boolean; texture?: boolean; textureSource?: boolean }) => void;
};

type PixiRuntimeModule = {
  Application: new () => PixiApplicationLike;
  Assets: {
    add: (asset: { alias: string; src: string }) => void;
    load: (aliases: string[]) => Promise<unknown>;
  };
};

type SpineSkinLike = {
  addSkin: (skin: SpineSkinLike) => void;
};

type SpineContainerLike = {
  x: number;
  y: number;
  scale: {
    set: (value: number) => void;
  };
  skeleton: {
    data: {
      findAnimation?: (name: string) => unknown;
      findSkin: (name: string) => SpineSkinLike | null;
    };
    setSkin: (skin: SpineSkinLike) => void;
    setupPose: () => void;
    setupPoseSlots: () => void;
  };
  state: {
    data: {
      defaultMix?: number;
    };
    setAnimation: (trackIndex: number, animationName: string, shouldLoop: boolean) => unknown;
  };
  destroy: (options?: { children?: boolean; texture?: boolean; textureSource?: boolean }) => void;
  unloadFromCache?: () => void;
};

type SpineCreateOptions = {
  skeleton: string;
  atlas: string;
  scale: number;
  autoUpdate: boolean;
  allowMissingRegions: boolean;
};

type SpineFactory = {
  new (options: SpineCreateOptions): SpineContainerLike;
  from?: (options: SpineCreateOptions) => SpineContainerLike;
};

type SpineRuntimeModule = {
  Skin: new (name: string) => SpineSkinLike;
  Spine: SpineFactory;
};

type SpineRuntimeInstance = {
  application: PixiApplicationLike;
  spineContainer: SpineContainerLike;
};

const SPINE_COMPANION_SKELETON_ALIAS = 'xqq-study-spine-companion-skeleton';
const SPINE_COMPANION_ATLAS_ALIAS = 'xqq-study-spine-companion-atlas';
const SPINE_COMPANION_SKELETON_PATH = '/live2d/spine-study-companion/q-companion.skel';
const SPINE_COMPANION_ATLAS_PATH = '/live2d/spine-study-companion/q-companion.atlas';
const SPINE_COMPANION_CANVAS_WIDTH = 184;
const SPINE_COMPANION_CANVAS_HEIGHT = 220;
const SPINE_COMPANION_DEVICE_PIXEL_RATIO_LIMIT = 2;
const SPINE_COMPANION_STAGE_CENTER_X = SPINE_COMPANION_CANVAS_WIDTH / 2;
const SPINE_COMPANION_STAGE_BASELINE_Y = 208;
const SPINE_COMPANION_SCALE = 0.58;
const SPINE_COMPANION_ANIMATION_TRACK_INDEX = 0;
const SPINE_COMPANION_DEFAULT_MIX_SECONDS = 0.16;
const SPINE_COMPANION_COMBINED_SKIN = 'xqq-study-combined-wardrobe';
const SPINE_COMPANION_BASE_SKIN = 'skin-base';
const SPINE_COMPANION_WARDROBE_SKINS = [
  { slot: 'headwear', skinName: 'headwear/yellow-helmet' },
  { slot: 'headwear', skinName: 'headwear/study-cap' },
  { slot: 'clothes', skinName: 'clothes/sailor-uniform' },
  { slot: 'accessories', skinName: 'accessories/round-glasses' },
  { slot: 'shoes', skinName: 'shoes/brown-loafers' },
] as const;
const SPINE_COMPANION_ANIMATION_BY_POSE: Record<SpineCompanionPose, string> = {
  idle: 'idle',
  correct: 'correct',
  thinking: 'thinking',
  cheer: 'cheer',
};

export function SpineStudyCompanion({
  pose,
  onReady,
  onFallback,
}: SpineStudyCompanionProps) {
  const hostElementRef = useRef<HTMLDivElement | null>(null);
  const runtimeInstanceRef = useRef<SpineRuntimeInstance | null>(null);
  const poseRef = useRef(pose);
  const onReadyRef = useRef(onReady);
  const onFallbackRef = useRef(onFallback);

  useEffect(() => {
    poseRef.current = pose;
    const runtimeInstance = runtimeInstanceRef.current;
    if (runtimeInstance) {
      playSpineAnimation(runtimeInstance.spineContainer, pose);
    }
  }, [pose]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onFallbackRef.current = onFallback;
  }, [onReady, onFallback]);

  useEffect(() => {
    const hostElement = hostElementRef.current;
    if (!hostElement || typeof window === 'undefined') {
      return undefined;
    }

    let isDisposed = false;
    void (async () => {
      let pendingRuntimeInstance: SpineRuntimeInstance | null = null;
      try {
        const pixiModule = await import('pixi.js') as unknown as PixiRuntimeModule;
        const spineRuntime = await import('@esotericsoftware/spine-pixi-v8') as unknown as SpineRuntimeModule;
        const application = await createSpineApplication(pixiModule);
        const spineContainer = await loadSpineSkeleton(pixiModule, spineRuntime);
        pendingRuntimeInstance = { application, spineContainer };

        if (isDisposed) {
          destroySpineApplication(pendingRuntimeInstance);
          pendingRuntimeInstance = null;
          return;
        }

        const hasCompleteWardrobe = createCombinedWardrobeSkin(spineRuntime, spineContainer);
        if (!hasCompleteWardrobe) {
          throw new Error('Spine companion wardrobe skins are incomplete.');
        }

        positionSpineContainer(spineContainer);
        playSpineAnimation(spineContainer, poseRef.current);
        application.stage.addChild(spineContainer);
        hostElement.replaceChildren(application.canvas);
        runtimeInstanceRef.current = pendingRuntimeInstance;
        pendingRuntimeInstance = null;
        onReadyRef.current();
      } catch (error) {
        if (pendingRuntimeInstance) {
          destroySpineApplication(pendingRuntimeInstance);
        }
        if (!isDisposed) {
          console.warn('Spine companion failed to load; falling back to layered companion.', error);
          onFallbackRef.current();
        }
      }
    })();

    return () => {
      isDisposed = true;
      const runtimeInstance = runtimeInstanceRef.current;
      runtimeInstanceRef.current = null;
      if (runtimeInstance) {
        destroySpineApplication(runtimeInstance);
      }
      hostElement.replaceChildren();
    };
  }, []);

  return <div ref={hostElementRef} className="live2dStudyCompanionSpineCanvas" aria-hidden="true" />;
}

async function createSpineApplication(pixiModule: PixiRuntimeModule): Promise<PixiApplicationLike> {
  const application = new pixiModule.Application();
  const devicePixelRatio = typeof window === 'undefined'
    ? 1
    : Math.min(window.devicePixelRatio || 1, SPINE_COMPANION_DEVICE_PIXEL_RATIO_LIMIT);
  await application.init({
    width: SPINE_COMPANION_CANVAS_WIDTH,
    height: SPINE_COMPANION_CANVAS_HEIGHT,
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: devicePixelRatio,
  });
  application.canvas.style.pointerEvents = 'none';
  application.canvas.style.width = '100%';
  application.canvas.style.height = '100%';
  return application;
}

async function loadSpineSkeleton(
  pixiModule: PixiRuntimeModule,
  spineRuntime: SpineRuntimeModule,
): Promise<SpineContainerLike> {
  addSpineAssetAlias(pixiModule, SPINE_COMPANION_SKELETON_ALIAS, SPINE_COMPANION_SKELETON_PATH);
  addSpineAssetAlias(pixiModule, SPINE_COMPANION_ATLAS_ALIAS, SPINE_COMPANION_ATLAS_PATH);
  await pixiModule.Assets.load([SPINE_COMPANION_SKELETON_ALIAS, SPINE_COMPANION_ATLAS_ALIAS]);

  const spineCreateOptions: SpineCreateOptions = {
    skeleton: SPINE_COMPANION_SKELETON_ALIAS,
    atlas: SPINE_COMPANION_ATLAS_ALIAS,
    scale: 1,
    autoUpdate: true,
    allowMissingRegions: false,
  };
  return spineRuntime.Spine.from
    ? spineRuntime.Spine.from(spineCreateOptions)
    : new spineRuntime.Spine(spineCreateOptions);
}

function addSpineAssetAlias(pixiModule: PixiRuntimeModule, alias: string, src: string): void {
  try {
    pixiModule.Assets.add({ alias, src });
  } catch {
    // Pixi keeps global asset aliases; a repeated companion mount can reuse the existing alias.
  }
}

function createCombinedWardrobeSkin(
  spineRuntime: SpineRuntimeModule,
  spineContainer: SpineContainerLike,
): boolean {
  const skeletonData = spineContainer.skeleton.data;
  const combinedSkin = new spineRuntime.Skin(SPINE_COMPANION_COMBINED_SKIN);
  const baseSkin = skeletonData.findSkin(SPINE_COMPANION_BASE_SKIN);
  if (!baseSkin) {
    return false;
  }

  combinedSkin.addSkin(baseSkin);
  for (const wardrobeSkin of SPINE_COMPANION_WARDROBE_SKINS) {
    const skin = skeletonData.findSkin(wardrobeSkin.skinName);
    if (!skin) {
      console.warn(`Spine companion missing ${wardrobeSkin.slot} skin: ${wardrobeSkin.skinName}`);
      return false;
    }
    combinedSkin.addSkin(skin);
  }

  spineContainer.skeleton.setSkin(combinedSkin);
  spineContainer.skeleton.setupPoseSlots();
  return true;
}

function positionSpineContainer(spineContainer: SpineContainerLike): void {
  spineContainer.x = SPINE_COMPANION_STAGE_CENTER_X;
  spineContainer.y = SPINE_COMPANION_STAGE_BASELINE_Y;
  spineContainer.scale.set(SPINE_COMPANION_SCALE);
}

function playSpineAnimation(spineContainer: SpineContainerLike, pose: SpineCompanionPose): void {
  const animationName = SPINE_COMPANION_ANIMATION_BY_POSE[pose];
  const fallbackAnimationName = SPINE_COMPANION_ANIMATION_BY_POSE.idle;
  const resolvedAnimationName = hasSpineAnimation(spineContainer, animationName)
    ? animationName
    : fallbackAnimationName;

  spineContainer.state.data.defaultMix = SPINE_COMPANION_DEFAULT_MIX_SECONDS;
  spineContainer.skeleton.setupPose();
  spineContainer.state.setAnimation(SPINE_COMPANION_ANIMATION_TRACK_INDEX, resolvedAnimationName, true);
}

function hasSpineAnimation(spineContainer: SpineContainerLike, animationName: string): boolean {
  const findAnimation = spineContainer.skeleton.data.findAnimation;
  return typeof findAnimation === 'function'
    ? Boolean(findAnimation(animationName))
    : true;
}

function destroySpineApplication(runtimeInstance: SpineRuntimeInstance): void {
  try {
    runtimeInstance.spineContainer.unloadFromCache?.();
    runtimeInstance.spineContainer.destroy({ children: true, texture: false, textureSource: false });
  } finally {
    runtimeInstance.application.destroy(true, { children: true, texture: false, textureSource: false });
  }
}
