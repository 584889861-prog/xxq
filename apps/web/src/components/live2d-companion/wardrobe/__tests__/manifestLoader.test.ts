import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearWardrobeManifestCache,
  loadWardrobeManifest,
  type WardrobeManifestFetch,
} from '../manifestLoader';

const WARDROBE_MANIFEST_URL = '/live2d/study-companion/wardrobe-manifest.json';

function createValidWardrobeManifestFixture() {
  return {
    schemaVersion: 2,
    templateId: 'study-companion-v2',
    canvas: { width: 1024, height: 1024 },
    poses: ['idle', 'correct', 'cheer', 'thinking'],
    slots: [],
    drawOrderBands: {},
    anchorSets: {},
    masks: [],
    seams: [],
    items: [],
    presets: [],
    compatibilityRules: [],
    unlockRules: [],
    cubismMappings: [],
  };
}

function createLegacyWardrobeManifestFixture() {
  return {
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
            anchorSetId: 'top-template',
            maskId: 'body-front',
            imagePattern: '/live2d/study-companion/layers-production/top/legacy-approved/q-companion-{pose}.png',
          },
        ],
      },
    ],
  };
}

function createWardrobeManifestFetch(jsonValue: unknown): WardrobeManifestFetch {
  return vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => jsonValue,
  }));
}

function createDeferredValue<T>() {
  let resolveDeferredValue: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveDeferredValue = resolve;
  });

  return {
    promise,
    resolve: resolveDeferredValue,
  };
}

describe('loadWardrobeManifest', () => {
  beforeEach(() => {
    clearWardrobeManifestCache();
  });

  it('loads and normalizes the same manifestUrl once for sequential and concurrent calls', async () => {
    const manifestJson = createValidWardrobeManifestFixture();
    const pendingManifestJson = createDeferredValue<unknown>();
    const fetchImpl: WardrobeManifestFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: () => pendingManifestJson.promise,
    }));

    const firstManifestPromise = loadWardrobeManifest({ manifestUrl: WARDROBE_MANIFEST_URL, fetchImpl });
    const secondManifestPromise = loadWardrobeManifest({ manifestUrl: WARDROBE_MANIFEST_URL, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(secondManifestPromise).toBe(firstManifestPromise);

    pendingManifestJson.resolve(manifestJson);

    const [firstManifest, secondManifest] = await Promise.all([firstManifestPromise, secondManifestPromise]);
    const thirdManifest = await loadWardrobeManifest({
      manifestUrl: WARDROBE_MANIFEST_URL,
      fetchImpl,
    });
    const [fourthManifest, fifthManifest] = await Promise.all([
      loadWardrobeManifest({ manifestUrl: WARDROBE_MANIFEST_URL, fetchImpl }),
      loadWardrobeManifest({ manifestUrl: WARDROBE_MANIFEST_URL, fetchImpl }),
    ]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(firstManifest).toEqual(manifestJson);
    expect(secondManifest).toBe(firstManifest);
    expect(thirdManifest).toBe(firstManifest);
    expect(fourthManifest).toBe(firstManifest);
    expect(fifthManifest).toBe(firstManifest);
  });

  it('throws an error containing the response status for non-2xx responses', async () => {
    const fetchImpl: WardrobeManifestFetch = vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => createValidWardrobeManifestFixture(),
    }));

    await expect(
      loadWardrobeManifest({
        manifestUrl: WARDROBE_MANIFEST_URL,
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      message: expect.stringMatching(/503/u),
    });

    await expect(
      loadWardrobeManifest({
        manifestUrl: WARDROBE_MANIFEST_URL,
        fetchImpl,
      }),
    ).rejects.toMatchObject({
      message: expect.not.stringMatching(/cookie|token|headers/iu),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('throws normalize errors for invalid manifest structures and does not cache the failure', async () => {
    const fetchImpl: WardrobeManifestFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          ...createValidWardrobeManifestFixture(),
          schemaVersion: 3,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => createValidWardrobeManifestFixture(),
      });

    await expect(
      loadWardrobeManifest({
        manifestUrl: WARDROBE_MANIFEST_URL,
        fetchImpl,
      }),
    ).rejects.toThrow(/schemaVersion must be 2/u);

    await expect(
      loadWardrobeManifest({
        manifestUrl: WARDROBE_MANIFEST_URL,
        fetchImpl,
      }),
    ).resolves.toMatchObject({
      schemaVersion: 2,
      canvas: { width: 1024, height: 1024 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('loads legacy schema version 1 manifests with draft imagegen and approved production runtime items', async () => {
    const fetchImpl = createWardrobeManifestFetch(createLegacyWardrobeManifestFixture());

    const manifest = await loadWardrobeManifest({
      manifestUrl: WARDROBE_MANIFEST_URL,
      fetchImpl,
    });

    expect(manifest).toMatchObject({
      schemaVersion: 2,
      templateId: 'study-companion-legacy-v1',
      canvas: { width: 1024, height: 1024 },
    });
    expect(manifest.items).toHaveLength(2);
    expect(manifest.items[0]).toMatchObject({
      id: 'legacy-imagegen-top',
      sourceMode: 'draft',
      approvalStatus: 'draft',
      approvedForMixAndMatch: false,
    });
    expect(manifest.items[1]).toMatchObject({
      id: 'legacy-approved-production-top',
      sourceMode: 'production-png',
      approvalStatus: 'approved',
      approvedForMixAndMatch: true,
    });
  });

  it('throws JSON parse errors and does not cache the failure', async () => {
    const fetchImpl: WardrobeManifestFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error('invalid json');
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => createValidWardrobeManifestFixture(),
      });

    await expect(
      loadWardrobeManifest({
        manifestUrl: WARDROBE_MANIFEST_URL,
        fetchImpl,
      }),
    ).rejects.toThrow(/invalid json/u);

    await expect(
      loadWardrobeManifest({
        manifestUrl: WARDROBE_MANIFEST_URL,
        fetchImpl,
      }),
    ).resolves.toMatchObject({
      schemaVersion: 2,
      canvas: { width: 1024, height: 1024 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('clears cached manifests', async () => {
    const fetchImpl = createWardrobeManifestFetch(createValidWardrobeManifestFixture());

    await loadWardrobeManifest({
      manifestUrl: WARDROBE_MANIFEST_URL,
      fetchImpl,
    });
    clearWardrobeManifestCache();
    await loadWardrobeManifest({
      manifestUrl: WARDROBE_MANIFEST_URL,
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
