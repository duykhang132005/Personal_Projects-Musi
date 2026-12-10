// Small TTL cache backed by localStorage (falls back to memory when unavailable).
const PREFIX = 'musi:cache:';
const memory = new Map();

function store() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function isQuotaError(err) {
  if (!err) return false;
  return err.name === 'QuotaExceededError'
    || err.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || err.code === 22
    || err.code === 1014;
}

// Remove expired musi:cache entries. Other keys, including the library, stay put.
function pruneExpired(s) {
  const now = Date.now();
  for (const [key, entry] of [...memory]) {
    if (entry && entry.exp < now) memory.delete(key);
  }
  if (!s) return;
  const expired = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k || !k.startsWith(PREFIX)) continue;
    try {
      const entry = JSON.parse(s.getItem(k) || 'null');
      if (entry && entry.exp < now) expired.push(k);
    } catch {
      // Leave unreadable values alone. They are not known to be expired.
    }
  }
  for (const k of expired) {
    memory.delete(k.slice(PREFIX.length));
    try {
      s.removeItem(k);
    } catch {
      // A failed delete should not block the rest of the sweep.
    }
  }
}

// Once, as this module loads. Later writes do not scan storage again.
try {
  pruneExpired(store());
} catch {
  // Storage can throw while the page is starting. Memory cache still works.
}

export function cacheGet(key) {
  const now = Date.now();
  const s = store();
  let entry = memory.get(key);
  if (!entry && s) {
    try {
      entry = JSON.parse(s.getItem(PREFIX + key) || 'null');
    } catch {
      entry = null;
    }
  }
  if (!entry) return undefined;
  if (entry.exp < now) {
    memory.delete(key);
    if (s) s.removeItem(PREFIX + key);
    return undefined;
  }
  memory.set(key, entry);
  return entry.value;
}

export function cacheSet(key, value, ttlMs = 24 * 60 * 60 * 1000) {
  const entry = { value, exp: Date.now() + ttlMs };
  memory.set(key, entry);
  const s = store();
  if (!s) return;
  const payload = JSON.stringify(entry);
  try {
    s.setItem(PREFIX + key, payload);
  } catch (err) {
    if (!isQuotaError(err)) return;
    // Free expired entries, then try the write one more time.
    try {
      pruneExpired(s);
    } catch {
      // Still try the write once after a partial sweep.
    }
    try {
      s.setItem(PREFIX + key, payload);
    } catch {
      // Still over quota. The value stays in memory for this session.
    }
  }
}

export function clearCache() {
  memory.clear();
  const s = store();
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k && k.startsWith(PREFIX)) s.removeItem(k);
  }
}
