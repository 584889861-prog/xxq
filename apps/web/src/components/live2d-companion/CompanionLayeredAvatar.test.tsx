import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WardrobeRenderPlan } from './wardrobe/renderPlan';

const companionLayeredAvatarPath = resolve(dirname(fileURLToPath(import.meta.url)), 'CompanionLayeredAvatar.tsx');

const testRenderPlan: WardrobeRenderPlan = {
  layers: [
    {
      key: 'base:cheer',
      itemId: 'base',
      partId: 'base',
      slot: 'base',
      role: 'base',
      drawOrder: 0,
      imagePath: '/live2d/study-companion/base/q-companion-base-cheer.png',
    },
    {
      key: 'shoes-a:main:cheer',
      itemId: 'shoes-a',
      partId: 'main',
      slot: 'shoes',
      role: 'shoes',
      drawOrder: 320,
      imagePath: '/live2d/study-companion/layers-production/shoes/shoes-a/main/q-companion-cheer.png',
    },
    {
      key: 'top-a:front:cheer',
      itemId: 'top-a',
      partId: 'front',
      slot: 'top',
      role: 'topFront',
      drawOrder: 640,
      imagePath: '/live2d/study-companion/layers-production/top/top-a/front/q-companion-cheer.png',
    },
  ],
};

afterEach(() => {
  vi.doUnmock('react');
  vi.resetModules();
});

describe('CompanionLayeredAvatar', () => {
  it('renders images in renderPlan layer order with companion data attributes', async () => {
    const { CompanionLayeredAvatar } = await import('./CompanionLayeredAvatar');
    const html = renderToStaticMarkup(
      <CompanionLayeredAvatar renderPlan={testRenderPlan} className="testAvatarShell" />,
    );

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('class="live2dStudyCompanionLayeredAvatar testAvatarShell"');
    expect(html).toContain('data-companion-pose="cheer"');
    expect(html).toContain('data-base-image-path="/live2d/study-companion/base/q-companion-base-cheer.png"');
    expect(html).toContain('class="live2dStudyCompanionLayeredBase"');
    expect(html).toContain('class="live2dStudyCompanionWardrobeLayer"');
    expect(html).toContain('data-companion-layer-key="top-a:front:cheer"');
    expect(html).toContain('data-companion-layer-part="front"');
    expect(html).toContain('alt=""');
    expect(html.indexOf('q-companion-base-cheer.png')).toBeLessThan(html.indexOf('shoes-a/main/q-companion-cheer.png'));
    expect(html.indexOf('shoes-a/main/q-companion-cheer.png')).toBeLessThan(
      html.indexOf('top-a/front/q-companion-cheer.png'),
    );
  });

  it('hides only the failed layer after img onError and keeps other layers visible', async () => {
    let failedLayerKeys = new Set<string>();
    vi.doMock('react', async () => {
      const actualReact = await vi.importActual<typeof import('react')>('react');
      return {
        ...actualReact,
        useState: () => [
          failedLayerKeys,
          (nextFailedLayerKeys: Set<string> | ((currentFailedLayerKeys: Set<string>) => Set<string>)) => {
            failedLayerKeys = typeof nextFailedLayerKeys === 'function'
              ? nextFailedLayerKeys(failedLayerKeys)
              : nextFailedLayerKeys;
          },
        ],
      };
    });

    const { CompanionLayeredAvatar } = await import('./CompanionLayeredAvatar');
    const firstRender = CompanionLayeredAvatar({ renderPlan: testRenderPlan }) as {
      props: { children: Array<{ props: Record<string, unknown> }> };
    };
    const failedLayerImage = firstRender.props.children[1];

    expect(failedLayerImage?.props['data-companion-layer-error']).toBeUndefined();
    expect(failedLayerImage?.props.hidden).toBe(false);

    const imageElement = { onerror: () => undefined };
    const onError = failedLayerImage?.props.onError as (event: { currentTarget: typeof imageElement }) => void;
    expect(onError).toBeTypeOf('function');
    expect(() => onError({ currentTarget: imageElement })).not.toThrow();

    const secondRender = CompanionLayeredAvatar({ renderPlan: testRenderPlan }) as {
      props: { children: Array<{ props: Record<string, unknown> }> };
    };
    const baseLayerImage = secondRender.props.children[0];
    const hiddenFailedLayerImage = secondRender.props.children[1];
    const nextLayerImage = secondRender.props.children[2];

    expect(hiddenFailedLayerImage?.props['data-companion-layer-error']).toBe('true');
    expect(hiddenFailedLayerImage?.props.hidden).toBe(true);
    expect(hiddenFailedLayerImage?.props.style).toEqual({ display: 'none' });
    expect(baseLayerImage?.props['data-companion-layer-error']).toBeUndefined();
    expect(baseLayerImage?.props.hidden).toBe(false);
    expect(nextLayerImage?.props['data-companion-layer-error']).toBeUndefined();
    expect(nextLayerImage?.props.hidden).toBe(false);
  });

  it('keeps onError and data-companion-layer-error available in source for regression checks', () => {
    const source = readFileSync(companionLayeredAvatarPath, 'utf8');

    expect(source).toContain('onError=');
    expect(source).toContain('data-companion-layer-error');
    expect(source).toContain('handleLayerImageError(layer.key)');
  });
});
