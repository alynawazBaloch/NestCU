import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_PREFIX = 'nestcu_qcache:';
const memoryCache = new Map();

export function getCached(key) {
  return memoryCache.has(key) ? memoryCache.get(key) : null;
}

export async function getCachedAsync(key, maxAgeMs = 1000 * 60 * 30) {
  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.data === undefined) return null;
    if (maxAgeMs && parsed.ts && Date.now() - parsed.ts > maxAgeMs) {
      return null;
    }
    memoryCache.set(key, parsed.data);
    return parsed.data;
  } catch {
    return null;
  }
}

export function setCached(key, data) {
  memoryCache.set(key, data);
  AsyncStorage.setItem(
    `${CACHE_PREFIX}${key}`,
    JSON.stringify({ ts: Date.now(), data })
  ).catch(() => {});
}

export function invalidateCache(prefixOrKey) {
  for (const key of Array.from(memoryCache.keys())) {
    if (!prefixOrKey || key.startsWith(prefixOrKey)) {
      memoryCache.delete(key);
      AsyncStorage.removeItem(`${CACHE_PREFIX}${key}`).catch(() => {});
    }
  }
}

/**
 * Stale-while-revalidate helper:
 * 1) Immediately serves memory or AsyncStorage cached data via `onData(cached, { fromCache: true })`
 * 2) Fetches fresh data in the background via `fetcher()`, updates cache, and calls `onData(fresh, { fromCache: false })`
 */
export async function fetchWithCache(key, fetcher, { onData, maxAgeMs = 1000 * 60 * 30 } = {}) {
  let servedCache = false;
  const mem = getCached(key);
  if (mem !== null && mem !== undefined) {
    servedCache = true;
    onData?.(mem, { fromCache: true });
  } else {
    const stored = await getCachedAsync(key, maxAgeMs);
    if (stored !== null && stored !== undefined) {
      servedCache = true;
      onData?.(stored, { fromCache: true });
    }
  }

  const fresh = await fetcher();
  setCached(key, fresh);
  onData?.(fresh, { fromCache: false, hadCache: servedCache });
  return fresh;
}
