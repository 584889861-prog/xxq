import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { EyeInvisibleOutlined, SkinOutlined } from '@ant-design/icons';
import { Button as AntdButton, Select } from 'antd';
import type { Widget } from 'l2d-widget';
import { AiRiggedStudyCompanion } from './AiRiggedStudyCompanion';
import { SkeletalStudyCompanion } from './SkeletalStudyCompanion';

type CompanionFeedback = 'correct' | 'wrong' | 'idle';
type CompanionPose = 'idle' | 'cheer' | 'correct' | 'thinking';
type CompanionExpression = 'normal' | 'smile' | 'happy' | 'shy' | 'thinking' | 'wronged' | 'sleepy' | 'closed';
type CompanionAction = 'naturalBlink' | 'breathing' | 'nod' | 'shakeHead' | 'patShrink' | 'correctHappy' | 'wrongComfort' | 'sleepClosed';
type CompanionParameterKey = 'eyeOpen' | 'mouthForm' | 'mouthOpen' | 'headAngleX' | 'headAngleZ' | 'bodyAngleZ' | 'browForm';
type CompanionLive2DParameters = Record<CompanionParameterKey, number>;
type CompanionOutfit = {
  id: string;
  label: string;
  pathPrefix: string;
  type: 'aiRig' | 'skeleton' | 'layered' | 'static' | 'live2d';
};
type Live2DWidgetWithCanvas = Widget & {
  l2d: {
    getCanvas?: () => HTMLCanvasElement | null;
  };
};

export type Live2DStudyCompanionProps = {
  enabled: boolean;
  isActive: boolean;
  answeredCount: number;
  correctStreak: number;
  lastFeedback: CompanionFeedback;
};

const LIVE2D_MODEL_PATH = '/live2d/shizuku/assets/shizuku.model.json';
const COMPANION_VISIBLE_STORAGE_KEY = 'xqq-study.live2d-companion-visible';
const COMPANION_OUTFIT_STORAGE_KEY = 'xqq-study.live2d-companion-outfit';
const COMPANION_OUTFIT_STORAGE_VERSION_KEY = 'xqq-study.live2d-companion-outfit-version';
const COMPANION_OUTFIT_STORAGE_VERSION = 'ai-beauty-rig-default-v1';
const AI_COMPANION_OUTFIT_ID = 'ai-beauty-rig-study-companion';
const LIVE2D_COMPANION_OUTFIT_ID = 'live2d-shizuku';
const SKELETAL_COMPANION_OUTFIT_ID = 'open-skeleton-study-companion';
const DEFAULT_COMPANION_OUTFIT_ID = AI_COMPANION_OUTFIT_ID;
const LAYERED_COMPANION_OUTFIT_ID = 'layered-study-companion';
const AI_STATIC_COMPANION_OUTFIT_ID = 'ai-beauty-static-study-companion';
const POINTER_EVENTS_NONE = 'none';
const COMPANION_PARAMETER_CSS_VARIABLES: Record<CompanionParameterKey, string> = {
  eyeOpen: '--companion-eye-open',
  mouthForm: '--companion-mouth-form',
  mouthOpen: '--companion-mouth-open',
  headAngleX: '--companion-head-angle-x',
  headAngleZ: '--companion-head-angle-z',
  bodyAngleZ: '--companion-body-angle-z',
  browForm: '--companion-brow-form',
};
const COMPANION_POSE_IMAGE_FILENAMES: Record<CompanionPose, string> = {
  idle: 'q-companion-idle.png',
  cheer: 'q-companion-cheer.png',
  correct: 'q-companion-correct.png',
  thinking: 'q-companion-thinking.png',
};
const AI_COMPANION_OUTFIT: CompanionOutfit = {
  id: AI_COMPANION_OUTFIT_ID,
  label: 'AI 美少女骨骼',
  pathPrefix: '',
  type: 'aiRig',
};
const DEFAULT_COMPANION_OUTFIT = AI_COMPANION_OUTFIT;
const SKELETAL_COMPANION_OUTFIT: CompanionOutfit = {
  id: SKELETAL_COMPANION_OUTFIT_ID,
  label: '开源骨骼换装',
  pathPrefix: '',
  type: 'skeleton',
};
const LAYERED_COMPANION_OUTFIT: CompanionOutfit = {
  id: LAYERED_COMPANION_OUTFIT_ID,
  label: '分层角色',
  pathPrefix: '',
  type: 'layered',
};
const STATIC_COMPANION_OUTFIT: CompanionOutfit = {
  id: 'school-q',
  label: '校园 Q 版',
  pathPrefix: '/live2d/study-companion/q-companion',
  type: 'static',
};
const AI_STATIC_COMPANION_OUTFIT: CompanionOutfit = {
  id: AI_STATIC_COMPANION_OUTFIT_ID,
  label: 'AI 美少女立绘',
  pathPrefix: '/live2d/study-companion/ai-beauty/q-companion',
  type: 'static',
};
const COMPANION_OUTFITS: CompanionOutfit[] = [
  DEFAULT_COMPANION_OUTFIT,
  SKELETAL_COMPANION_OUTFIT,
  LAYERED_COMPANION_OUTFIT,
  AI_STATIC_COMPANION_OUTFIT,
  STATIC_COMPANION_OUTFIT,
  {
    id: 'spring',
    label: '春季常服',
    pathPrefix: '/live2d/study-companion/outfits/spring/q-companion',
    type: 'static',
  },
  {
    id: 'summer',
    label: '夏季常服',
    pathPrefix: '/live2d/study-companion/outfits/summer/q-companion',
    type: 'static',
  },
  {
    id: 'autumn',
    label: '秋季常服',
    pathPrefix: '/live2d/study-companion/outfits/autumn/q-companion',
    type: 'static',
  },
  {
    id: 'winter',
    label: '冬季常服',
    pathPrefix: '/live2d/study-companion/outfits/winter/q-companion',
    type: 'static',
  },
  {
    id: 'casual',
    label: '日常服',
    pathPrefix: '/live2d/study-companion/outfits/casual/q-companion',
    type: 'static',
  },
  {
    id: 'pajamas',
    label: '睡衣',
    pathPrefix: '/live2d/study-companion/outfits/pajamas/q-companion',
    type: 'static',
  },
  {
    id: LIVE2D_COMPANION_OUTFIT_ID,
    label: 'Live2D 模型',
    pathPrefix: '',
    type: 'live2d',
  },
];
const COMPANION_IMAGE_ALT = '原创 Q 版学习看板娘';
const COMPANION_EXPRESSION_PARAMETERS: Record<CompanionExpression, CompanionLive2DParameters> = {
  normal: { eyeOpen: 1, mouthForm: 0.5, mouthOpen: 0, headAngleX: 0, headAngleZ: 0, bodyAngleZ: 0, browForm: 0 },
  smile: { eyeOpen: 0.96, mouthForm: 0.68, mouthOpen: 3, headAngleX: 0, headAngleZ: -1, bodyAngleZ: 0, browForm: -4 },
  happy: { eyeOpen: 0.9, mouthForm: 0.82, mouthOpen: 7, headAngleX: 1, headAngleZ: -3, bodyAngleZ: 2, browForm: -8 },
  shy: { eyeOpen: 0.78, mouthForm: 0.64, mouthOpen: 2, headAngleX: -1, headAngleZ: 4, bodyAngleZ: -2, browForm: 5 },
  thinking: { eyeOpen: 0.86, mouthForm: 0.44, mouthOpen: 1, headAngleX: -3, headAngleZ: -5, bodyAngleZ: 1, browForm: 10 },
  wronged: { eyeOpen: 0.62, mouthForm: 0.32, mouthOpen: 1, headAngleX: 0, headAngleZ: 5, bodyAngleZ: -2, browForm: 14 },
  sleepy: { eyeOpen: 0.34, mouthForm: 0.46, mouthOpen: 1, headAngleX: 0, headAngleZ: 2, bodyAngleZ: 0, browForm: 4 },
  closed: { eyeOpen: 0.06, mouthForm: 0.48, mouthOpen: 0, headAngleX: 0, headAngleZ: 0, bodyAngleZ: 0, browForm: 0 },
};
const COMPANION_ACTION_EXPRESSION_MAP: Record<CompanionAction, CompanionExpression> = {
  naturalBlink: 'normal',
  breathing: 'smile',
  nod: 'smile',
  shakeHead: 'thinking',
  patShrink: 'shy',
  correctHappy: 'happy',
  wrongComfort: 'wronged',
  sleepClosed: 'closed',
};
const COMPANION_ACTION_PARAMETER_OVERRIDES: Partial<Record<CompanionAction, Partial<CompanionLive2DParameters>>> = {
  nod: { headAngleZ: -2, bodyAngleZ: 1 },
  shakeHead: { headAngleX: -3, headAngleZ: 4 },
  patShrink: { eyeOpen: 0.72, headAngleZ: 6, bodyAngleZ: -3 },
  correctHappy: { mouthOpen: 8, headAngleZ: -4, bodyAngleZ: 3 },
  wrongComfort: { eyeOpen: 0.68, headAngleX: -1, headAngleZ: 4 },
  sleepClosed: { eyeOpen: 0.04, mouthOpen: 0, bodyAngleZ: 0 },
};

export function Live2DStudyCompanion({
  enabled,
  isActive,
  answeredCount,
  correctStreak,
  lastFeedback,
}: Live2DStudyCompanionProps) {
  const [isVisible, setIsVisible] = useState(() => readBooleanStorage(COMPANION_VISIBLE_STORAGE_KEY, true));
  const [selectedOutfitId, setSelectedOutfitId] = useState(() => readOutfitStorage());
  const [isLive2DReady, setIsLive2DReady] = useState(false);
  const [imageFallbackKey, setImageFallbackKey] = useState(0);
  const selectedOutfit = useMemo<CompanionOutfit>(
    () => COMPANION_OUTFITS.find((outfit) => outfit.id === selectedOutfitId) ?? DEFAULT_COMPANION_OUTFIT,
    [selectedOutfitId],
  );
  const companionPose = resolveCompanionPose(isActive, lastFeedback, correctStreak);
  const companionImagePath = selectedOutfit.type === 'static'
    ? createCompanionImagePath(selectedOutfit.pathPrefix, companionPose)
    : createCompanionImagePath(STATIC_COMPANION_OUTFIT.pathPrefix, companionPose);
  const companionAction = resolveCompanionAction({
    answeredCount,
    correctStreak,
    isActive,
    lastFeedback,
  });
  const companionExpression = resolveCompanionExpression(companionAction);
  const companionParameters = createCompanionParameters(companionExpression, companionAction);
  const companionMessage = createCompanionMessage({
    answeredCount,
    correctStreak,
    isActive,
    lastFeedback,
  });
  const shouldLoadLive2D = enabled
    && isVisible
    && selectedOutfit.id === LIVE2D_COMPANION_OUTFIT_ID;

  useEffect(() => {
    writeBooleanStorage(COMPANION_VISIBLE_STORAGE_KEY, isVisible);
  }, [isVisible]);

  useEffect(() => {
    writeTextStorage(COMPANION_OUTFIT_STORAGE_KEY, selectedOutfit.id);
    writeTextStorage(COMPANION_OUTFIT_STORAGE_VERSION_KEY, COMPANION_OUTFIT_STORAGE_VERSION);
    setImageFallbackKey((currentKey) => currentKey + 1);
  }, [selectedOutfit.id, selectedOutfit.type]);

  useEffect(() => {
    if (!shouldLoadLive2D || typeof window === 'undefined') {
      setIsLive2DReady(false);
      return undefined;
    }

    let isDisposed = false;
    let widget: Widget | null = null;
    void (async () => {
      try {
        const { createWidget } = await import('l2d-widget');
        if (isDisposed) {
          return;
        }
        widget = createWidget({
          model: {
            path: LIVE2D_MODEL_PATH,
            scale: 0.72,
            volume: 0,
            logLevel: 'error',
            tips: {
              welcomeMessage: ['今天也一起稳稳推进。'],
              messages: ['你已经坐下开始了，这件事本身就很厉害。', '先做一题，状态会慢慢热起来。'],
              duration: 2600,
              interval: 7000,
            },
          },
          position: 'bottom-right',
          size: { width: 180, height: 240 },
          primaryColor: 'rgba(22, 115, 111, 0.92)',
          transitionDuration: 700,
          transitionType: 'fade',
          menus: { items: [] },
        });
        disableLive2DWidgetPointerEvents(widget);
        setIsLive2DReady(true);
      } catch {
        setIsLive2DReady(false);
      }
    })();

    return () => {
      isDisposed = true;
      setIsLive2DReady(false);
      if (widget) {
        void widget.destroy();
      }
    };
  }, [shouldLoadLive2D]);

  if (!enabled) {
    return null;
  }

  if (!isVisible) {
    return (
      <div className="live2dStudyCompanionHost collapsed">
        <AntdButton
          className="live2dStudyCompanionToggle"
          size="small"
          type="primary"
          icon={<SkinOutlined />}
          onClick={() => setIsVisible(true)}
        >
          看板娘
        </AntdButton>
      </div>
    );
  }

  return (
    <aside className="live2dStudyCompanionHost" aria-label="学习看板娘">
      <div className="live2dStudyCompanionTip">{companionMessage}</div>
      <div className="live2dStudyCompanionCanvas">
        {selectedOutfit.type === 'aiRig' ? (
          <AiRiggedStudyCompanion
            action={companionAction}
            expression={companionExpression}
            parameters={companionParameters}
            pose={companionPose}
          />
        ) : selectedOutfit.type === 'skeleton' ? (
          <SkeletalStudyCompanion
            action={companionAction}
            expression={companionExpression}
            parameters={companionParameters}
            pose={companionPose}
          />
        ) : selectedOutfit.type === 'layered' || (selectedOutfit.id === LIVE2D_COMPANION_OUTFIT_ID && !isLive2DReady) ? (
          <LayeredStudyCompanion
            action={companionAction}
            expression={companionExpression}
            parameters={companionParameters}
          />
        ) : selectedOutfit.type === 'static' ? (
          <img
            className={selectedOutfit.id === AI_STATIC_COMPANION_OUTFIT_ID ? 'aiBeauty' : undefined}
            key={`${selectedOutfit.id}-${companionPose}-${imageFallbackKey}`}
            src={companionImagePath}
            alt={COMPANION_IMAGE_ALT}
            onError={(event) => {
              const fallbackImagePath = createCompanionImagePath(STATIC_COMPANION_OUTFIT.pathPrefix, companionPose);
              if (event.currentTarget.src.endsWith(fallbackImagePath)) {
                return;
              }
              event.currentTarget.src = fallbackImagePath;
            }}
          />
        ) : (
          <div className="live2dStudyCompanionLiveStatus">Live2D</div>
        )}
      </div>
      <div className="live2dStudyCompanionControls">
        <Select
          aria-label="切换看板娘服装"
          size="small"
          value={selectedOutfit.id}
          options={COMPANION_OUTFITS.map((outfit) => ({ value: outfit.id, label: outfit.label }))}
          onChange={setSelectedOutfitId}
        />
        <AntdButton
          className="live2dStudyCompanionToggle"
          size="small"
          icon={<EyeInvisibleOutlined />}
          onClick={() => setIsVisible(false)}
        >
          隐藏
        </AntdButton>
      </div>
    </aside>
  );
}

function LayeredStudyCompanion({
  action,
  expression,
  parameters,
}: {
  action: CompanionAction;
  expression: CompanionExpression;
  parameters: CompanionLive2DParameters;
}) {
  return (
    <div
      className="live2dStudyCompanionLayeredRole"
      data-companion-action={action}
      data-companion-expression={expression}
      style={createCompanionParameterStyle(parameters)}
      aria-hidden="true"
    >
      <div className="live2dStudyCompanionBody">
        <span className="live2dStudyCompanionNeck" />
        <span className="live2dStudyCompanionUniform" />
        <span className="live2dStudyCompanionRibbon" />
        <span className="live2dStudyCompanionArm left" />
        <span className="live2dStudyCompanionArm right" />
      </div>
      <div className="live2dStudyCompanionHead">
        <span className="live2dStudyCompanionHairBack" />
        <span className="live2dStudyCompanionTwinTail left" />
        <span className="live2dStudyCompanionTwinTail right" />
        <div className="live2dStudyCompanionFace">
          <span className="live2dStudyCompanionBang left" />
          <span className="live2dStudyCompanionBang center" />
          <span className="live2dStudyCompanionBang right" />
          <span className="live2dStudyCompanionBrow left" />
          <span className="live2dStudyCompanionBrow right" />
          <span className="live2dStudyCompanionEye left">
            <span className="live2dStudyCompanionEyeHighlight" />
            <span className="live2dStudyCompanionEyelid" />
          </span>
          <span className="live2dStudyCompanionEye right">
            <span className="live2dStudyCompanionEyeHighlight" />
            <span className="live2dStudyCompanionEyelid" />
          </span>
          <span className="live2dStudyCompanionBlush left" />
          <span className="live2dStudyCompanionBlush right" />
          <span className="live2dStudyCompanionMouth" />
        </div>
      </div>
    </div>
  );
}

function createCompanionMessage({
  answeredCount,
  correctStreak,
  isActive,
  lastFeedback,
}: {
  answeredCount: number;
  correctStreak: number;
  isActive: boolean;
  lastFeedback: CompanionFeedback;
}): string {
  if (!isActive) {
    return '选一组题，我们轻轻开始。';
  }
  if (lastFeedback === 'correct' && correctStreak >= 3) {
    return `连续答对 ${correctStreak} 题，手感已经起来了。`;
  }
  if (lastFeedback === 'correct') {
    return '答对了，给自己一点正反馈。';
  }
  if (lastFeedback === 'wrong') {
    return '错题只是定位器，看完解析就赚到了。';
  }
  if (answeredCount > 0) {
    return `已经完成 ${answeredCount} 题，节奏不错。`;
  }
  return '先做一题就好，我在旁边陪你。';
}

function resolveCompanionAction({
  answeredCount,
  correctStreak,
  isActive,
  lastFeedback,
}: {
  answeredCount: number;
  correctStreak: number;
  isActive: boolean;
  lastFeedback: CompanionFeedback;
}): CompanionAction {
  if (!isActive) {
    return 'sleepClosed';
  }
  if (lastFeedback === 'correct' && correctStreak >= 3) {
    return 'correctHappy';
  }
  if (lastFeedback === 'correct') {
    return 'nod';
  }
  if (lastFeedback === 'wrong') {
    return 'wrongComfort';
  }
  if (correctStreak >= 2 || answeredCount > 0) {
    return 'breathing';
  }
  return 'naturalBlink';
}

function resolveCompanionExpression(action: CompanionAction): CompanionExpression {
  return COMPANION_ACTION_EXPRESSION_MAP[action];
}

function createCompanionParameters(
  expression: CompanionExpression,
  action: CompanionAction,
): CompanionLive2DParameters {
  return {
    ...COMPANION_EXPRESSION_PARAMETERS[expression],
    ...COMPANION_ACTION_PARAMETER_OVERRIDES[action],
  };
}

function resolveCompanionPose(isActive: boolean, lastFeedback: CompanionFeedback, correctStreak: number): CompanionPose {
  if (!isActive) {
    return 'idle';
  }
  if (lastFeedback === 'correct') {
    return 'correct';
  }
  if (lastFeedback === 'wrong') {
    return 'thinking';
  }
  if (correctStreak >= 2) {
    return 'cheer';
  }
  return 'idle';
}

function createCompanionImagePath(pathPrefix: string, pose: CompanionPose): string {
  const directoryPath = pathPrefix.includes('/')
    ? pathPrefix.slice(0, pathPrefix.lastIndexOf('/') + 1)
    : '';
  return `${directoryPath}${COMPANION_POSE_IMAGE_FILENAMES[pose]}`;
}

function createCompanionParameterStyle(parameters: CompanionLive2DParameters): CSSProperties {
  return Object.entries(COMPANION_PARAMETER_CSS_VARIABLES).reduce<CSSProperties>(
    (style, [parameterKey, cssVariableName]) => {
      const parameterValue = parameters[parameterKey as CompanionParameterKey];
      return {
        ...style,
        [cssVariableName]: formatCompanionParameterValue(parameterKey as CompanionParameterKey, parameterValue),
      };
    },
    {},
  );
}

function formatCompanionParameterValue(parameterKey: CompanionParameterKey, value: number): string {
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

function disableLive2DWidgetPointerEvents(widget: Widget): void {
  try {
    const live2DCanvas = (widget as Live2DWidgetWithCanvas).l2d.getCanvas?.();
    if (live2DCanvas) {
      live2DCanvas.style.pointerEvents = POINTER_EVENTS_NONE;
    }
  } catch {
    // The companion remains optional UI; unsafe widget internals should not block practice controls.
  }
}

function readBooleanStorage(key: string, fallbackValue: boolean): boolean {
  if (typeof window === 'undefined') {
    return fallbackValue;
  }
  try {
    const storedValue = window.localStorage.getItem(key);
    return storedValue === null ? fallbackValue : storedValue === 'true';
  } catch {
    return fallbackValue;
  }
}

function readOutfitStorage(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_COMPANION_OUTFIT_ID;
  }
  try {
    const storedValue = window.localStorage.getItem(COMPANION_OUTFIT_STORAGE_KEY);
    const storedVersion = window.localStorage.getItem(COMPANION_OUTFIT_STORAGE_VERSION_KEY);
    if (storedVersion !== COMPANION_OUTFIT_STORAGE_VERSION) {
      return DEFAULT_COMPANION_OUTFIT_ID;
    }
    return storedValue && COMPANION_OUTFITS.some((outfit) => outfit.id === storedValue)
      ? storedValue
      : DEFAULT_COMPANION_OUTFIT_ID;
  } catch {
    return DEFAULT_COMPANION_OUTFIT_ID;
  }
}

function writeBooleanStorage(key: string, value: boolean): void {
  writeTextStorage(key, String(value));
}

function writeTextStorage(key: string, value: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Browser privacy modes may reject writes; the companion should keep working without persistence.
  }
}
