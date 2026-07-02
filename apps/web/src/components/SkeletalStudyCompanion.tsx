import type { CSSProperties } from 'react';

type SkeletalCompanionPose = 'idle' | 'cheer' | 'correct' | 'thinking';
type SkeletalCompanionAction = 'naturalBlink' | 'breathing' | 'nod' | 'shakeHead' | 'patShrink' | 'correctHappy' | 'wrongComfort' | 'sleepClosed';
type SkeletalCompanionExpression = 'normal' | 'smile' | 'happy' | 'shy' | 'thinking' | 'wronged' | 'sleepy' | 'closed';
type SkeletalCompanionParameterKey = 'eyeOpen' | 'mouthForm' | 'mouthOpen' | 'headAngleX' | 'headAngleZ' | 'bodyAngleZ' | 'browForm';
type SkeletalCompanionParameters = Record<SkeletalCompanionParameterKey, number>;
type SkeletalCompanionBone = 'torso' | 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
type SkeletalCompanionSlot = 'headwear' | 'accessories' | 'clothes' | 'skirt' | 'leftShoe' | 'rightShoe';
type SkeletalCompanionAttachment = {
  bone: SkeletalCompanionBone;
  id: string;
  image: string;
};
type SkeletalCompanionStyle = CSSProperties & Record<`--${string}`, string>;

export type SkeletalStudyCompanionProps = {
  action: SkeletalCompanionAction;
  expression: SkeletalCompanionExpression;
  parameters: SkeletalCompanionParameters;
  pose: SkeletalCompanionPose;
};

const SKELETAL_COMPANION_BONES: SkeletalCompanionBone[] = [
  'torso',
  'head',
  'leftArm',
  'rightArm',
  'leftLeg',
  'rightLeg',
];
const SKELETAL_COMPANION_ASSET_BASE_PATH = '/live2d/skeletal-companion';
const SKELETAL_COMPANION_ASSETS = {
  body: 'base-body.png',
  head: 'base-head.png',
  hairBack: 'hair-back.png',
  hairBangs: 'hair-bangs.png',
  faceFeatures: 'face-features.png',
  headwear: 'headwear-yellow-helmet.png',
  accessories: 'accessories-round-glasses.png',
  clothes: 'clothes-sailor-uniform.png',
  skirt: 'clothes-navy-skirt.png',
  shoes: 'shoes-brown-loafers.png',
} as const;
const SKELETAL_COMPANION_WARDROBE_ATTACHMENTS: Record<SkeletalCompanionSlot, SkeletalCompanionAttachment> = {
  headwear: { bone: 'head', id: 'headwear/yellow-helmet', image: SKELETAL_COMPANION_ASSETS.headwear },
  accessories: { bone: 'head', id: 'accessories/round-glasses', image: SKELETAL_COMPANION_ASSETS.accessories },
  clothes: { bone: 'torso', id: 'clothes/sailor-uniform', image: SKELETAL_COMPANION_ASSETS.clothes },
  skirt: { bone: 'torso', id: 'clothes/navy-skirt', image: SKELETAL_COMPANION_ASSETS.skirt },
  leftShoe: { bone: 'leftLeg', id: 'shoes/brown-loafers', image: SKELETAL_COMPANION_ASSETS.shoes },
  rightShoe: { bone: 'rightLeg', id: 'shoes/brown-loafers', image: SKELETAL_COMPANION_ASSETS.shoes },
};
const SKELETAL_COMPANION_POSE_PARAMETERS: Record<SkeletalCompanionPose, Record<`--${string}`, string>> = {
  idle: {
    '--skeleton-body-z': '0deg',
    '--skeleton-depth': '0px',
    '--skeleton-head-y': '0px',
    '--skeleton-left-arm-z': '-13deg',
    '--skeleton-right-arm-z': '13deg',
    '--skeleton-left-leg-z': '4deg',
    '--skeleton-right-leg-z': '-4deg',
  },
  correct: {
    '--skeleton-body-z': '3deg',
    '--skeleton-depth': '-2px',
    '--skeleton-head-y': '-3px',
    '--skeleton-left-arm-z': '-32deg',
    '--skeleton-right-arm-z': '26deg',
    '--skeleton-left-leg-z': '2deg',
    '--skeleton-right-leg-z': '-8deg',
  },
  thinking: {
    '--skeleton-body-z': '-3deg',
    '--skeleton-depth': '2px',
    '--skeleton-head-y': '2px',
    '--skeleton-left-arm-z': '-4deg',
    '--skeleton-right-arm-z': '-18deg',
    '--skeleton-left-leg-z': '7deg',
    '--skeleton-right-leg-z': '-2deg',
  },
  cheer: {
    '--skeleton-body-z': '4deg',
    '--skeleton-depth': '-4px',
    '--skeleton-head-y': '-5px',
    '--skeleton-left-arm-z': '-48deg',
    '--skeleton-right-arm-z': '43deg',
    '--skeleton-left-leg-z': '-3deg',
    '--skeleton-right-leg-z': '3deg',
  },
};
const SKELETAL_COMPANION_PARAMETER_VARIABLES: Record<SkeletalCompanionParameterKey, string> = {
  eyeOpen: '--skeleton-eye-open',
  mouthForm: '--skeleton-mouth-form',
  mouthOpen: '--skeleton-mouth-open',
  headAngleX: '--skeleton-head-x',
  headAngleZ: '--skeleton-head-z',
  bodyAngleZ: '--skeleton-feedback-body-z',
  browForm: '--skeleton-brow-z',
};

export function SkeletalStudyCompanion({
  action,
  expression,
  parameters,
  pose,
}: SkeletalStudyCompanionProps) {
  return (
    <div
      className="live2dStudyCompanionSkeletonRole"
      data-companion-action={action}
      data-companion-bones={SKELETAL_COMPANION_BONES.join(' ')}
      data-companion-expression={expression}
      data-companion-pose={pose}
      style={createSkeletalCompanionStyle(pose, parameters, SKELETAL_COMPANION_ASSETS)}
      aria-hidden="true"
    >
      <span className="live2dStudyCompanionSkeletonShadow" />
      <span className="live2dStudyCompanionSkeletonBone torso" data-bone="torso" />
      <span className="live2dStudyCompanionSkeletonSlot clothes" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.clothes.id} />
      <span className="live2dStudyCompanionSkeletonSlot skirt" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.skirt.id} />
      <span className="live2dStudyCompanionSkeletonBone leftArm" data-bone="leftArm" />
      <span className="live2dStudyCompanionSkeletonBone rightArm" data-bone="rightArm" />
      <span className="live2dStudyCompanionSkeletonBone leftLeg" data-bone="leftLeg" />
      <span className="live2dStudyCompanionSkeletonBone rightLeg" data-bone="rightLeg" />
      <span className="live2dStudyCompanionSkeletonSlot leftShoe" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.leftShoe.id} />
      <span className="live2dStudyCompanionSkeletonSlot rightShoe" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.rightShoe.id} />
      <div className="live2dStudyCompanionSkeletonBone head" data-bone="head">
        <span className="live2dStudyCompanionSkeletonHairBack" />
        <span className="live2dStudyCompanionSkeletonFace" />
        <span className="live2dStudyCompanionSkeletonHairBang left" />
        <span className="live2dStudyCompanionSkeletonHairBang center" />
        <span className="live2dStudyCompanionSkeletonHairBang right" />
        <span className="live2dStudyCompanionSkeletonBrow left" />
        <span className="live2dStudyCompanionSkeletonBrow right" />
        <span className="live2dStudyCompanionSkeletonEye left" />
        <span className="live2dStudyCompanionSkeletonEye right" />
        <span className="live2dStudyCompanionSkeletonMouth" />
        <span className="live2dStudyCompanionSkeletonFaceFeatures" />
        <span className="live2dStudyCompanionSkeletonSlot accessories" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.accessories.id} />
        <span className="live2dStudyCompanionSkeletonSlot headwear" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.headwear.id} />
      </div>
    </div>
  );
}

function createSkeletalCompanionStyle(
  pose: SkeletalCompanionPose,
  parameters: SkeletalCompanionParameters,
  assets: typeof SKELETAL_COMPANION_ASSETS,
): SkeletalCompanionStyle {
  const poseStyle = SKELETAL_COMPANION_POSE_PARAMETERS[pose];
  return Object.entries(SKELETAL_COMPANION_PARAMETER_VARIABLES).reduce<SkeletalCompanionStyle>(
    (style, [parameterKey, cssVariableName]) => ({
      ...style,
      [cssVariableName]: formatSkeletalCompanionParameter(
        parameterKey as SkeletalCompanionParameterKey,
        parameters[parameterKey as SkeletalCompanionParameterKey],
      ),
    }),
    {
      ...poseStyle,
      '--skeleton-asset-body': createSkeletalAssetUrl(assets.body),
      '--skeleton-asset-head': createSkeletalAssetUrl(assets.head),
      '--skeleton-asset-hair-back': createSkeletalAssetUrl(assets.hairBack),
      '--skeleton-asset-hair-bangs': createSkeletalAssetUrl(assets.hairBangs),
      '--skeleton-asset-face-features': createSkeletalAssetUrl(assets.faceFeatures),
      '--skeleton-asset-headwear': createSkeletalAssetUrl(assets.headwear),
      '--skeleton-asset-accessories': createSkeletalAssetUrl(assets.accessories),
      '--skeleton-asset-clothes': createSkeletalAssetUrl(assets.clothes),
      '--skeleton-asset-skirt': createSkeletalAssetUrl(assets.skirt),
      '--skeleton-asset-shoes': createSkeletalAssetUrl(assets.shoes),
    } satisfies SkeletalCompanionStyle,
  );
}

function createSkeletalAssetUrl(filename: string): string {
  return `url("${SKELETAL_COMPANION_ASSET_BASE_PATH}/${filename}")`;
}

function formatSkeletalCompanionParameter(parameterKey: SkeletalCompanionParameterKey, value: number): string {
  if (parameterKey === 'headAngleX') {
    return `${value}px`;
  }
  if (parameterKey === 'headAngleZ' || parameterKey === 'bodyAngleZ' || parameterKey === 'browForm') {
    return `${value}deg`;
  }
  if (parameterKey === 'mouthOpen') {
    return `${value}px`;
  }
  if (parameterKey === 'mouthForm') {
    return `${Math.round(42 + value * 44)}%`;
  }
  return String(value);
}
