import type { CSSProperties } from 'react';

type AiRiggedCompanionPose = 'idle' | 'cheer' | 'correct' | 'thinking';
type AiRiggedCompanionAction = 'naturalBlink' | 'breathing' | 'nod' | 'shakeHead' | 'patShrink' | 'correctHappy' | 'wrongComfort' | 'sleepClosed';
type AiRiggedCompanionExpression = 'normal' | 'smile' | 'happy' | 'shy' | 'thinking' | 'wronged' | 'sleepy' | 'closed';
type AiRiggedCompanionParameterKey = 'eyeOpen' | 'mouthForm' | 'mouthOpen' | 'headAngleX' | 'headAngleZ' | 'bodyAngleZ' | 'browForm';
type AiRiggedCompanionParameters = Record<AiRiggedCompanionParameterKey, number>;
type AiRiggedCompanionBone = 'head' | 'torso' | 'leftArm' | 'rightArm' | 'skirt' | 'leftLeg' | 'rightLeg';
type AiRiggedCompanionStyle = CSSProperties & Record<`--${string}`, string>;

export type AiRiggedStudyCompanionProps = {
  action: AiRiggedCompanionAction;
  expression: AiRiggedCompanionExpression;
  parameters: AiRiggedCompanionParameters;
  pose: AiRiggedCompanionPose;
};

const AI_RIGGED_COMPANION_ASSET_BASE_PATH = '/live2d/study-companion/ai-beauty-rig';
const AI_RIGGED_COMPANION_BONES: AiRiggedCompanionBone[] = [
  'leftLeg',
  'rightLeg',
  'torso',
  'skirt',
  'leftArm',
  'rightArm',
  'head',
];
const AI_RIGGED_COMPANION_ASSETS: Record<AiRiggedCompanionBone, string> = {
  head: 'head.png',
  torso: 'torso.png',
  leftArm: 'left-arm.png',
  rightArm: 'right-arm.png',
  skirt: 'skirt.png',
  leftLeg: 'left-leg.png',
  rightLeg: 'right-leg.png',
};
const AI_RIGGED_COMPANION_POSE_PARAMETERS: Record<AiRiggedCompanionPose, Record<`--${string}`, string>> = {
  idle: {
    '--ai-rig-body-y': '0px',
    '--ai-rig-body-z': '0deg',
    '--ai-rig-body-y-rotate': '0deg',
    '--ai-rig-depth': '0px',
    '--ai-rig-head-y': '0px',
    '--ai-rig-left-arm-z': '-2deg',
    '--ai-rig-right-arm-z': '2deg',
    '--ai-rig-left-leg-z': '0deg',
    '--ai-rig-right-leg-z': '0deg',
  },
  correct: {
    '--ai-rig-body-y': '-2px',
    '--ai-rig-body-z': '2deg',
    '--ai-rig-body-y-rotate': '-4deg',
    '--ai-rig-depth': '-2px',
    '--ai-rig-head-y': '-4px',
    '--ai-rig-left-arm-z': '-10deg',
    '--ai-rig-right-arm-z': '10deg',
    '--ai-rig-left-leg-z': '-1deg',
    '--ai-rig-right-leg-z': '1deg',
  },
  thinking: {
    '--ai-rig-body-y': '2px',
    '--ai-rig-body-z': '-2deg',
    '--ai-rig-body-y-rotate': '5deg',
    '--ai-rig-depth': '2px',
    '--ai-rig-head-y': '2px',
    '--ai-rig-left-arm-z': '6deg',
    '--ai-rig-right-arm-z': '-6deg',
    '--ai-rig-left-leg-z': '1deg',
    '--ai-rig-right-leg-z': '-1deg',
  },
  cheer: {
    '--ai-rig-body-y': '-5px',
    '--ai-rig-body-z': '4deg',
    '--ai-rig-body-y-rotate': '-7deg',
    '--ai-rig-depth': '-4px',
    '--ai-rig-head-y': '-7px',
    '--ai-rig-left-arm-z': '-18deg',
    '--ai-rig-right-arm-z': '18deg',
    '--ai-rig-left-leg-z': '-2deg',
    '--ai-rig-right-leg-z': '2deg',
  },
};
const AI_RIGGED_COMPANION_PARAMETER_VARIABLES: Record<AiRiggedCompanionParameterKey, string> = {
  eyeOpen: '--ai-rig-eye-open',
  mouthForm: '--ai-rig-mouth-form',
  mouthOpen: '--ai-rig-mouth-open',
  headAngleX: '--ai-rig-head-x',
  headAngleZ: '--ai-rig-feedback-head-z',
  bodyAngleZ: '--ai-rig-feedback-body-z',
  browForm: '--ai-rig-face-y',
};

export function AiRiggedStudyCompanion({
  action,
  expression,
  parameters,
  pose,
}: AiRiggedStudyCompanionProps) {
  return (
    <div
      className="live2dStudyCompanionAiRigRole"
      data-companion-action={action}
      data-companion-bones={AI_RIGGED_COMPANION_BONES.join(' ')}
      data-companion-expression={expression}
      data-companion-pose={pose}
      style={createAiRiggedCompanionStyle(pose, parameters)}
      aria-hidden="true"
    >
      <span className="live2dStudyCompanionAiRigShadow" />
      <span className="live2dStudyCompanionAiRigBone leftLeg" data-bone="leftLeg" />
      <span className="live2dStudyCompanionAiRigBone rightLeg" data-bone="rightLeg" />
      <span className="live2dStudyCompanionAiRigBone torso" data-bone="torso" />
      <span className="live2dStudyCompanionAiRigBone skirt" data-bone="skirt" />
      <span className="live2dStudyCompanionAiRigBone leftArm" data-bone="leftArm" />
      <span className="live2dStudyCompanionAiRigBone rightArm" data-bone="rightArm" />
      <span className="live2dStudyCompanionAiRigBone head" data-bone="head" />
    </div>
  );
}

function createAiRiggedCompanionStyle(
  pose: AiRiggedCompanionPose,
  parameters: AiRiggedCompanionParameters,
): AiRiggedCompanionStyle {
  return Object.entries(AI_RIGGED_COMPANION_PARAMETER_VARIABLES).reduce<AiRiggedCompanionStyle>(
    (style, [parameterKey, cssVariableName]) => ({
      ...style,
      [cssVariableName]: formatAiRiggedCompanionParameter(
        parameterKey as AiRiggedCompanionParameterKey,
        parameters[parameterKey as AiRiggedCompanionParameterKey],
      ),
    }),
    {
      ...AI_RIGGED_COMPANION_POSE_PARAMETERS[pose],
      '--ai-rig-asset-head': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.head),
      '--ai-rig-asset-torso': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.torso),
      '--ai-rig-asset-left-arm': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.leftArm),
      '--ai-rig-asset-right-arm': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.rightArm),
      '--ai-rig-asset-skirt': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.skirt),
      '--ai-rig-asset-left-leg': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.leftLeg),
      '--ai-rig-asset-right-leg': createAiRiggedAssetUrl(AI_RIGGED_COMPANION_ASSETS.rightLeg),
    } satisfies AiRiggedCompanionStyle,
  );
}

function createAiRiggedAssetUrl(filename: string): string {
  return `url("${AI_RIGGED_COMPANION_ASSET_BASE_PATH}/${filename}")`;
}

function formatAiRiggedCompanionParameter(parameterKey: AiRiggedCompanionParameterKey, value: number): string {
  if (parameterKey === 'headAngleX') {
    return `${value}px`;
  }
  if (parameterKey === 'headAngleZ' || parameterKey === 'bodyAngleZ') {
    return `${value}deg`;
  }
  if (parameterKey === 'browForm') {
    return `${Math.max(-10, Math.min(10, value)) / 2}deg`;
  }
  if (parameterKey === 'mouthOpen') {
    return `${value}px`;
  }
  if (parameterKey === 'mouthForm') {
    return `${Math.round(42 + value * 44)}%`;
  }
  return String(value);
}
