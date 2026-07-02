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
};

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
const SKELETAL_COMPANION_WARDROBE_ATTACHMENTS: Record<SkeletalCompanionSlot, SkeletalCompanionAttachment> = {
  headwear: { bone: 'head', id: 'headwear/yellow-helmet' },
  accessories: { bone: 'head', id: 'accessories/round-glasses' },
  clothes: { bone: 'torso', id: 'clothes/sailor-uniform' },
  skirt: { bone: 'torso', id: 'clothes/navy-skirt' },
  leftShoe: { bone: 'leftLeg', id: 'shoes/brown-loafers' },
  rightShoe: { bone: 'rightLeg', id: 'shoes/brown-loafers' },
};
const SKELETAL_COMPANION_POSE_PARAMETERS: Record<SkeletalCompanionPose, Record<string, string>> = {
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
      style={createSkeletalCompanionStyle(pose, parameters)}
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
        <span className="live2dStudyCompanionSkeletonSlot accessories" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.accessories.id} />
        <span className="live2dStudyCompanionSkeletonSlot headwear" data-attachment={SKELETAL_COMPANION_WARDROBE_ATTACHMENTS.headwear.id} />
      </div>
    </div>
  );
}

function createSkeletalCompanionStyle(
  pose: SkeletalCompanionPose,
  parameters: SkeletalCompanionParameters,
): CSSProperties {
  const poseStyle = SKELETAL_COMPANION_POSE_PARAMETERS[pose];
  return Object.entries(SKELETAL_COMPANION_PARAMETER_VARIABLES).reduce<CSSProperties>(
    (style, [parameterKey, cssVariableName]) => ({
      ...style,
      [cssVariableName]: formatSkeletalCompanionParameter(
        parameterKey as SkeletalCompanionParameterKey,
        parameters[parameterKey as SkeletalCompanionParameterKey],
      ),
    }),
    { ...poseStyle },
  );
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
