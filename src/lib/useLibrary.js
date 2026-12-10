import { useEffect, useState, useCallback } from 'react';
import { STORAGE_KEY, loadLibrary, saveLibrary, libraryLoadNotice, dismissLibraryLoadNotice } from './library.js';

export function useLibrary() {
  // loadLibrary copies an unreadable value to the backup key before this effect can save.
  const [lib, setLib] = useState(() => loadLibrary());
  const [saveFailed, setSaveFailed] = useState(false);
  const [loadNotice, setLoadNotice] = useState(() => libraryLoadNotice());
  useEffect(() => {
    // If this library is already stored, leave it there. Writing the same value
    // again can ping a storage event back to the other tab, and the two tabs
    // would keep overwriting each other.
    const next = JSON.stringify(lib);
    let current;
    try {
      current = globalThis.localStorage?.getItem(STORAGE_KEY);
    } catch {
      current = undefined;
    }
    if (current === next) {
      setSaveFailed(false);
      return;
    }
    setSaveFailed(saveLibrary(lib) === false);
  }, [lib]);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    function onStorage(event) {
      if (event.key !== STORAGE_KEY) return;
      setLib(loadLibrary());
      setLoadNotice(libraryLoadNotice());
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const update = useCallback((fn) => setLib((cur) => fn(cur)), []);
  const dismissLoadNotice = useCallback(() => {
    dismissLibraryLoadNotice();
    setLoadNotice(null);
  }, []);
  return [lib, update, setLib, saveFailed, loadNotice, dismissLoadNotice];
}
