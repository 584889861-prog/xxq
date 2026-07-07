import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  CompanionWardrobePanel,
  type CompanionWardrobePanelProps,
  type CompanionWardrobePanelSlot,
} from './CompanionWardrobePanel';

const APPROVED_STATUS = 'approved';
const BLOCKED_STATUS = 'blocked';
const DRAFT_STATUS = 'draft';

type TestElementProps = {
  children?: ReactNode;
  'aria-label'?: string;
  options?: Array<{ value: string; label: ReactNode; disabled: boolean }>;
  onChange?: (value: string) => void;
  onClick?: () => void;
};
type TestReactElement = ReactElement<TestElementProps>;

const testSlots: CompanionWardrobePanelSlot[] = [
  {
    id: 'top',
    label: '上衣',
    options: [
      {
        id: 'pink-sailor',
        label: '粉白水手',
        slot: 'top',
        approvalStatus: APPROVED_STATUS,
        approvedForMixAndMatch: true,
      },
      {
        id: 'blocked-top',
        label: '拦截上衣',
        slot: 'top',
        approvalStatus: BLOCKED_STATUS,
        approvedForMixAndMatch: false,
        blockedReason: 'asset-missing',
      },
      {
        id: 'review-only-top',
        label: '仅审核上衣',
        slot: 'top',
        approvalStatus: APPROVED_STATUS,
        approvedForMixAndMatch: false,
        disabledReason: 'not-mix-ready',
      },
      {
        id: 'draft-top',
        label: '草稿上衣',
        slot: 'top',
        approvalStatus: DRAFT_STATUS,
        approvedForMixAndMatch: false,
      },
    ],
  },
];

function createPanelProps(overrides: Partial<CompanionWardrobePanelProps> = {}): CompanionWardrobePanelProps {
  return {
    presets: [
      {
        id: 'school',
        label: '校园',
        description: '校园套装',
        status: APPROVED_STATUS,
      },
    ],
    slots: testSlots,
    selection: {
      top: 'pink-sailor',
    },
    conflicts: [
      {
        code: 'conflicting-item-selected',
        itemId: 'pink-sailor',
        relatedItemId: 'blocked-top',
      },
    ],
    selectedPresetId: 'school',
    onPresetChange: vi.fn(),
    onSlotChange: vi.fn(),
    onSave: vi.fn(),
    ...overrides,
  };
}

describe('CompanionWardrobePanel', () => {
  it('renders testable wardrobe aria regions', () => {
    const panel = renderPanelElement(createPanelProps());

    expect(hasElementByAriaLabel(panel, '看板娘衣柜预览')).toBe(true);
    expect(hasElementByAriaLabel(panel, '看板娘套装卡片')).toBe(true);
    expect(hasElementByAriaLabel(panel, '看板娘单品分组')).toBe(true);
    expect(hasElementByAriaLabel(panel, '看板娘搭配冲突提示')).toBe(true);
  });

  it('calls selection callbacks only for approved wardrobe choices', () => {
    const onPresetChange = vi.fn();
    const onSlotChange = vi.fn();
    const panel = renderPanelElement(createPanelProps({ onPresetChange, onSlotChange }));

    const presetButton = findElementByAriaLabel(panel, '看板娘套装卡片');
    expect(presetButton.props.onClick).toBeTypeOf('function');
    presetButton.props.onClick?.();
    expect(onPresetChange).toHaveBeenCalledWith('school', expect.objectContaining({ id: 'school' }));

    const topSelect = findElementByAriaLabel(panel, '切换看板娘上衣');
    expect(topSelect.props.onChange).toBeTypeOf('function');
    topSelect.props.onChange?.('pink-sailor');
    expect(onSlotChange).toHaveBeenCalledWith('top', 'pink-sailor', expect.objectContaining({ id: 'pink-sailor' }));
  });

  it('does not call slot change for blocked or draft options', () => {
    const onSlotChange = vi.fn();
    const panel = renderPanelElement(createPanelProps({ onSlotChange }));
    const topSelect = findElementByAriaLabel(panel, '切换看板娘上衣');

    expect(topSelect.props.onChange).toBeTypeOf('function');
    topSelect.props.onChange?.('blocked-top');
    topSelect.props.onChange?.('draft-top');

    expect(onSlotChange).not.toHaveBeenCalled();
  });

  it('labels approved but not mix-ready options with their disabled reason', () => {
    const panel = renderPanelElement(createPanelProps());
    const topSelect = findElementByAriaLabel(panel, '切换看板娘上衣');
    const reviewOnlyOption = topSelect.props.options?.find((option) => option.value === 'review-only-top');

    expect(reviewOnlyOption?.disabled).toBe(true);
    expect(hasText(reviewOnlyOption?.label, '未验收')).toBe(true);
  });

  it('does not render conflict alert when conflicts are empty', () => {
    const panel = renderPanelElement(createPanelProps({ conflicts: [] }));

    expect(hasElementByAriaLabel(panel, '看板娘搭配冲突提示')).toBe(false);
  });
});

function renderPanelElement(props: CompanionWardrobePanelProps): TestReactElement {
  return CompanionWardrobePanel(props);
}

function findElementByAriaLabel(element: ReactNode, ariaLabel: string): TestReactElement {
  const matchedElement = findElement(element, (candidateElement) => candidateElement.props['aria-label'] === ariaLabel);

  expect(matchedElement, ariaLabel).toBeTruthy();
  return matchedElement as TestReactElement;
}

function hasElementByAriaLabel(element: ReactNode, ariaLabel: string): boolean {
  return findElement(element, (candidateElement) => candidateElement.props['aria-label'] === ariaLabel) !== null;
}

function hasText(element: ReactNode, text: string): boolean {
  if (typeof element === 'string') {
    return element.includes(text);
  }

  if (Array.isArray(element)) {
    return element.some((child) => hasText(child, text));
  }

  if (!isReactElementLike(element)) {
    return false;
  }

  return hasText(element.props.children, text);
}

function findElement(element: ReactNode, predicate: (candidateElement: TestReactElement) => boolean): TestReactElement | null {
  if (Array.isArray(element)) {
    for (const child of element) {
      const matchedChild = findElement(child, predicate);
      if (matchedChild) {
        return matchedChild;
      }
    }
    return null;
  }

  if (!isReactElementLike(element)) {
    return null;
  }

  if (predicate(element)) {
    return element;
  }

  const children = element.props.children;
  if (Array.isArray(children)) {
    for (const child of children) {
      const matchedChild = findElement(child, predicate);
      if (matchedChild) {
        return matchedChild;
      }
    }
    return null;
  }

  return findElement(children, predicate);
}

function isReactElementLike(element: ReactNode): element is TestReactElement {
  return Boolean(element && typeof element === 'object' && 'props' in element);
}
