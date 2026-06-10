import { LRUCache } from 'lru-cache';

const DEFAULT_CACHE_MAX_ITEMS = 500;
const DEFAULT_CACHE_TTL_MS = 60_000;

export function createJsonCache<T extends {}>(options?: { max?: number; ttlMs?: number }) {
  return new LRUCache<string, T>({
    max: options?.max ?? DEFAULT_CACHE_MAX_ITEMS,
    ttl: options?.ttlMs ?? DEFAULT_CACHE_TTL_MS,
  });
}
