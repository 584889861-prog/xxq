import type { ReactNode } from 'react';
import { Alert, Button as AntdButton, Select, Space, Tag } from 'antd';
import type { WardrobeApprovalStatus, WardrobeItemDefinition } from './wardrobe/types';
import type { WardrobeSelectionCompatibilityConflict } from './wardrobe/compatibility';

export type CompanionWardrobePanelStatus = WardrobeApprovalStatus | (string & {});

export type CompanionWardrobePanelPreset = {
  id: string;
  label: string;
  description?: string;
  status?: CompanionWardrobePanelStatus;
  selection?: Readonly<Record<string, string>>;
};

export type CompanionWardrobePanelOption = Pick<
  WardrobeItemDefinition,
  'id' | 'slot' | 'label' | 'approvedForMixAndMatch' | 'blockedReason'
> & {
  approvalStatus?: CompanionWardrobePanelStatus;
  status?: CompanionWardrobePanelStatus;
  disabledReason?: string;
};

export type CompanionWardrobePanelSlot = {
  id: string;
  label: string;
  options: readonly CompanionWardrobePanelOption[];
};

export type CompanionWardrobePanelProps = {
  presets: readonly CompanionWardrobePanelPreset[];
  slots: readonly CompanionWardrobePanelSlot[];
  selection: Readonly<Record<string, string>>;
  conflicts: readonly WardrobeSelectionCompatibilityConflict[];
  selectedPresetId?: string;
  preview?: ReactNode;
  onPresetChange: (presetId: string, preset: CompanionWardrobePanelPreset) => void;
  onSlotChange: (slotId: string, optionId: string, option: CompanionWardrobePanelOption) => void;
  onSave?: () => void;
};

const APPROVED_WARDROBE_STATUS = 'approved';
const UNAVAILABLE_STATUS_LABELS: Readonly<Record<string, string>> = {
  blocked: '不可用',
  draft: '草稿',
  'draft-source': '草稿',
  'locked-outfit-only': '套装限定',
  'not-mix-ready': '未验收',
  'not-production-png': '非正式',
  reviewing: '审核中',
  'reviewing-source': '审核中',
  rejected: '不可用',
  'rejected-source': '不可用',
  'blocked-source': '不可用',
};
const EMPTY_CONFLICTS: readonly WardrobeSelectionCompatibilityConflict[] = [];

export function CompanionWardrobePanel({
  presets,
  slots,
  selection,
  conflicts = EMPTY_CONFLICTS,
  selectedPresetId,
  preview,
  onPresetChange,
  onSlotChange,
  onSave,
}: CompanionWardrobePanelProps) {
  function handlePresetClick(preset: CompanionWardrobePanelPreset): void {
    if (!isWardrobePresetSelectable(preset)) {
      return;
    }
    onPresetChange(preset.id, preset);
  }

  function handleSlotChange(slot: CompanionWardrobePanelSlot, optionId: string): void {
    const selectedOption = slot.options.find((option) => option.id === optionId);
    if (!selectedOption || !isWardrobeOptionSelectable(selectedOption)) {
      return;
    }
    onSlotChange(slot.id, selectedOption.id, selectedOption);
  }

  return (
    <div className="live2dStudyCompanionPanel live2dStudyCompanionWardrobePanel">
      <div className="live2dStudyCompanionWardrobeControls">
        <div className="live2dStudyCompanionWardrobeField" aria-label="看板娘衣柜预览">
          {preview ?? <span>当前搭配预览</span>}
        </div>
        {onSave && (
          <AntdButton size="small" type="primary" onClick={onSave}>
            保存搭配
          </AntdButton>
        )}
      </div>

      <div className="live2dStudyCompanionWardrobe" aria-label="分层换装">
        <div className="live2dStudyCompanionWardrobePresets" aria-label="一键套装">
          {presets.map((preset) => {
            const presetStatus = resolveWardrobePresetStatus(preset);
            const isSelectable = isWardrobePresetSelectable(preset);
            return (
              <AntdButton
                key={preset.id}
                aria-label="看板娘套装卡片"
                data-wardrobe-preset-id={preset.id}
                disabled={!isSelectable}
                size="small"
                title={preset.description}
                type={selectedPresetId === preset.id ? 'primary' : 'default'}
                onClick={() => handlePresetClick(preset)}
              >
                <Space size={4}>
                  <span>{preset.label}</span>
                  {!isSelectable && <Tag>{createUnavailableStatusLabel(presetStatus)}</Tag>}
                </Space>
              </AntdButton>
            );
          })}
        </div>

        {slots.map((slot) => (
          <label className="live2dStudyCompanionWardrobeField" key={slot.id} aria-label="看板娘单品分组">
            <span>{slot.label}</span>
            <Select
              aria-label={`切换看板娘${slot.label}`}
              size="small"
              value={selection[slot.id]}
              options={slot.options.map(createWardrobeSelectOption)}
              onChange={(optionId) => handleSlotChange(slot, optionId)}
            />
          </label>
        ))}
      </div>

      {conflicts.length > 0 && (
        <Alert
          aria-label="看板娘搭配冲突提示"
          showIcon
          type="warning"
          message="搭配冲突"
          description={conflicts.map(createConflictDisplayText).join('；')}
        />
      )}
    </div>
  );
}

function createWardrobeSelectOption(option: CompanionWardrobePanelOption): {
  value: string;
  label: ReactNode;
  disabled: boolean;
} {
  const optionStatus = resolveWardrobeOptionStatus(option);
  const isSelectable = isWardrobeOptionSelectable(option);

  return {
    value: option.id,
    disabled: !isSelectable,
    label: (
      <Space size={4}>
        <span>{option.label}</span>
        {!isSelectable && <Tag>{createUnavailableStatusLabel(optionStatus)}</Tag>}
      </Space>
    ),
  };
}

function createConflictDisplayText(conflict: WardrobeSelectionCompatibilityConflict): string {
  return `${conflict.code}: ${conflict.itemId} / ${conflict.relatedItemId}`;
}

function isWardrobePresetSelectable(preset: CompanionWardrobePanelPreset): boolean {
  return resolveWardrobePresetStatus(preset) === APPROVED_WARDROBE_STATUS;
}

function isWardrobeOptionSelectable(option: CompanionWardrobePanelOption): boolean {
  return option.approvedForMixAndMatch === true && resolveWardrobeOptionStatus(option) === APPROVED_WARDROBE_STATUS;
}

function resolveWardrobePresetStatus(preset: CompanionWardrobePanelPreset): CompanionWardrobePanelStatus {
  return preset.status ?? APPROVED_WARDROBE_STATUS;
}

function resolveWardrobeOptionStatus(option: CompanionWardrobePanelOption): CompanionWardrobePanelStatus {
  return option.disabledReason ?? option.approvalStatus ?? option.status ?? APPROVED_WARDROBE_STATUS;
}

function createUnavailableStatusLabel(status: CompanionWardrobePanelStatus): string {
  return UNAVAILABLE_STATUS_LABELS[status] ?? status;
}
