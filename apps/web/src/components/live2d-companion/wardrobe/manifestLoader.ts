import { normalizeWardrobeManifestDocument } from './manifest';
import type { WardrobeManifest } from './types';

export type WardrobeManifestFetch = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

const wardrobeManifestPromiseCache = new Map<string, Promise<WardrobeManifest>>();

export function clearWardrobeManifestCache(): void {
  wardrobeManifestPromiseCache.clear();
}

export function loadWardrobeManifest({
  manifestUrl,
  fetchImpl,
}: {
  manifestUrl: string;
  fetchImpl: WardrobeManifestFetch;
}): Promise<WardrobeManifest> {
  const cachedWardrobeManifestPromise = wardrobeManifestPromiseCache.get(manifestUrl);

  if (cachedWardrobeManifestPromise) {
    return cachedWardrobeManifestPromise;
  }

  const wardrobeManifestPromise = fetchAndNormalizeWardrobeManifest({
    manifestUrl,
    fetchImpl,
  }).catch((error: unknown) => {
    if (wardrobeManifestPromiseCache.get(manifestUrl) === wardrobeManifestPromise) {
      wardrobeManifestPromiseCache.delete(manifestUrl);
    }

    throw error;
  });

  wardrobeManifestPromiseCache.set(manifestUrl, wardrobeManifestPromise);

  return wardrobeManifestPromise;
}

async function fetchAndNormalizeWardrobeManifest({
  manifestUrl,
  fetchImpl,
}: {
  manifestUrl: string;
  fetchImpl: WardrobeManifestFetch;
}): Promise<WardrobeManifest> {
  const wardrobeManifestResponse = await fetchImpl(manifestUrl);

  if (!wardrobeManifestResponse.ok) {
    throw new Error(`failed to load wardrobe manifest: response status ${wardrobeManifestResponse.status}`);
  }

  const wardrobeManifestJson = await wardrobeManifestResponse.json();

  return normalizeWardrobeManifestDocument(wardrobeManifestJson);
}
