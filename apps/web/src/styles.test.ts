import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const stylesPath = resolve(dirname(fileURLToPath(import.meta.url)), 'styles.css');
const bootLoadingStylesPath = resolve(dirname(fileURLToPath(import.meta.url)), 'styles/boot-loading.css');

function readCssRule(styles: string, selector: string): string {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const ruleMatch = styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`, 'u'));
  return ruleMatch?.[1] ?? '';
}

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
    const hostRule = readCssRule(styles, '.live2dStudyCompanionHost');
    const tipRule = readCssRule(styles, '.live2dStudyCompanionTip');
    const canvasRule = readCssRule(styles, '.live2dStudyCompanionCanvas');
    const canvasImageRule = readCssRule(styles, '.live2dStudyCompanionCanvas img');
    const aiBeautyImageRule = readCssRule(styles, '.live2dStudyCompanionCanvas img.aiBeauty');
    const aiRigRoleRule = readCssRule(styles, '.live2dStudyCompanionAiRigRole');
    const aiRigBoneRule = readCssRule(styles, '.live2dStudyCompanionAiRigBone');
    const layeredRoleRule = readCssRule(styles, '.live2dStudyCompanionLayeredRole');
    const skeletonRoleRule = readCssRule(styles, '.live2dStudyCompanionSkeletonRole');
    const skeletonSlotRule = readCssRule(styles, '.live2dStudyCompanionSkeletonSlot');
    const skeletonHeadRule = readCssRule(styles, '.live2dStudyCompanionSkeletonBone.head');

    expect(hostRule).toContain('position: fixed;');
    expect(hostRule).toContain('right: 18px;');
    expect(hostRule).toContain('bottom: 18px;');
    expect(hostRule).toContain('pointer-events: none;');
    expect(tipRule).toContain('max-width: 240px;');
    expect(tipRule).toContain('background: rgba(255, 255, 255, 0.94);');
    expect(tipRule).toContain('pointer-events: none;');
    expect(canvasRule).toContain('pointer-events: none;');
    expect(canvasImageRule).toContain('pointer-events: none;');
    expect(aiBeautyImageRule).toContain('height: min(300px, 46vh);');
    expect(aiBeautyImageRule).toContain('animation: live2dStudyCompanionBreath');
    expect(aiRigRoleRule).toContain('perspective: 620px;');
    expect(aiRigRoleRule).toContain('transform-style: preserve-3d;');
    expect(aiRigRoleRule).toContain('animation: live2dStudyCompanionAiRigBreath');
    expect(aiRigBoneRule).toContain('transform-style: preserve-3d;');
    expect(styles).toContain('--ai-rig-asset-head: url("/live2d/study-companion/ai-beauty-rig/head.png");');
    expect(styles).toContain('--ai-rig-asset-torso: url("/live2d/study-companion/ai-beauty-rig/torso.png");');
    expect(styles).toContain('@keyframes live2dStudyCompanionAiRigBreath');
    expect(layeredRoleRule).toContain('animation: live2dStudyCompanionBreath');
    expect(skeletonRoleRule).toContain('pointer-events: none;');
    expect(skeletonRoleRule).toContain('width: min(184px, 42vw);');
    expect(skeletonSlotRule).toContain('pointer-events: none;');
    expect(skeletonHeadRule).toContain('background-image: var(--skeleton-asset-head);');
    expect(styles).toContain('--skeleton-asset-headwear: url("/live2d/skeletal-companion/headwear-yellow-helmet.png");');
    expect(styles).toContain('--skeleton-asset-clothes: url("/live2d/skeletal-companion/clothes-sailor-uniform.png");');
    expect(styles).toContain('.live2dStudyCompanionEyelid');
    expect(styles).toContain('@keyframes live2dStudyCompanionBlink');
    expect(styles).toContain('@keyframes live2dStudyCompanionBreath');
    expect(styles).toContain('@keyframes live2dStudyCompanionNod');
    expect(styles).toContain('@keyframes live2dStudyCompanionShakeHead');
    expect(styles).toContain('@keyframes live2dStudyCompanionPatShrink');
    expect(styles).toMatch(
      /\.live2dStudyCompanionToggle\s*\{[\s\S]*pointer-events:\s*auto;/u,
    );
    expect(styles).toMatch(
      /@media \(max-width:\s*768px\)\s*\{[\s\S]*\.live2dStudyCompanionHost\s*\{[\s\S]*bottom:\s*calc\(92px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    expect(styles).toMatch(
      /@media \(max-width:\s*768px\)\s*\{[\s\S]*\.live2dStudyCompanionControls \.ant-select\s*\{[\s\S]*display:\s*none;/u,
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
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*:where\(\.live2dStudyCompanionLayeredRole,[\s\S]*\.live2dStudyCompanionBrow\)\s*\{[\s\S]*animation:\s*none;[\s\S]*transition:\s*none;[\s\S]*transform:\s*none;/u,
    );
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
});
