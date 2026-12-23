// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';

const provider = vi.hoisted(() => ({
  search: vi.fn(),
  getById: vi.fn(),
  getAlbumTracks: vi.fn(),
}));

vi.mock('./data/providers/index.js', () => ({
  getProvider: () => provider,
  DEFAULT_PROVIDER: 'itunes',
}));

import App from './App.jsx';
import { getAlbumPrefetcher } from './lib/albumPrefetch.js';
import { CORRUPT_BACKUP_KEY, LIBRARY_BACKUP_NOTICE, STORAGE_KEY, dismissLibraryLoadNotice } from './lib/library.js';

const AL = 'itunes:album:9';
const song = (id, title, trackNumber) => ({
  id: 'itunes:song:' + id,
  provider: 'itunes',
  kind: 'song',
  title,
  artist: 'Radiohead',
  album: 'OK Computer',
  albumId: AL,
  albumArtist: 'Radiohead',
  artworkUrl: '',
  previewUrl: '',
  externalUrl: '',
  releaseDate: '1997-05-21',
  trackNumber,
});
const airbag = song(1, 'Airbag', 1);
const karma = song(2, 'Karma Police', 6);
const album = {
  id: AL,
  provider: 'itunes',
  kind: 'album',
  title: 'OK Computer',
  artist: 'Radiohead',
  album: 'OK Computer',
  albumId: AL,
  artworkUrl: '',
  previewUrl: '',
  externalUrl: 'https://music.apple.com/us/album/ok-computer/9',
  releaseDate: '1997-05-21',
  trackCount: 2,
};

function stubAudio() {
  globalThis.Audio = class {
    addEventListener() {}
    removeEventListener() {}
    pause() {}
    play() { return Promise.resolve(); }
    removeAttribute() {}
    load() {}
    set src(_) {}
  };
}

async function goSearchAndFind(item) {
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  provider.search.mockResolvedValue([item]);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: item.title } });
  await screen.findByRole('button', { name: `Rate ${item.title}` }, { timeout: 2000 });
}

async function rateFromSearch(item) {
  await goSearchAndFind(item);
  fireEvent.click(screen.getByRole('button', { name: `Rate ${item.title}` }));
  await screen.findByRole('dialog');
}

afterEach(() => {
  dismissLibraryLoadNotice();
});

describe('App and RateFlow wiring', () => {
  beforeEach(() => {
    stubAudio();
    localStorage.clear();
    provider.search.mockReset();
    provider.getById.mockReset();
    provider.getAlbumTracks.mockReset();
    provider.getAlbumTracks.mockResolvedValue({ album, tracks: [airbag, karma] });
    try { getAlbumPrefetcher().resetFailed(); } catch (_) {}
  });
  afterEach(() => cleanup());

  it('shows a one-line notice when the library cannot be saved', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      render(<App />);
      const status = await screen.findByRole('status');
      expect(status.textContent).toBe("Couldn't save. Export a backup.");
      expect(status.className).toBe('error');
      expect(status.getAttribute('aria-live')).toBe('polite');
    } finally {
      setItem.mockRestore();
    }
  });

  it('shows a dismissible notice when the saved library cannot be read', () => {
    const raw = '{"items":';
    localStorage.setItem(STORAGE_KEY, raw);
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    const status = screen.getByText(LIBRARY_BACKUP_NOTICE);
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.className).toBe('error');
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(LIBRARY_BACKUP_NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download backed-up copy' })).toBeNull();
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).version).toBe(2);
  });

  it('downloads the raw corrupt-library backup while the backup notice is showing', () => {
    const raw = '{"items":';
    localStorage.setItem(STORAGE_KEY, raw);
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:musi-backup');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const anchors = [];
    const orig = document.createElement.bind(document);
    const createEl = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = orig(tag);
      if (tag === 'a') anchors.push(el);
      return el;
    });
    vi.useFakeTimers();
    try {
      render(<App />);
      expect(screen.getByText(LIBRARY_BACKUP_NOTICE)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Download backed-up copy' }));
      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0]).toBeInstanceOf(Blob);
      expect(anchors).toHaveLength(1);
      expect(anchors[0].download).toBe('musi-library-backup.txt');
      expect(click).toHaveBeenCalledTimes(1);
      expect(revoke).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revoke).toHaveBeenCalledWith('blob:musi-backup');
      expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    } finally {
      vi.useRealTimers();
      create.mockRestore();
      revoke.mockRestore();
      click.mockRestore();
      createEl.mockRestore();
    }
  });

  it('hides the backup download when the unreadable library could not be backed up', () => {
    const raw = '{"items":';
    localStorage.setItem(STORAGE_KEY, raw);
    const orig = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === CORRUPT_BACKUP_KEY) throw new Error('quota');
      return orig.call(this, key, value);
    });
    render(<App />);
    expect(screen.getByText('Your saved library could not be read.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download backed-up copy' })).toBeNull();
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
    vi.restoreAllMocks();
  });

  it('rates a song from search, then a second song through a comparison, onto the ranked list', async () => {
    render(<App />);

    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeTruthy());
    expect(screen.getByRole('heading', { name: 'My songs' })).toBeTruthy();
    expect(screen.getByText('Airbag')).toBeTruthy();
    expect(screen.getByText('10.0')).toBeTruthy();

    await rateFromSearch(karma);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(screen.getByRole('heading', { name: 'Which is better?' })).toBeTruthy();
    const newPick = document.querySelector('.versus__pick');
    expect(newPick).toBeTruthy();
    fireEvent.click(newPick);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeTruthy());

    expect(screen.getByText('Karma Police')).toBeTruthy();
    expect(screen.getByText('Airbag')).toBeTruthy();
    const ranked = document.querySelector('ol.ranked');
    expect(ranked).toBeTruthy();
    expect(within(ranked).getByText('Karma Police')).toBeTruthy();
    expect(within(ranked).getByText('10.0')).toBeTruthy();
    expect(within(ranked).getByText('Airbag')).toBeTruthy();
    expect(within(ranked).getByText('6.7')).toBeTruthy();
  });

  it('starts a rating from the queue and places the song', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    provider.search.mockResolvedValue([airbag]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Airbag' } });
    const queueBtn = await screen.findByRole('button', { name: 'Queue Airbag' }, { timeout: 2000 });
    expect(queueBtn.textContent).toBe('+ Queue');
    fireEvent.click(queueBtn);
    fireEvent.click(screen.getByRole('button', { name: /^Queue/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Rate Airbag' }));
    fireEvent.click(await screen.findByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());
    expect(screen.getByText('Airbag')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Queue/ }));
    expect(screen.getByText(/queue is empty/i)).toBeTruthy();
  });

  it('cancel midway leaves existing ranks unchanged and does not rank the new song', async () => {
    render(<App />);
    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());

    await rateFromSearch(karma);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(screen.getByRole('heading', { name: 'Which is better?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel rating' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Which is better?' })).not.toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Ranked' }));
    const ranked = document.querySelector('ol.ranked');
    expect(within(ranked).getByText('Airbag')).toBeTruthy();
    expect(within(ranked).getByText('10.0')).toBeTruthy();
    expect(within(ranked).queryByText('Karma Police')).toBeNull();
    expect(screen.getByText('Not rated yet')).toBeTruthy();
    expect(screen.getByText('Karma Police')).toBeTruthy();
  });

  it('rating a song auto-adds its album to the library', async () => {
    render(<App />);
    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Albums' }));
    await waitFor(() => expect(screen.getByText('OK Computer')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('1/2')).toBeTruthy());
  });

  it('library remove confirm names the song and cancel keeps it ranked', async () => {
    render(<App />);
    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'More for Airbag' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove Airbag' }));
    expect(window.confirm).toHaveBeenCalledWith('Remove Airbag from your library?');
    expect(screen.getByText('Airbag')).toBeTruthy();
    expect(screen.getByText('10.0')).toBeTruthy();
    window.confirm.mockRestore();
  });

  it('shows album track load errors in a polite status region', async () => {
    provider.getAlbumTracks.mockRejectedValue(new Error('offline'));
    render(<App />);
    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Albums' }));
    await waitFor(() => expect(screen.getByText('OK Computer')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Open album OK Computer' }));
    const dialog = await screen.findByRole('dialog', { name: 'OK Computer' });
    const status = within(dialog).getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    await waitFor(() => expect(status.textContent).toMatch(/Could not load tracks: offline/));
    expect(status.className).toBe('error');
    expect(within(dialog).getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('retries a failed album track load from the album page', async () => {
    provider.getAlbumTracks.mockRejectedValue(new Error('offline'));
    render(<App />);
    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Albums' }));
    await waitFor(() => expect(screen.getByText('OK Computer')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Open album OK Computer' }));
    const dialog = await screen.findByRole('dialog', { name: 'OK Computer' });
    await waitFor(() => expect(within(dialog).getByRole('status').textContent).toMatch(/Could not load tracks: offline/));
    provider.getAlbumTracks.mockResolvedValue({ album, tracks: [airbag, karma] });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(await within(dialog).findByText('Airbag')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(within(dialog).queryByText(/Could not load tracks/)).toBeNull();
  });
});

describe('dialog focus and Escape', () => {
  beforeEach(() => {
    stubAudio();
    localStorage.clear();
    provider.search.mockReset();
    provider.getAlbumTracks.mockReset();
    provider.getAlbumTracks.mockResolvedValue({ album, tracks: [airbag, karma] });
    try { getAlbumPrefetcher().resetFailed(); } catch (_) {}
  });
  afterEach(() => cleanup());

  it('moves focus into the rating dialog and returns it to the opener on close', async () => {
    render(<App />);
    await goSearchAndFind(airbag);
    const rateBtn = screen.getByRole('button', { name: 'Rate Airbag' });
    rateBtn.focus();
    fireEvent.click(rateBtn);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel rating' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeTruthy());
    expect(document.activeElement).toBe(rateBtn);
  });

  it('Escape closes only the topmost layer', async () => {
    render(<App />);
    await rateFromSearch(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    await waitFor(() => expect(screen.getByText('10.0')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Albums' }));
    await waitFor(() => expect(screen.getByText('OK Computer')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Open album OK Computer' }));
    await screen.findByRole('dialog', { name: 'OK Computer' });
    expect(screen.getByRole('button', { name: 'Close OK Computer' })).toBeTruthy();
    await screen.findByRole('button', { name: 'Rate Karma Police' }, { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Rate Karma Police' }));
    await screen.findByRole('heading', { name: 'How was it?' });
    expect(screen.getAllByRole('dialog')).toHaveLength(2);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'How was it?' })).not.toBeTruthy());
    expect(screen.getByRole('dialog', { name: 'OK Computer' })).toBeTruthy();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'OK Computer' })).not.toBeTruthy());
  });

  it('focuses search on the first visit and not when returning to the tab', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const first = screen.getByRole('searchbox');
    expect(document.activeElement).toBe(first);
    fireEvent.click(screen.getByRole('button', { name: 'Ranked' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(document.activeElement).not.toBe(screen.getByRole('searchbox'));
  });

  it('traps Tab inside the rating dialog and wraps at both ends', async () => {
    render(<App />);
    await goSearchAndFind(airbag);
    fireEvent.click(screen.getByRole('button', { name: 'Rate Airbag' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    const closeBtn = within(dialog).getByRole('button', { name: 'Close rating' });
    const cancelBtn = within(dialog).getByRole('button', { name: 'Cancel rating' });

    // Container is focused on open; Tab should move to the first focusable control.
    fireEvent.keyDown(document.activeElement, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(cancelBtn);

    fireEvent.keyDown(document.activeElement, { key: 'Tab' });
    expect(document.activeElement).toBe(closeBtn);
  });
});

describe('queue remove confirm', () => {
  beforeEach(() => {
    stubAudio();
    localStorage.clear();
    provider.search.mockReset();
    provider.getAlbumTracks.mockReset();
    provider.getAlbumTracks.mockResolvedValue({ album, tracks: [airbag, karma] });
    try { getAlbumPrefetcher().resetFailed(); } catch (_) {}
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function queueAirbag() {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    provider.search.mockResolvedValue([airbag]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Airbag' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Queue Airbag' }, { timeout: 2000 }));
    fireEvent.click(screen.getByRole('button', { name: /^Queue/ }));
    await screen.findByRole('button', { name: 'Remove Airbag from queue' });
  }

  it('canceling the confirm leaves the song in the queue', async () => {
    await queueAirbag();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Airbag from queue' }));
    expect(window.confirm).toHaveBeenCalledWith('Remove Airbag from your queue?');
    expect(screen.getByText('Airbag')).toBeTruthy();
    expect(screen.queryByText(/queue is empty/i)).toBeNull();
  });

  it('accepting the confirm removes the song from the queue', async () => {
    await queueAirbag();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Airbag from queue' }));
    await waitFor(() => expect(screen.getByText(/queue is empty/i)).toBeTruthy(), { timeout: 2000 });
  });
});

