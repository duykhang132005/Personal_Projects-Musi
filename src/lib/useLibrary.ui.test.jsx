// @vitest-environment jsdom
import { StrictMode } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { useLibrary } from './useLibrary.js';
import {
  STORAGE_KEY, CORRUPT_BACKUP_KEY, LIBRARY_BACKUP_NOTICE, LIBRARY_UNREADABLE_NOTICE,
  LIBRARY_NOTICE_SESSION_KEY, emptyLibrary, addItem, dismissLibraryLoadNotice,
} from './library.js';

const song = (n) => ({
  id: `itunes:song:${n}`,
  provider: 'itunes',
  kind: 'song',
  title: `S${n}`,
  artist: 'A',
  album: '',
  artworkUrl: '',
  previewUrl: '',
  externalUrl: '',
  releaseDate: '',
});

const extra = song(7);

function Probe() {
  const [lib, update] = useLibrary();
  const titles = Object.values(lib.items).map((it) => it.title).sort().join(',');
  return (
    <div>
      <span data-testid="titles">{titles}</span>
      <button onClick={() => update((cur) => addItem(cur, extra))}>Add extra</button>
    </div>
  );
}

function store(lib) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(lib));
}

function NoticeProbe() {
  const [, , , saveFailed, loadNotice, dismissLoadNotice] = useLibrary();
  return (
    <div>
      <span data-testid="save-failed">{saveFailed ? 'yes' : 'no'}</span>
      <span data-testid="notice">{loadNotice || ''}</span>
      <button onClick={dismissLoadNotice}>Dismiss</button>
    </div>
  );
}

describe('useLibrary storage events', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    dismissLibraryLoadNotice();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('reloads on the library key, ignores other keys, and does not write that reload back', () => {
    render(<Probe />);
    expect(screen.getByTestId('titles').textContent).toBe('');

    store(addItem(emptyLibrary(), song(1)));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'musi:other' }));
    });
    expect(screen.getByTestId('titles').textContent).toBe('');

    const orig = Storage.prototype.setItem;
    let writes = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      orig.call(this, key, value);
      if (key !== STORAGE_KEY) return;
      writes += 1;
      if (writes > 4) throw new Error('storage save loop');
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });
    expect(screen.getByTestId('titles').textContent).toBe('S1');
    expect(writes).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Add extra' }));
    expect(screen.getByTestId('titles').textContent).toBe('S1,S7');
    expect(writes).toBe(1);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).items[extra.id].title).toBe('S7');
  });

  it('removes the storage listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<Probe />);
    const handler = add.mock.calls.find((call) => call[0] === 'storage')?.[1];
    expect(typeof handler).toBe('function');
    unmount();
    expect(remove.mock.calls.some((call) => call[0] === 'storage' && call[1] === handler)).toBe(true);

    store(addItem(emptyLibrary(), song(3)));
    expect(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    }).not.toThrow();
  });

  it('backs up corrupt storage before the save effect replaces it', () => {
    const raw = '{"items":';
    localStorage.setItem(STORAGE_KEY, raw);
    render(<NoticeProbe />);
    expect(screen.getByTestId('notice').textContent).toBe(LIBRARY_BACKUP_NOTICE);
    expect(sessionStorage.getItem(LIBRARY_NOTICE_SESSION_KEY)).toBe(LIBRARY_BACKUP_NOTICE);
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual(emptyLibrary());
    expect(screen.getByTestId('save-failed').textContent).toBe('no');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByTestId('notice').textContent).toBe('');
    expect(sessionStorage.getItem(LIBRARY_NOTICE_SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
  });

  it('shows the backup notice on a later visit in the same tab', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(emptyLibrary()));
    sessionStorage.setItem(LIBRARY_NOTICE_SESSION_KEY, LIBRARY_BACKUP_NOTICE);
    render(<NoticeProbe />);
    expect(screen.getByTestId('notice').textContent).toBe(LIBRARY_BACKUP_NOTICE);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).version).toBe(2);
  });

  it('still shows the backup notice when strict mode remounts after the empty save', () => {
    const raw = '{"items":';
    localStorage.setItem(STORAGE_KEY, raw);
    render(
      <StrictMode>
        <NoticeProbe />
      </StrictMode>,
    );
    expect(screen.getByTestId('notice').textContent).toBe(LIBRARY_BACKUP_NOTICE);
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).version).toBe(2);
  });

  it('does not overwrite an existing backup when a later unreadable value is stored', () => {
    const first = '{"first":';
    localStorage.setItem(CORRUPT_BACKUP_KEY, first);
    store(addItem(emptyLibrary(), song(1)));
    render(<NoticeProbe />);
    expect(screen.getByTestId('notice').textContent).toBe('');
    localStorage.setItem(STORAGE_KEY, '{"second":');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(first);
    expect(screen.getByTestId('notice').textContent).toBe(LIBRARY_BACKUP_NOTICE);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).version).toBe(2);
  });

  it('keeps the stored library when the backup write is rejected', () => {
    const raw = '{"items":';
    localStorage.setItem(STORAGE_KEY, raw);
    const orig = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === CORRUPT_BACKUP_KEY) throw new Error('quota');
      return orig.call(this, key, value);
    });
    render(<NoticeProbe />);
    expect(screen.getByTestId('notice').textContent).toBe(LIBRARY_UNREADABLE_NOTICE);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
    expect(screen.getByTestId('save-failed').textContent).toBe('yes');
  });
});
