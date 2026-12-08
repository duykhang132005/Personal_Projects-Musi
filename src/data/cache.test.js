import { afterEach, describe, expect, it, vi } from 'vitest';

const LIBRARY_KEY = 'musi:library:v1';
const LIBRARY_VALUE = JSON.stringify({
  version: 2,
  items: {},
  lists: { song: { liked: [], fine: [], disliked: [] }, album: { liked: [], fine: [], disliked: [] } },
  queue: [],
});

function createStorage() {
  const m = new Map();
  let quotaFails = 0;
  let otherError = null;
  const setCalls = [];
  return {
    getItem(k) {
      return m.has(k) ? m.get(k) : null;
    },
    setItem(k, v) {
      const key = String(k);
      setCalls.push(key);
      if (key.startsWith('musi:cache:')) {
        if (otherError) throw otherError;
        if (quotaFails > 0) {
          quotaFails -= 1;
          const err = new Error('The quota has been exceeded.');
          err.name = 'QuotaExceededError';
          err.code = 22;
          throw err;
        }
      }
      m.set(key, String(v));
    },
    removeItem(k) {
      m.delete(String(k));
    },
    key(i) {
      return [...m.keys()][i] ?? null;
    },
    get length() {
      return m.size;
    },
    failQuota(n) {
      quotaFails = n;
    },
    failWith(err) {
      otherError = err;
    },
    setCalls,
  };
}

async function loadCache(storage) {
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  return import('./cache.js');
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('cache', () => {
  it('prunes expired musi:cache entries once at startup and leaves the library alone', async () => {
    const storage = createStorage();
    const now = Date.now();
    storage.setItem('musi:cache:old', JSON.stringify({ value: 'gone', exp: now - 1000 }));
    storage.setItem('musi:cache:fresh', JSON.stringify({ value: 'keep', exp: now + 60_000 }));
    storage.setItem('musi:cache:bad', '{not json');
    storage.setItem(LIBRARY_KEY, LIBRARY_VALUE);
    storage.setItem('other', 'leave-me');

    const { cacheGet, cacheSet } = await loadCache(storage);

    expect(storage.getItem('musi:cache:old')).toBeNull();
    expect(JSON.parse(storage.getItem('musi:cache:fresh')).value).toBe('keep');
    expect(storage.getItem('musi:cache:bad')).toBe('{not json');
    expect(storage.getItem(LIBRARY_KEY)).toBe(LIBRARY_VALUE);
    expect(storage.getItem('other')).toBe('leave-me');

    storage.setItem('musi:cache:later', JSON.stringify({ value: 'still', exp: Date.now() - 1000 }));
    cacheSet('new', 'value', 60_000);
    expect(storage.getItem('musi:cache:later')).not.toBeNull();
    expect(storage.getItem(LIBRARY_KEY)).toBe(LIBRARY_VALUE);
    expect(cacheGet('new')).toBe('value');
  });

  it('on a quota error, drops expired cache entries and retries setItem once', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
    const storage = createStorage();
    const { cacheGet, cacheSet } = await loadCache(storage);
    cacheSet('soon', 'old', 1000);
    storage.setItem(LIBRARY_KEY, LIBRARY_VALUE);
    storage.setItem('musi:cache:fresh', JSON.stringify({ value: 'keep', exp: Date.now() + 60_000 }));
    vi.setSystemTime(new Date('2026-06-01T00:00:02Z'));
    storage.failQuota(1);

    const before = storage.setCalls.length;
    cacheSet('saved', { ok: true }, 60_000);
    const writes = storage.setCalls.slice(before).filter((k) => k === 'musi:cache:saved');

    expect(writes).toHaveLength(2);
    expect(storage.getItem('musi:cache:soon')).toBeNull();
    expect(JSON.parse(storage.getItem('musi:cache:fresh')).value).toBe('keep');
    expect(JSON.parse(storage.getItem('musi:cache:saved')).value).toEqual({ ok: true });
    expect(storage.getItem(LIBRARY_KEY)).toBe(LIBRARY_VALUE);
    expect(cacheGet('soon')).toBeUndefined();
    expect(cacheGet('saved')).toEqual({ ok: true });
    expect(cacheGet('fresh')).toBe('keep');
  });

  it('does not retry forever when the second setItem also hits quota', async () => {
    const storage = createStorage();
    const { cacheGet, cacheSet } = await loadCache(storage);
    storage.setItem(LIBRARY_KEY, LIBRARY_VALUE);
    storage.setItem('musi:cache:fresh', JSON.stringify({ value: 'keep', exp: Date.now() + 60_000 }));
    storage.failQuota(10);

    const before = storage.setCalls.length;
    expect(() => cacheSet('nope', 1, 1000)).not.toThrow();
    const writes = storage.setCalls.slice(before).filter((k) => k === 'musi:cache:nope');

    expect(writes).toHaveLength(2);
    expect(storage.getItem('musi:cache:nope')).toBeNull();
    expect(storage.getItem(LIBRARY_KEY)).toBe(LIBRARY_VALUE);
    expect(JSON.parse(storage.getItem('musi:cache:fresh')).value).toBe('keep');
    expect(cacheGet('nope')).toBe(1);
  });

  it('does not clear entries when setItem fails for a reason other than quota', async () => {
    const storage = createStorage();
    const { cacheGet, cacheSet } = await loadCache(storage);
    storage.setItem('musi:cache:old', JSON.stringify({ value: 'stay', exp: Date.now() - 1000 }));
    storage.setItem(LIBRARY_KEY, LIBRARY_VALUE);
    storage.failWith(new Error('security'));

    const before = storage.setCalls.length;
    expect(() => cacheSet('blocked', 2, 1000)).not.toThrow();
    const writes = storage.setCalls.slice(before).filter((k) => k === 'musi:cache:blocked');

    expect(writes).toHaveLength(1);
    expect(JSON.parse(storage.getItem('musi:cache:old')).value).toBe('stay');
    expect(storage.getItem(LIBRARY_KEY)).toBe(LIBRARY_VALUE);
    expect(cacheGet('blocked')).toBe(2);
  });

  it('clearCache removes musi:cache entries and leaves the library key', async () => {
    const storage = createStorage();
    const { cacheSet, cacheGet, clearCache } = await loadCache(storage);
    storage.setItem(LIBRARY_KEY, LIBRARY_VALUE);
    cacheSet('a', 1, 60_000);
    clearCache();
    expect(storage.getItem('musi:cache:a')).toBeNull();
    expect(cacheGet('a')).toBeUndefined();
    expect(storage.getItem(LIBRARY_KEY)).toBe(LIBRARY_VALUE);
  });
});
