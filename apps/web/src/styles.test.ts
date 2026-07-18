import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesPath = resolve(dirname(fileURLToPath(import.meta.url)), 'styles.css');
const bootLoadingStylesPath = resolve(dirname(fileURLToPath(import.meta.url)), 'styles/boot-loading.css');

type CssRule = {
  selectors: string[];
  declarationBlock: string;
};

const cssCommentPattern = /\/\*[\s\S]*?\*\//gu;
const cssRulePattern = /([^{}]+)\{([^{}]*)\}/gu;
const companionLayerDataSelectorPattern = /\[data-companion-layer-(?:item|option|part|slot)(?:[^\]]*)\]/u;
const companionLayerForbiddenProperties = new Set([
  '-webkit-mask',
  '-webkit-mask-composite',
  '-webkit-mask-image',
  '-webkit-mask-position',
  '-webkit-mask-repeat',
  '-webkit-mask-size',
  'background',
  'background-image',
  'clip',
  'z-index',
  'transform',
  'translate',
  'scale',
  'rotate',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'margin',
  'padding',
  'width',
  'height',
  'object-position',
  'filter',
  'opacity',
  'clip-path',
  'content',
  'mask',
  'mask-composite',
  'mask-image',
  'mask-mode',
  'mask-position',
  'mask-repeat',
  'mask-size',
]);

const splitCssSelectorList = (selectorList: string) => {
  const selectors: string[] = [];
  let currentSelector = '';
  let squareBracketDepth = 0;
  let parenthesisDepth = 0;

  for (const selectorCharacter of selectorList) {
    if (selectorCharacter === '[') {
      squareBracketDepth += 1;
    } else if (selectorCharacter === ']') {
      squareBracketDepth = Math.max(0, squareBracketDepth - 1);
    } else if (selectorCharacter === '(') {
      parenthesisDepth += 1;
    } else if (selectorCharacter === ')') {
      parenthesisDepth = Math.max(0, parenthesisDepth - 1);
    }

    if (selectorCharacter === ',' && squareBracketDepth === 0 && parenthesisDepth === 0) {
      selectors.push(currentSelector.trim());
      currentSelector = '';
      continue;
    }

    currentSelector += selectorCharacter;
  }

  if (currentSelector.trim()) {
    selectors.push(currentSelector.trim());
  }

  return selectors;
};

const extractCssRules = (styles: string): CssRule[] => {
  const stylesWithoutComments = styles.replace(cssCommentPattern, '');
  const cssRules: CssRule[] = [];

  for (const ruleMatch of stylesWithoutComments.matchAll(cssRulePattern)) {
    const rawSelectorList = ruleMatch[1]?.trim() ?? '';

    if (!rawSelectorList || rawSelectorList.startsWith('@')) {
      continue;
    }

    cssRules.push({
      selectors: splitCssSelectorList(rawSelectorList),
      declarationBlock: ruleMatch[2] ?? '',
    });
  }

  return cssRules;
};

const extractCssDeclarations = (declarationBlock: string) => {
  const declarations = new Map<string, string>();

  for (const rawDeclaration of declarationBlock.split(';')) {
    const propertyValueSeparatorIndex = rawDeclaration.indexOf(':');

    if (propertyValueSeparatorIndex < 0) {
      continue;
    }

    const property = rawDeclaration.slice(0, propertyValueSeparatorIndex).trim().toLowerCase();
    const value = rawDeclaration.slice(propertyValueSeparatorIndex + 1).trim().toLowerCase();

    if (property) {
      declarations.set(property, value);
    }
  }

  return declarations;
};

describe('global styles', () => {
  it('keeps stats focus primary button text white', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.statsFocusPanel \.ant-btn-primary:not\(:disabled\):not\(\.ant-btn-disabled\),\s*\.statsFocusPanel \.ant-btn-primary:not\(:disabled\):not\(\.ant-btn-disabled\) > span\s*\{\s*color:\s*#ffffff;\s*\}/u,
    );
  });

  it('uses dark scrollbars inside the desktop sider in dark mode', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.proAppShell\.dark :where\(\.ant-pro-sider, \.ant-pro-sider \*\)\s*\{\s*scrollbar-color:\s*#3a4d5f #0b1118;\s*\}/u,
    );
    expect(styles).toMatch(/\.proAppShell\.dark \.ant-pro-sider::-webkit-scrollbar-track/u);
    expect(styles).toMatch(/\.proAppShell\.dark \.ant-pro-sider::-webkit-scrollbar-thumb/u);
    expect(styles).toMatch(/\.proAppShell\.dark \.ant-pro-sider::-webkit-scrollbar-button/u);
  });

  it('uses dark boot loading colors when rendered inside a dark app shell', () => {
    const bootLoadingStyles = readFileSync(bootLoadingStylesPath, 'utf8');

    expect(bootLoadingStyles).toMatch(
      /:where\(\.proAppShell\.dark, \.mobileAppShell\.dark\) \.appBootLoading\s*\{\s*background:\s*#111820;\s*color:\s*#e6edf3;\s*\}/u,
    );
    expect(bootLoadingStyles).toMatch(
      /:where\(\.proAppShell\.dark, \.mobileAppShell\.dark\) \.appBootLoadingBar\s*\{\s*background:\s*#2d3b48;\s*\}/u,
    );
    expect(bootLoadingStyles).toMatch(
      /:where\(\.proAppShell\.dark, \.mobileAppShell\.dark\) \.appBootLoadingProgress,\s*:where\(\.proAppShell\.dark, \.mobileAppShell\.dark\) \.appBootLoadingAction\s*\{\s*color:\s*#9fb1c3;\s*\}/u,
    );
  });

  it('uses dark colors for global Ant Design feedback portals', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /body\[data-xqq-theme='dark'\] \.ant-notification-notice,\s*body\[data-xqq-theme='dark'\] \.ant-message-notice-content\s*\{/u,
    );
    expect(styles).toMatch(/background:\s*#17212b;/u);
    expect(styles).toMatch(/border:\s*1px solid #2d3b48;/u);
    expect(styles).toMatch(/body\[data-xqq-theme='dark'\] \.ant-notification-notice-message/u);
    expect(styles).toMatch(/body\[data-xqq-theme='dark'\] \.ant-notification-notice-description/u);
  });

  it('keeps collapsed desktop sider menus icon-only and centered', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.proAppShell\.collapsed \.ant-pro-sider \.ant-pro-base-menu-vertical-item-text\s*\{\s*display:\s*none;\s*\}/u,
    );
    expect(styles).toMatch(
      /\.proAppShell\.collapsed \.ant-pro-sider \.ant-menu-title-content,\s*\.proAppShell\.collapsed \.ant-pro-sider \.desktopSiderTooltipAnchor,\s*\.proAppShell\.collapsed \.ant-pro-sider \.proMenuItem,\s*\.proAppShell\.collapsed \.ant-pro-sider \.proSubMenuItem,\s*\.proAppShell\.collapsed \.ant-pro-sider \.ant-pro-base-menu-vertical-item-title\s*\{/u,
    );
    expect(styles).toMatch(
      /\.proAppShell\.collapsed \.ant-pro-sider \.ant-menu-root > \.ant-menu-item,\s*\.proAppShell\.collapsed \.ant-pro-sider \.ant-menu-root > \.ant-menu-submenu > \.ant-menu-submenu-title,\s*\.proAppShell\.collapsed \.ant-pro-sider \.ant-menu-sub \.ant-menu-item,\s*\.proAppShell\.collapsed \.ant-pro-sider \.ant-menu-item-group-list \.ant-menu-item\s*\{/u,
    );
    expect(styles).toMatch(
      /\.proAppShell\.collapsed \.ant-pro-sider \.desktopSiderTooltipAnchor::after\s*\{[\s\S]*content:\s*attr\(data-tooltip\);/u,
    );
    expect(styles).toMatch(
      /\.proAppShell\.collapsed \.ant-pro-sider \.desktopSiderTooltipAnchor:hover::after,\s*\.proAppShell\.collapsed \.ant-pro-sider \.desktopSiderTooltipAnchor:focus-within::after\s*\{/u,
    );
    expect(styles).toMatch(
      /\.desktopSiderUserText\s*\{\s*min-width:\s*0;\s*display:\s*grid;/u,
    );
    expect(styles).toMatch(
      /\.proAppShell\.collapsed \.desktopSiderUserText\s*\{\s*display:\s*none;\s*\}/u,
    );
    expect(styles).toMatch(/justify-content:\s*center;/u);
    expect(styles).toMatch(/width:\s*44px;/u);
  });

  it('reserves enough mobile space for fixed navigation and question actions', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.mobileAppContent\s*\{\s*min-width:\s*0;\s*padding:\s*10px 12px calc\(var\(--mobile-bottom-nav-height\) \+ 42px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    expect(styles).toMatch(/padding-bottom:\s*calc\(188px \+ env\(safe-area-inset-bottom\)\);/u);
  });

  it('keeps image-heavy questions readable and previewable', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.questionText img\s*\{[\s\S]*width:\s*min\(100%, 820px\);[\s\S]*cursor:\s*zoom-in;/u,
    );
    expect(styles).toMatch(/\.imageGalleryHint/u);
    expect(styles).toMatch(
      /\.questionImagePreview \.ant-image-preview-mask\s*\{\s*background:\s*rgba\(15, 23, 32, 0\.94\);/u,
    );
    expect(styles).toMatch(
      /\.questionImagePreviewWheelBoundary\s*\{[\s\S]*overscroll-behavior:\s*contain;/u,
    );
  });

  it('keeps structured explanation tags and lazy board visuals stable on narrow screens', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.structuredExplanationCard \.ant-tag\s*\{[\s\S]*max-width:\s*100%;[\s\S]*white-space:\s*normal;[\s\S]*overflow-wrap:\s*anywhere;/u,
    );
    expect(styles).toMatch(
      /\.structuredExplanationVisualCanvas\s*\{[\s\S]*--structured-board-aspect-ratio:\s*16 \/ 9;[\s\S]*aspect-ratio:\s*var\(--structured-board-aspect-ratio\);/u,
    );
    expect(styles).toMatch(/\.structuredExplanationVisualPlaceholder/u);
    expect(styles).toMatch(/\.structuredExplanationPreviewButton\.ant-btn:focus-visible/u);
  });

  it('preserves explicit line breaks in question stems', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.questionText > div\s*\{[\s\S]*white-space:\s*pre-wrap;/u,
    );
  });

  it('keeps exam presets and stats actions close to their explanations', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(/\.examStartPreset\s*\{[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\) auto auto;/u);
    expect(styles).toMatch(/\.statsFocusActions\s*\{[\s\S]*display:\s*flex;/u);
  });

  it('keeps the Live2D study companion visible without blocking practice controls', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.live2dStudyCompanionHost\s*\{[\s\S]*position:\s*fixed;[\s\S]*right:\s*18px;[\s\S]*bottom:\s*18px;[\s\S]*pointer-events:\s*none;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionCanvas\s*\{[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionCanvas\s*\{[\s\S]*border:\s*0;[\s\S]*background:\s*transparent;[\s\S]*white-space:\s*normal;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionCanvas\.ant-btn:hover,\s*\.live2dStudyCompanionCanvas\.ant-btn:focus-visible\s*\{[\s\S]*background:\s*transparent;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionTip\s*\{[\s\S]*max-width:\s*240px;[\s\S]*background:\s*rgba\(255, 255, 255, 0\.94\);/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionStage\s*\{[\s\S]*position:\s*relative;[\s\S]*display:\s*grid;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionHitZones\s*\{[\s\S]*position:\s*absolute;[\s\S]*pointer-events:\s*none;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionHitZone\s*\{[\s\S]*position:\s*absolute;[\s\S]*background:\s*transparent;[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionHitZone\.head\s*\{[\s\S]*left:\s*33%;[\s\S]*top:\s*8%;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionPanelDock\s*\{[\s\S]*display:\s*grid;[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionCharacterRow\s*\{[\s\S]*display:\s*flex;[\s\S]*align-items:\s*center;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionPanel\s*\{[\s\S]*width:\s*min\(248px, 100%\);[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).not.toContain('.live2dStudyCompanionActions');
    expect(styles).not.toContain('.live2dStudyCompanionConversation');
    expect(styles).not.toContain('.live2dStudyCompanionOutfitFitNote');
    expect(styles).not.toContain('.live2dStudyCompanionCubismPanel');
    expect(styles).not.toContain('.live2dStudyCompanionWardrobeFitNote');
    expect(styles).not.toContain('.live2dStudyCompanionWardrobeFitLabel');
    expect(styles).toMatch(
      /\.live2dStudyCompanionSettings\s*\{[\s\S]*display:\s*grid;[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionWardrobeControls\s*\{[\s\S]*display:\s*grid;[\s\S]*gap:\s*6px;/u,
    );
    expect(styles).toMatch(/\.live2dStudyCompanionSettingItem\s*\{[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\) auto;/u);
    expect(styles).not.toContain('live2dStudyCompanionPoseQueue');
    expect(styles).toMatch(
      /\.live2dStudyCompanionBondPanel\s*\{[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\) auto;/u,
    );
    expect(styles).toMatch(/\.live2dStudyCompanionBondTrack\s*\{[\s\S]*height:\s*6px;/u);
    expect(styles).toMatch(
      /\.live2dStudyCompanionBondTrack span\s*\{[\s\S]*width:\s*var\(--companion-bond-progress\);/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionBondRewardHint\s*\{[\s\S]*border-top:\s*1px solid rgba\(207, 230, 225, 0\.7\);[\s\S]*color:\s*#9a5a16;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionStudyRecap\s*\{[\s\S]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\);[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionStudyRecapHint\s*\{[\s\S]*grid-column:\s*1 \/ -1;[\s\S]*color:\s*#9a5a16;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionLayeredAvatar\s*\{[\s\S]*animation:\s*live2dCompanionBreath/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionLayeredBase,\s*\.live2dStudyCompanionWardrobeLayer\s*\{[\s\S]*object-fit:\s*contain;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionWardrobeLayer\s*\{[\s\S]*pointer-events:\s*none;/u,
    );
    expect(styles).not.toContain('live2dStudyCompanionLayeredSkeleton');
    expect(styles).not.toContain('live2dStudyCompanionLayerTop');
    expect(styles).not.toContain('live2dStudyCompanionLayerEye');
    expect(styles).not.toContain('--companion-wardrobe-top-color');
    expect(styles).not.toContain('--companion-wardrobe-bottom-color');
    expect(styles).not.toContain('--companion-wardrobe-legwear-color');
    expect(styles).not.toContain('--companion-wardrobe-shoes-color');
    expect(styles).not.toContain('--companion-wardrobe-accent-color');
    expect(styles).toMatch(/\.live2dStudyCompanionWardrobe\s*\{[\s\S]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/u);
    expect(styles).toMatch(/\.live2dStudyCompanionWardrobeColorGrid\s*\{[\s\S]*grid-column:\s*1 \/ -1;/u);
    expect(styles).toMatch(
      /\.live2dStudyCompanionWardrobePresets\s*\{[\s\S]*grid-column:\s*1 \/ -1;[\s\S]*flex-wrap:\s*wrap;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionWardrobeUnlockBadge\s*\{[\s\S]*border-radius:\s*999px;[\s\S]*font-size:\s*10px;/u,
    );
    expect(styles).toMatch(/\.live2dStudyCompanionWardrobePresets \.ant-btn\[disabled\]/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-motion='celebrate'\] \.live2dStudyCompanionLayeredAvatar/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-motion='comfort'\] \.live2dStudyCompanionLayeredAvatar/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='feed'\] \.live2dStudyCompanionLayeredAvatar/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='pet'\] \.live2dStudyCompanionLayeredAvatar/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='sleep'\] \.live2dStudyCompanionLayeredAvatar/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-motion-enabled='false'\] \.live2dStudyCompanionLayeredAvatar/u);
    expect(styles).toMatch(/@keyframes live2dCompanionOffer/u);
    expect(styles).toMatch(/@keyframes live2dCompanionNod/u);
    expect(styles).toMatch(/@keyframes live2dCompanionTinyBounce/u);
    expect(styles).toMatch(/@keyframes live2dCompanionCelebrate/u);
    expect(styles).toMatch(/@keyframes live2dCompanionComfort/u);
    expect(styles).toMatch(/@keyframes live2dCompanionWave/u);
    expect(styles).toMatch(
      /\.live2dStudyCompanionCanvas\[data-companion-action='sleep'\] \.live2dStudyCompanionStaticImage\s*\{[\s\S]*opacity:\s*0\.86;/u,
    );
    expect(styles).toMatch(
      /\.live2dStudyCompanionActionBadge\s*\{[\s\S]*position:\s*absolute;[\s\S]*animation:\s*live2dCompanionActionBadge/u,
    );
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='feed'\] \.live2dStudyCompanionActionBadge/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='pet'\] \.live2dStudyCompanionActionBadge/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='sleep'\] \.live2dStudyCompanionActionBadge/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='coax'\] \.live2dStudyCompanionActionBadge/u);
    expect(styles).toMatch(/\.live2dStudyCompanionCanvas\[data-companion-action='encourage'\] \.live2dStudyCompanionActionBadge/u);
    expect(styles).toMatch(/@keyframes live2dCompanionActionBadge/u);
    expect(styles).toMatch(
      /\.live2dStudyCompanionToggle\s*\{[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /@media \(max-width:\s*768px\)\s*\{[\s\S]*\.live2dStudyCompanionHost\s*\{[\s\S]*bottom:\s*calc\(168px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    expect(styles).toMatch(
      /\.positivePracticeProgress\s*\{[\s\S]*background:\s*#ecfdf3;/u,
    );
    expect(styles).toMatch(
      /\.practiceCelebrationLayer\s*\{[\s\S]*position:\s*fixed;[\s\S]*pointer-events:\s*none;/u,
    );
    expect(styles).toMatch(
      /\.practiceCelebrationPiece\s*\{[\s\S]*animation:\s*practiceCelebrationPop/u,
    );
    expect(styles).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.practiceCelebrationPiece\s*\{[\s\S]*animation:\s*none;/u,
    );
    expect(styles).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.live2dStudyCompanionCanvas\.ant-btn:hover \.live2dStudyCompanionStaticImage,[\s\S]*\.live2dStudyCompanionCanvas\.ant-btn:focus-visible \.live2dStudyCompanionStaticImage,[\s\S]*\.live2dStudyCompanionCanvas\[data-companion-action\] \.live2dStudyCompanionStaticImage,[\s\S]*\.live2dStudyCompanionCanvas\[data-companion-action\] \.live2dStudyCompanionLayeredAvatar\s*\{[\s\S]*transform:\s*none;/u,
    );
    expect(styles).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.live2dStudyCompanionCanvas\[data-companion-action\] \.live2dStudyCompanionLayeredAvatar\s*\{[\s\S]*transform:\s*none;/u,
    );
    expect(styles).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.live2dStudyCompanionCanvas\[data-companion-motion\] \.live2dStudyCompanionLayeredAvatar\s*\{[\s\S]*transform:\s*none;/u,
    );
    expect(styles).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.live2dStudyCompanionActionBadge\s*\{[\s\S]*animation:\s*none;/u,
    );
  });

  it('keeps wardrobe layers generically positioned and canvas-fitted', () => {
    const styles = readFileSync(stylesPath, 'utf8');
    const wardrobeLayerRules = extractCssRules(styles).filter(({ selectors }) =>
      selectors.includes('.live2dStudyCompanionWardrobeLayer'),
    );

    const hasGenericWardrobeLayerRule = wardrobeLayerRules.some(({ declarationBlock }) => {
      const declarations = extractCssDeclarations(declarationBlock);

      return (
        declarations.get('position') === 'absolute' &&
        declarations.get('inset') === '0' &&
        declarations.get('object-fit') === 'contain'
      );
    });

    expect(hasGenericWardrobeLayerRule).toBe(true);
  });

  it('keeps companion canvas styles from targeting every descendant image', () => {
    const styles = readFileSync(stylesPath, 'utf8');
    const broadCanvasImageSelectors = extractCssRules(styles).flatMap(({ selectors }) =>
      selectors.filter(
        (selector) => /\.live2dStudyCompanionCanvas\b/u.test(selector) && /\bimg\b/u.test(selector),
      ),
    );

    expect(broadCanvasImageSelectors, broadCanvasImageSelectors.join('\n')).toEqual([]);
  });

  it('rejects item option part and slot companion layer CSS fixes', () => {
    const styles = readFileSync(stylesPath, 'utf8');
    const forbiddenLayerFixDeclarations = extractCssRules(styles).flatMap(
      ({ selectors, declarationBlock }) => {
        const forbiddenProperties = Array.from(extractCssDeclarations(declarationBlock).keys()).filter(
          (property) => companionLayerForbiddenProperties.has(property),
        );

        if (forbiddenProperties.length === 0) {
          return [];
        }

        return selectors
          .filter((selector) => companionLayerDataSelectorPattern.test(selector))
          .flatMap((selector) =>
            forbiddenProperties.map((property) => ({
              selector,
              property,
            })),
          );
      },
    );

    expect(
      forbiddenLayerFixDeclarations,
      forbiddenLayerFixDeclarations
        .map(({ selector, property }) => `${selector} uses forbidden property ${property}`)
        .join('\n'),
    ).toEqual([]);
  });

  it('keeps practice question type colors as subtle corner badges', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.questionNumberButton::before\s*\{[\s\S]*top:\s*0;[\s\S]*right:\s*0;[\s\S]*border-width:\s*0 9px 9px 0;[\s\S]*opacity:\s*0\.48;/u,
    );
    expect(styles).not.toMatch(/\.questionNumberButton::before\s*\{[\s\S]*inset:\s*0 auto 0 0;[\s\S]*width:\s*4px;/u);
    expect(styles).toMatch(
      /\.questionNumberButton\.answered:not\(\.current\)\s*\{[\s\S]*background:\s*#e4f7ea;[\s\S]*border-color:\s*#86d39a;/u,
    );
    expect(styles).toMatch(
      /\.questionNumberButton\.wrong:not\(\.current\)\s*\{[\s\S]*background:\s*#fff0e8;[\s\S]*border-color:\s*#f09a69;/u,
    );
  });

  it('keeps transient practice feedback fixed outside the question layout', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).toMatch(
      /\.practiceFloatingFeedbackLayer\s*\{[\s\S]*position:\s*fixed;[\s\S]*z-index:\s*1210;[\s\S]*display:\s*grid;[\s\S]*pointer-events:\s*none;/u,
    );
    expect(styles).toMatch(
      /\.autoAdvanceReviewToast,\s*\.practiceAnswerFeedbackToast\s*\{[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).not.toContain('.autoAdvanceReviewNotice {');
  });

  it('keeps filtered practice navigation free of redundant jump controls', () => {
    const styles = readFileSync(stylesPath, 'utf8');

    expect(styles).not.toContain('practiceJumpGrid');
    expect(styles).not.toContain('practiceJumpControl');
    expect(styles).not.toContain('practiceJumpLabel');
    expect(styles).not.toContain('practiceJumpHint');
  });
});
