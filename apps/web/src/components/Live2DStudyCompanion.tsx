import { useEffect, useMemo, useRef, useState } from 'react';
import { EyeInvisibleOutlined, SkinOutlined } from '@ant-design/icons';
import { Button as AntdButton, Select } from 'antd';
import type { Widget } from 'l2d-widget';
import {
  COMPANION_ACTIONS,
  COMPANION_RANDOM_MESSAGE_INTERVAL_MS,
  COMPANION_TRANSIENT_MESSAGE_DURATION_MS,
  createInitialCompanionActionState,
  createCompanionMessage,
  formatCompanionActionCooldownMessage,
  selectCompanionDialogLine,
  triggerCompanionAction,
  type CompanionActionId,
  type CompanionDialogContext,
  type CompanionDialogSource,
  type CompanionFeedback,
} from './live2dStudyCompanionDialog';

type CompanionPose = 'idle' | 'cheer' | 'correct' | 'thinking';
type CompanionOutfit = {
  id: string;
  label: string;
  legwearLabel: string;
  pathPrefix: string;
  singleImagePath?: string;
  type: 'static' | 'live2d';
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
const LIVE2D_COMPANION_OUTFIT_ID = 'live2d-shizuku';
const DEFAULT_COMPANION_OUTFIT_ID = 'school-q';
const COMPANION_POSE_IMAGE_FILENAMES: Record<CompanionPose, string> = {
  idle: 'q-companion-idle.png',
  cheer: 'q-companion-cheer.png',
  correct: 'q-companion-correct.png',
  thinking: 'q-companion-thinking.png',
};
const DEFAULT_COMPANION_OUTFIT: CompanionOutfit = {
  id: DEFAULT_COMPANION_OUTFIT_ID,
  label: '校园 Q 版',
  legwearLabel: '黑丝叠白袜',
  pathPrefix: '/live2d/study-companion/q-companion',
  type: 'static',
};
const COMPANION_OUTFITS: CompanionOutfit[] = [
  DEFAULT_COMPANION_OUTFIT,
  {
    id: 'spring',
    label: '春季常服',
    legwearLabel: '浅色短袜',
    pathPrefix: '/live2d/study-companion/outfits/spring/q-companion',
    type: 'static',
  },
  {
    id: 'summer',
    label: '夏季常服',
    legwearLabel: '轻便短袜',
    pathPrefix: '/live2d/study-companion/outfits/summer/q-companion',
    type: 'static',
  },
  {
    id: 'autumn',
    label: '秋季常服',
    legwearLabel: '深色裤袜',
    pathPrefix: '/live2d/study-companion/outfits/autumn/q-companion',
    type: 'static',
  },
  {
    id: 'winter',
    label: '冬季常服',
    legwearLabel: '厚袜长靴',
    pathPrefix: '/live2d/study-companion/outfits/winter/q-companion',
    type: 'static',
  },
  {
    id: 'casual',
    label: '日常服',
    legwearLabel: '休闲短袜',
    pathPrefix: '/live2d/study-companion/outfits/casual/q-companion',
    type: 'static',
  },
  {
    id: 'pajamas',
    label: '睡衣',
    legwearLabel: '居家光腿',
    pathPrefix: '/live2d/study-companion/outfits/pajamas/q-companion',
    type: 'static',
  },
  {
    id: 'street-sailor-pink',
    label: '粉白水手',
    legwearLabel: '白色堆堆袜',
    pathPrefix: '/live2d/study-companion/outfits/street-sailor-pink/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/street-sailor-pink/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'yellow-vest-uniform',
    label: '黄背心制服',
    legwearLabel: '黑色及膝袜',
    pathPrefix: '/live2d/study-companion/outfits/yellow-vest-uniform/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/yellow-vest-uniform/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'plaid-jacket-uniform',
    label: '格纹制服',
    legwearLabel: '黑色长袜',
    pathPrefix: '/live2d/study-companion/outfits/plaid-jacket-uniform/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/plaid-jacket-uniform/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'retro-garden-dress',
    label: '复古游园',
    legwearLabel: '白色短袜',
    pathPrefix: '/live2d/study-companion/outfits/retro-garden-dress/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/retro-garden-dress/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'rabbit-sleepwear',
    label: '兔耳睡衣',
    legwearLabel: '粉白拖鞋',
    pathPrefix: '/live2d/study-companion/outfits/rabbit-sleepwear/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/rabbit-sleepwear/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'retro-gym-sport',
    label: '复古运动',
    legwearLabel: '白色运动长袜',
    pathPrefix: '/live2d/study-companion/outfits/retro-gym-sport/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/retro-gym-sport/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'cat-chef',
    label: '猫厨甜点',
    legwearLabel: '黄白不对称长袜',
    pathPrefix: '/live2d/study-companion/outfits/cat-chef/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/cat-chef/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'summer-swim',
    label: '夏日泳池',
    legwearLabel: '泳池光腿',
    pathPrefix: '/live2d/study-companion/outfits/summer-swim/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/summer-swim/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'hoodie-backpack',
    label: '连帽外出',
    legwearLabel: '红袜短靴',
    pathPrefix: '/live2d/study-companion/outfits/hoodie-backpack/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/hoodie-backpack/q-companion-idle.png',
    type: 'static',
  },
  {
    id: 'white-lolita',
    label: '白色洛丽塔',
    legwearLabel: '白色连裤袜',
    pathPrefix: '/live2d/study-companion/outfits/white-lolita/q-companion',
    singleImagePath: '/live2d/study-companion/outfits/white-lolita/q-companion-idle.png',
    type: 'static',
  },
  {
    id: LIVE2D_COMPANION_OUTFIT_ID,
    label: 'Live2D 模型',
    legwearLabel: '模型原生',
    pathPrefix: '',
    type: 'live2d',
  },
];
const COMPANION_IMAGE_ALT = '原创 Q 版学习看板娘';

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
  const [transientDialog, setTransientDialog] = useState<{ id: number; text: string } | null>(null);
  const [companionActionState, setCompanionActionState] = useState(() => createInitialCompanionActionState());
  const dialogSeedRef = useRef(0);
  const dialogContextRef = useRef<CompanionDialogContext>({
    answeredCount,
    correctStreak,
    isActive,
    lastFeedback,
  });
  const selectedOutfit = useMemo<CompanionOutfit>(
    () => COMPANION_OUTFITS.find((outfit) => outfit.id === selectedOutfitId) ?? DEFAULT_COMPANION_OUTFIT,
    [selectedOutfitId],
  );
  const dialogContext = useMemo<CompanionDialogContext>(() => ({
    answeredCount,
    correctStreak,
    isActive,
    lastFeedback,
    lastActionId: companionActionState.activeActionId ?? undefined,
  }), [answeredCount, companionActionState.activeActionId, correctStreak, isActive, lastFeedback]);
  const companionPose = resolveCompanionPose(isActive, lastFeedback, correctStreak);
  const companionImagePath = selectedOutfit.type === 'static'
    ? createCompanionImagePath(selectedOutfit, companionPose)
    : createCompanionImagePath(DEFAULT_COMPANION_OUTFIT, companionPose);
  const companionMessage = transientDialog?.text ?? createCompanionMessage(dialogContext);
  const shouldLoadLive2D = enabled
    && isVisible
    && selectedOutfit.id === LIVE2D_COMPANION_OUTFIT_ID;

  useEffect(() => {
    dialogContextRef.current = dialogContext;
  }, [dialogContext]);

  useEffect(() => {
    writeBooleanStorage(COMPANION_VISIBLE_STORAGE_KEY, isVisible);
  }, [isVisible]);

  useEffect(() => {
    writeTextStorage(COMPANION_OUTFIT_STORAGE_KEY, selectedOutfit.id);
    setImageFallbackKey((currentKey) => currentKey + 1);
  }, [selectedOutfit.id]);

  useEffect(() => {
    if (lastFeedback !== 'idle') {
      setTransientDialog(null);
    }
  }, [correctStreak, lastFeedback]);

  useEffect(() => {
    if (!transientDialog || typeof window === 'undefined') {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setTransientDialog((currentDialog) => (
        currentDialog?.id === transientDialog.id ? null : currentDialog
      ));
    }, COMPANION_TRANSIENT_MESSAGE_DURATION_MS);

    return () => window.clearTimeout(timeoutId);
  }, [transientDialog]);

  useEffect(() => {
    if (!enabled || !isVisible || !isActive || typeof window === 'undefined') {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      showCompanionDialog('studyPrompt');
    }, COMPANION_RANDOM_MESSAGE_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [enabled, isActive, isVisible]);

  useEffect(() => {
    if (!companionActionState.activeActionId || typeof window === 'undefined') {
      return undefined;
    }

    const remainingActiveMs = companionActionState.activeUntil - Date.now();
    if (remainingActiveMs <= 0) {
      setCompanionActionState((currentState) => ({
        ...currentState,
        activeActionId: null,
        activeUntil: 0,
      }));
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setCompanionActionState((currentState) => (
        currentState.activeUntil === companionActionState.activeUntil
          ? { ...currentState, activeActionId: null, activeUntil: 0 }
          : currentState
      ));
    }, remainingActiveMs);

    return () => window.clearTimeout(timeoutId);
  }, [companionActionState.activeActionId, companionActionState.activeUntil]);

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

  function showCompanionDialog(source: CompanionDialogSource): void {
    dialogSeedRef.current += 1;
    setTransientDialog({
      id: dialogSeedRef.current,
      text: selectCompanionDialogLine(source, dialogContextRef.current, Date.now() + dialogSeedRef.current),
    });
  }

  function showCompanionDialogText(text: string): void {
    dialogSeedRef.current += 1;
    setTransientDialog({
      id: dialogSeedRef.current,
      text,
    });
  }

  function handleCompanionAction(actionId: CompanionActionId): void {
    const actionResult = triggerCompanionAction(companionActionState, actionId, Date.now());
    setCompanionActionState(actionResult.state);
    if (!actionResult.accepted) {
      showCompanionDialogText(formatCompanionActionCooldownMessage(actionResult.cooldownRemainingMs));
      return;
    }
    showCompanionDialog(actionResult.definition?.dialogSource ?? 'encourage');
  }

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
      <AntdButton
        className="live2dStudyCompanionCanvas"
        type="text"
        aria-label="和看板娘说话"
        data-companion-action={companionActionState.activeActionId ?? 'idle'}
        onClick={() => showCompanionDialog('tap')}
      >
        {selectedOutfit.id !== LIVE2D_COMPANION_OUTFIT_ID || !isLive2DReady ? (
          <img
            key={`${selectedOutfit.id}-${companionPose}-${imageFallbackKey}`}
            src={companionImagePath}
            alt={COMPANION_IMAGE_ALT}
            onError={(event) => {
              const fallbackImagePath = createCompanionImagePath(DEFAULT_COMPANION_OUTFIT, companionPose);
              if (event.currentTarget.src.endsWith(fallbackImagePath)) {
                return;
              }
              event.currentTarget.src = fallbackImagePath;
            }}
          />
        ) : (
          <div className="live2dStudyCompanionLiveStatus">Live2D</div>
        )}
      </AntdButton>
      <div className="live2dStudyCompanionActions" aria-label="看板娘互动">
        {COMPANION_ACTIONS.map((action) => (
          <AntdButton
            key={action.id}
            size="small"
            type={companionActionState.activeActionId === action.id ? 'primary' : 'default'}
            autoInsertSpace={false}
            aria-label={`看板娘${action.label}`}
            onClick={() => handleCompanionAction(action.id)}
          >
            {action.label}
          </AntdButton>
        ))}
      </div>
      <div className="live2dStudyCompanionControls">
        <Select
          aria-label="切换看板娘服装"
          size="small"
          value={selectedOutfit.id}
          options={COMPANION_OUTFITS.map(createCompanionOutfitOption)}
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

function createCompanionImagePath(outfit: CompanionOutfit, pose: CompanionPose): string {
  if (outfit.singleImagePath) {
    return outfit.singleImagePath;
  }

  const directoryPath = outfit.pathPrefix.includes('/')
    ? outfit.pathPrefix.slice(0, outfit.pathPrefix.lastIndexOf('/') + 1)
    : '';
  return `${directoryPath}${COMPANION_POSE_IMAGE_FILENAMES[pose]}`;
}

function createCompanionOutfitOption(outfit: CompanionOutfit): { value: string; label: string; title: string } {
  return {
    value: outfit.id,
    label: outfit.label,
    title: `${outfit.label}：${outfit.legwearLabel}`,
  };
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
