import { describe, expect, it } from 'vitest';

import {
  filterApprovedWardrobeItems,
  normalizeWardrobeManifest,
  normalizeWardrobeManifestDocument,
  resolveWardrobeImagePath,
} from '../manifest';

const VALID_WARDROBE_MANIFEST_FIXTURE = {
  schemaVersion: 2,
  templateId: 'study-companion-v2',
  canvas: { width: 1024, height: 1024 },
  poses: ['idle', 'correct', 'cheer', 'thinking'],
  slots: [{ id: 'top', label: '上衣', userFacingGroup: '上衣', drawOrderBand: [500, 599] }],
  drawOrderBands: { top: [500, 599] },
  anchorSets: {},
  masks: [],
  seams: [],
  items: [
    {
      id: 'draft-top',
      slot: 'top',
      label: '草稿上衣',
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
      parts: [],
    },
    {
      id: 'reviewing-production-top',
      slot: 'top',
      label: '待审正式上衣',
      sourceMode: 'production-png',
      approvalStatus: 'reviewing',
      approvedForMixAndMatch: true,
      parts: [],
    },
    {
      id: 'approved-draft-top',
      slot: 'top',
      label: '已审草稿上衣',
      sourceMode: 'draft',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [],
    },
    {
      id: 'approved-production-preview-top',
      slot: 'top',
      label: '仅预览正式上衣',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
      parts: [],
    },
    {
      id: 'blocked-production-top',
      slot: 'top',
      label: '缺素材正式上衣',
      sourceMode: 'production-png',
      approvalStatus: 'blocked',
      approvedForMixAndMatch: false,
      blockedReason: 'missing-production-png',
      parts: [],
    },
    {
      id: 'golden-top',
      slot: 'top',
      label: '正式上衣',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
      parts: [],
    },
  ],
  presets: [],
  compatibilityRules: [],
  unlockRules: [],
  cubismMappings: [],
};

describe('wardrobe manifest parser', () => {
  it('rejects remote and traversal image paths', () => {
    expect(() => resolveWardrobeImagePath('http://example.com/a.png', 'idle')).toThrow(
      /^invalid wardrobe asset path$/u,
    );
    expect(() => resolveWardrobeImagePath('//example.com/a.png', 'idle')).toThrow(/^invalid wardrobe asset path$/u);
    expect(() => resolveWardrobeImagePath('/live2d/study-companion/../secret.png', 'idle')).toThrow(
      /^invalid wardrobe asset path$/u,
    );
    expect(() =>
      resolveWardrobeImagePath('/live2d/study-companion/layers-production\\top\\idle.png', 'idle'),
    ).toThrow(/^invalid wardrobe asset path$/u);
    expect(() => resolveWardrobeImagePath('/live2d/study-companion/bad%ZZ.png', 'idle')).toThrow(
      /^invalid wardrobe asset path$/u,
    );
    expect(() => resolveWardrobeImagePath('/live2d/study-companion/top.png?token=secret', 'idle')).toThrow(
      /^invalid wardrobe asset path$/u,
    );
  });

  it('replaces pose tokens in approved local image paths', () => {
    expect(resolveWardrobeImagePath('/live2d/study-companion/layers-production/top/{pose}.png', 'cheer')).toBe(
      '/live2d/study-companion/layers-production/top/cheer.png',
    );
  });

  it('accepts schema version 2 manifests on the 1024 canvas with all required poses', () => {
    const manifest = normalizeWardrobeManifest(VALID_WARDROBE_MANIFEST_FIXTURE);

    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.canvas).toEqual({ width: 1024, height: 1024 });
    expect(manifest.poses).toEqual(['idle', 'correct', 'cheer', 'thinking']);
    expect(manifest.items.find((item) => item.id === 'blocked-production-top')?.approvalStatus).toBe('blocked');
  });

  it('accepts imagegen draft sources and locked outfit approval metadata in schema version 2', () => {
    const manifest = normalizeWardrobeManifest({
      ...VALID_WARDROBE_MANIFEST_FIXTURE,
      items: [
        {
          id: 'imagegen-draft-top',
          slot: 'top',
          label: '生图草稿上衣',
          sourceMode: 'imagegen-layer',
          approvalStatus: 'draft',
          approvedForMixAndMatch: false,
          parts: [],
        },
        {
          id: 'locked-top',
          slot: 'top',
          label: '套装限定上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: false,
          approvedForLockedOutfit: true,
          sourceMatchedSetId: 'cat-chef-v011-fullsplit',
          baseImagePattern: '/live2d/study-companion/base-visible/cat-chef/q-companion-base-visible-{pose}.png',
          parts: [],
        },
      ],
    });

    expect(manifest.items.map((item) => item.id)).toEqual(['imagegen-draft-top', 'locked-top']);
    expect(manifest.items[1]?.approvedForLockedOutfit).toBe(true);
  });

  it('converts legacy schema version 1 manifests into draft-only runtime manifests', () => {
    const legacyManifestDocument = {
      schemaVersion: 1,
      canvas: { width: 1024, height: 1024 },
      poses: ['idle', 'correct', 'cheer', 'thinking'],
      masks: [{ id: 'body-front' }],
      items: [
        {
          id: 'legacy-imagegen-top',
          slot: 'top',
          label: '旧版草稿上衣',
          sourceMode: 'imagegen-layer',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'top',
              drawOrder: 500,
              anchorSetId: 'top-template',
              maskId: 'body-front',
              imagePattern: '/live2d/study-companion/layers-imagegen/top/legacy/q-companion-{pose}.png',
            },
          ],
        },
        {
          id: 'legacy-blocked-top',
          slot: 'top',
          label: '缺素材上衣',
          sourceMode: 'production-png',
          approvalStatus: 'blocked',
          approvedForMixAndMatch: false,
          blockedReason: 'missing-production-png',
          parts: [
            {
              id: 'top',
              drawOrder: 500,
              maskId: 'body-front',
              imagePattern: '/live2d/study-companion/layers-production/top/golden/top/q-companion-{pose}.png',
            },
          ],
        },
      ],
    };

    expect(() => normalizeWardrobeManifest(legacyManifestDocument)).toThrow(/schemaVersion must be 2/u);

    const manifest = normalizeWardrobeManifestDocument(legacyManifestDocument);

    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.templateId).toBe('study-companion-legacy-v1');
    expect(manifest.slots.map((slot) => slot.id)).toEqual(['top']);
    const legacyDraftItem = manifest.items[0];
    expect(legacyDraftItem).toMatchObject({
      id: 'legacy-imagegen-top',
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
    });
    expect(legacyDraftItem?.parts[0]).toMatchObject({
      role: 'top',
      fitMaskId: 'body-front',
    });
    expect(manifest.items[1]).toMatchObject({
      id: 'legacy-blocked-top',
      sourceMode: 'production-png',
      approvalStatus: 'blocked',
      approvedForMixAndMatch: false,
      blockedReason: 'missing-production-png',
    });
    expect(manifest.items[1]?.approvalStatus).not.toBe('approved');
    expect(filterApprovedWardrobeItems(manifest)).toEqual([]);
  });

  it('preserves legacy schema version 1 approved production PNG items for runtime mix-and-match', () => {
    const legacyManifestDocument = {
      schemaVersion: 1,
      canvas: { width: 1024, height: 1024 },
      poses: ['idle', 'correct', 'cheer', 'thinking'],
      masks: [{ id: 'body-front' }],
      items: [
        {
          id: 'legacy-approved-production-top',
          slot: 'top',
          label: '旧版正式上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'top',
              drawOrder: 500,
              maskId: 'body-front',
              imagePattern: '/live2d/study-companion/layers-production/top/legacy-approved/q-companion-{pose}.png',
            },
          ],
        },
        {
          id: 'legacy-imagegen-top',
          slot: 'top',
          label: '旧版草稿上衣',
          sourceMode: 'imagegen-layer',
          approvedForMixAndMatch: true,
          parts: [
            {
              id: 'top',
              drawOrder: 500,
              maskId: 'body-front',
              imagePattern: '/live2d/study-companion/layers-imagegen/top/legacy/q-companion-{pose}.png',
            },
          ],
        },
      ],
    };

    const manifest = normalizeWardrobeManifestDocument(legacyManifestDocument);

    expect(manifest.items[0]).toMatchObject({
      id: 'legacy-approved-production-top',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
    });
    expect(manifest.items[1]).toMatchObject({
      id: 'legacy-imagegen-top',
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
    });
    expect(filterApprovedWardrobeItems(manifest).map((item) => item.id)).toEqual([
      'legacy-approved-production-top',
    ]);
  });

  it('preserves legacy schema version 1 approved production PNG items for locked outfit rendering', () => {
    const manifest = normalizeWardrobeManifestDocument({
      schemaVersion: 1,
      canvas: { width: 1024, height: 1024 },
      poses: ['idle', 'correct', 'cheer', 'thinking'],
      masks: [{ id: 'body-front' }],
      items: [
        {
          id: 'legacy-locked-top',
          slot: 'top',
          label: '旧版套装限定上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: false,
          approvedForLockedOutfit: true,
          sourceMatchedSetId: 'cat-chef-v011-fullsplit',
          baseImagePattern: '/live2d/study-companion/base-visible/cat-chef/q-companion-base-visible-{pose}.png',
          requires: ['legacy-locked-bottom'],
          parts: [
            {
              id: 'top',
              drawOrder: 500,
              maskId: 'body-front',
              imagePattern: '/live2d/study-companion/layers-production/top/legacy-locked/q-companion-{pose}.png',
            },
          ],
        },
      ],
    });

    expect(manifest.items[0]).toMatchObject({
      id: 'legacy-locked-top',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: false,
      approvedForLockedOutfit: true,
      sourceMatchedSetId: 'cat-chef-v011-fullsplit',
      baseImagePattern: '/live2d/study-companion/base-visible/cat-chef/q-companion-base-visible-{pose}.png',
      requires: ['legacy-locked-bottom'],
    });
    expect(filterApprovedWardrobeItems(manifest)).toEqual([]);
  });

  it('downgrades malformed legacy production PNG items instead of approving empty runtime layers', () => {
    const manifest = normalizeWardrobeManifestDocument({
      schemaVersion: 1,
      canvas: { width: 1024, height: 1024 },
      poses: ['idle', 'correct', 'cheer', 'thinking'],
      masks: [{ id: 'body-front' }],
      items: [
        {
          id: 'legacy-malformed-production-top',
          slot: 'top',
          label: '旧版坏正式上衣',
          sourceMode: 'production-png',
          approvalStatus: 'approved',
          approvedForMixAndMatch: true,
          parts: ['not-a-part'],
        },
      ],
    });

    expect(manifest.items[0]).toMatchObject({
      id: 'legacy-malformed-production-top',
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
    });
    expect(filterApprovedWardrobeItems(manifest)).toEqual([]);
  });

  it('rejects manifests with unsupported schema version, canvas size, or poses', () => {
    expect(() =>
      normalizeWardrobeManifest({ ...VALID_WARDROBE_MANIFEST_FIXTURE, schemaVersion: 1 }),
    ).toThrow(/schemaVersion must be 2/u);
    expect(() =>
      normalizeWardrobeManifest({ ...VALID_WARDROBE_MANIFEST_FIXTURE, canvas: { width: 512, height: 1024 } }),
    ).toThrow(/canvas must be 1024x1024/u);
    expect(() =>
      normalizeWardrobeManifest({ ...VALID_WARDROBE_MANIFEST_FIXTURE, poses: ['idle', 'correct', 'cheer'] }),
    ).toThrow(/missing pose: thinking/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        poses: ['idle', 'correct', 'cheer', 'thinking', 'sleep'],
      }),
    ).toThrow(/poses must include exactly four required poses/u);
    expect(() =>
      normalizeWardrobeManifest({ ...VALID_WARDROBE_MANIFEST_FIXTURE, items: { id: 'not-an-array' } }),
    ).toThrow(/items must be an array/u);
  });

  it('rejects manifests with missing root structures or malformed item parts', () => {
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        slots: { top: true },
      }),
    ).toThrow(/slots must be an array/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        drawOrderBands: [],
      }),
    ).toThrow(/drawOrderBands must be an object/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        drawOrderBands: { top: ['bad'] },
      }),
    ).toThrow(/drawOrderBands\.top must be a number tuple/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        slots: [{ id: 'top', label: '上衣', userFacingGroup: '上衣', drawOrderBand: [500] }],
      }),
    ).toThrow(/drawOrderBand must be a number tuple/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        items: [
          {
            id: 'broken',
            slot: 'top',
            label: '坏项',
            sourceMode: 'draft',
            approvalStatus: 'draft',
            approvedForMixAndMatch: false,
          },
        ],
      }),
    ).toThrow(/parts must be an array/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        items: [
          {
            id: 'broken',
            slot: 'top',
            label: '坏项',
            sourceMode: 'production-png',
            approvalStatus: 'approved',
            approvedForMixAndMatch: true,
            parts: [{ id: 'front', role: 'topFront', drawOrder: Number.NaN }],
          },
        ],
      }),
    ).toThrow(/drawOrder must be a number/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        items: [
          {
            id: 'broken-blocked',
            slot: 'top',
            label: '坏占位',
            sourceMode: 'production-png',
            approvalStatus: 'blocked',
            approvedForMixAndMatch: false,
            blockedReason: '',
            parts: [],
          },
        ],
      }),
    ).toThrow(/blockedReason must be a string/u);
    expect(() =>
      normalizeWardrobeManifest({
        ...VALID_WARDROBE_MANIFEST_FIXTURE,
        items: [
          {
            id: 'broken-locked',
            slot: 'top',
            label: '坏套装项',
            sourceMode: 'production-png',
            approvalStatus: 'approved',
            approvedForMixAndMatch: false,
            approvedForLockedOutfit: 'yes',
            parts: [],
          },
        ],
      }),
    ).toThrow(/approvedForLockedOutfit must be a boolean/u);
  });

  it('keeps invalid asset path errors free of sensitive input details', () => {
    const secretPath = '/live2d/study-companion/layers-production/top/q.png?token=secret-value';

    expect(() => resolveWardrobeImagePath(secretPath, 'idle')).toThrow(/^invalid wardrobe asset path$/u);
    try {
      resolveWardrobeImagePath(secretPath, 'idle');
    } catch (error) {
      expect(error).toMatchObject({
        message: expect.not.stringMatching(/secret-value|token|layers-production/u),
      });
    }
  });

  it('keeps only approved production items in selectable options', () => {
    const manifest = normalizeWardrobeManifest(VALID_WARDROBE_MANIFEST_FIXTURE);

    expect(filterApprovedWardrobeItems(manifest).map((item) => item.id)).toEqual(['golden-top']);
  });
});
