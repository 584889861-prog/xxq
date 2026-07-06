import { useState, type CSSProperties, type SyntheticEvent } from 'react';
import type { WardrobeRenderLayer, WardrobeRenderPlan } from './wardrobe/renderPlan';

export type CompanionLayeredAvatarProps = {
  renderPlan: WardrobeRenderPlan;
  className?: string;
  onCriticalLayerError?: (layer: WardrobeRenderLayer) => void;
};

const BASE_LAYER_KEY_PREFIX = 'base:';
const BASE_LAYER_ID = 'base';
const CRITICAL_COMPANION_LAYER_SLOTS = new Set(['base', 'top', 'bottom', 'legwear', 'shoes']);
const COMPANION_LAYERED_AVATAR_CLASS_NAME = 'live2dStudyCompanionLayeredAvatar';
const COMPANION_BASE_LAYER_CLASS_NAME = 'live2dStudyCompanionLayeredBase';
const COMPANION_WARDROBE_LAYER_CLASS_NAME = 'live2dStudyCompanionWardrobeLayer';
const COMPANION_LAYER_ERROR_ATTRIBUTE_VALUE = 'true';
const HIDDEN_LAYER_STYLE: CSSProperties = { display: 'none' };

export function CompanionLayeredAvatar({
  renderPlan,
  className,
  onCriticalLayerError,
}: CompanionLayeredAvatarProps) {
  const [failedLayerKeys, setFailedLayerKeys] = useState<ReadonlySet<string>>(() => new Set());
  const baseLayer = renderPlan.layers.find(isBaseLayer);

  function handleLayerImageError(layer: WardrobeRenderLayer): void {
    setFailedLayerKeys((currentFailedLayerKeys) => {
      if (currentFailedLayerKeys.has(layer.key)) {
        return currentFailedLayerKeys;
      }
      return new Set([...currentFailedLayerKeys, layer.key]);
    });

    if (isCriticalLayer(layer)) {
      onCriticalLayerError?.(layer);
    }
  }

  return (
    <div
      aria-hidden="true"
      className={createAvatarClassName(className)}
      data-companion-pose={baseLayer ? resolvePoseFromBaseLayer(baseLayer) : undefined}
      data-base-image-path={baseLayer?.imagePath}
    >
      {renderPlan.layers.map((layer) => {
        const hasLayerError = failedLayerKeys.has(layer.key);
        return (
          <img
            key={layer.key}
            className={isBaseLayer(layer) ? COMPANION_BASE_LAYER_CLASS_NAME : COMPANION_WARDROBE_LAYER_CLASS_NAME}
            data-companion-layer-key={layer.key}
            data-companion-layer-item={layer.itemId}
            data-companion-layer-part={layer.partId}
            data-companion-layer-slot={layer.slot}
            data-companion-layer-role={layer.role}
            data-companion-layer-error={hasLayerError ? COMPANION_LAYER_ERROR_ATTRIBUTE_VALUE : undefined}
            hidden={hasLayerError}
            style={hasLayerError ? HIDDEN_LAYER_STYLE : undefined}
            src={layer.imagePath}
            alt=""
            onError={(event: SyntheticEvent<HTMLImageElement>) => {
              event.currentTarget.onerror = null;
              handleLayerImageError(layer);
            }}
          />
        );
      })}
    </div>
  );
}

function isBaseLayer(layer: WardrobeRenderLayer): boolean {
  return layer.key.startsWith(BASE_LAYER_KEY_PREFIX)
    || layer.itemId === BASE_LAYER_ID
    || layer.partId === BASE_LAYER_ID
    || layer.slot === BASE_LAYER_ID
    || layer.role === BASE_LAYER_ID;
}

function isCriticalLayer(layer: WardrobeRenderLayer): boolean {
  return isBaseLayer(layer) || CRITICAL_COMPANION_LAYER_SLOTS.has(layer.slot);
}

function createAvatarClassName(className: string | undefined): string {
  return className
    ? `${COMPANION_LAYERED_AVATAR_CLASS_NAME} ${className}`
    : COMPANION_LAYERED_AVATAR_CLASS_NAME;
}

function resolvePoseFromBaseLayer(baseLayer: WardrobeRenderLayer): string {
  if (!baseLayer.key.startsWith(BASE_LAYER_KEY_PREFIX)) {
    return '';
  }
  return baseLayer.key.slice(BASE_LAYER_KEY_PREFIX.length);
}
