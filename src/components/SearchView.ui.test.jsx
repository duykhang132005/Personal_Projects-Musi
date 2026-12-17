// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { emptyLibrary, addItem, setBucketOrder } from '../lib/library.js';

const provider = vi.hoisted(() => ({
  search: vi.fn(),
  getById: vi.fn(),
  getAlbumTracks: vi.fn(),
}));

vi.mock('../data/providers/index.js', () => ({
  getProvider: () => provider,
  DEFAULT_PROVIDER: 'itunes',
}));

import SearchView from './SearchView.jsx';

const album = {
  id: 'itunes:album:9',
  provider: 'itunes',
  kind: 'album',
  title: 'OK Computer',
  artist: 'Radiohead',
  album: 'OK Computer',
  albumId: 'itunes:album:9',
  artworkUrl: '',
  previewUrl: '',
  externalUrl: '',
  releaseDate: '1997-05-21',
};

const song = {
  id: 'itunes:song:1',
  provider: 'itunes',
  kind: 'song',
  title: 'Airbag',
  artist: 'Radiohead',
  album: 'OK Computer',
  albumId: album.id,
  artworkUrl: '',
  previewUrl: '',
  externalUrl: '',
  releaseDate: '1997-05-21',
};

function matchMedia(coarse) {
  return (query) => ({
    matches: coarse && query === '(pointer: coarse)',
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });
}

function Harness({ initialKind = 'song', revisiting = false, lib = emptyLibrary() }) {
  const [kind, setKind] = useState(initialKind);
  return (
    <SearchView
      lib={lib}
      kind={kind}
      setKind={setKind}
      revisiting={revisiting}
      onRate={() => {}}
      onOpen={() => {}}
      onAdd={() => {}}
      onQueue={() => {}}
      preview={{ playing: '', toggle() {} }}
    />
  );
}

describe('SearchView', () => {
  let originalMatchMedia;
  beforeEach(() => {
    originalMatchMedia = window.matchMedia;
    window.matchMedia = matchMedia(false);
    provider.search.mockReset();
  });
  afterEach(() => {
    cleanup();
    window.matchMedia = originalMatchMedia;
  });

  it('keeps artist and song names from being autocorrected', () => {
    render(<Harness />);
    const input = screen.getByRole('searchbox');
    expect(input.getAttribute('enterkeyhint')).toBe('search');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('autocapitalize')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
  });

  it('focuses the field on a fine pointer and skips it on a coarse pointer or a return visit', () => {
    const first = render(<Harness />);
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    first.unmount();

    window.matchMedia = matchMedia(true);
    const touch = render(<Harness />);
    expect(document.activeElement).not.toBe(screen.getByRole('searchbox'));
    touch.unmount();

    window.matchMedia = matchMedia(false);
    render(<Harness revisiting />);
    expect(document.activeElement).not.toBe(screen.getByRole('searchbox'));
  });

  it('drops album rows and their actions as soon as Songs is selected', async () => {
    provider.search.mockImplementation(async (_term, kind) => (kind === 'album' ? [album] : [song]));
    render(<Harness initialKind="album" />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    expect(await screen.findByText('OK Computer', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rate songs on OK Computer' }).textContent).toBe('Rate songs');
    expect(screen.getByRole('button', { name: 'Queue OK Computer' }).textContent).toBe('+ Queue');

    fireEvent.click(screen.getByRole('button', { name: 'Songs' }));
    expect(screen.queryByText('OK Computer')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rate songs on OK Computer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Queue OK Computer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rate Airbag' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add Airbag to library' })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Searching...');

    expect(await screen.findByText('Airbag', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rate Airbag' }).textContent).toBe('Rate');
    expect(screen.queryByRole('button', { name: 'Rate songs on OK Computer' })).toBeNull();
  });

  it('drops a search error from the other kind when the toggle changes', async () => {
    provider.search.mockImplementation((_term, kind) => {
      if (kind === 'album') return Promise.reject(new Error('offline'));
      return new Promise(() => {});
    });
    render(<Harness initialKind="album" />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    expect(await screen.findByText('Search failed: offline', {}, { timeout: 2000 })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Songs' }));
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Searching...');
    expect(status.className).not.toContain('error');
    expect(screen.queryByText(/Search failed/)).toBeNull();
  });

  it('announces how many results came back, off screen', async () => {
    provider.search.mockResolvedValue([song]);
    render(<Harness />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    const loading = screen.getByRole('status');
    expect(loading.textContent).toBe('Searching...');
    expect(loading.className).not.toContain('visually-hidden');

    expect(await screen.findByText('Airbag', {}, { timeout: 2000 })).toBeTruthy();
    const one = screen.getByRole('status');
    expect(one.textContent).toBe('1 result');
    expect(one.className).toContain('visually-hidden');
    expect(one.getAttribute('aria-live')).toBe('polite');

    const other = { ...song, id: 'itunes:song:2', title: 'Paranoid Android' };
    provider.search.mockResolvedValue([song, other]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ok computer' } });
    expect(await screen.findByText('Paranoid Android', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('2 results');

    provider.search.mockResolvedValue([]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzzz' } });
    expect(await screen.findByText('No results.', {}, { timeout: 2000 })).toBeTruthy();
    const none = screen.getByRole('status');
    expect(none.textContent).toBe('No results.');
    expect(none.className).toContain('muted');
    expect(none.className).not.toContain('visually-hidden');
  });

  it('retries a failed search for the same term and kind', async () => {
    provider.search.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([song]);
    render(<Harness />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    expect(await screen.findByText('Search failed: offline', {}, { timeout: 2000 })).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry.className).toContain('btn');
    expect(provider.search).toHaveBeenCalledTimes(1);
    expect(provider.search).toHaveBeenCalledWith('radiohead', 'song');

    fireEvent.click(retry);
    expect(screen.getByRole('status').textContent).toBe('Searching...');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(await screen.findByText('Airbag', {}, { timeout: 2000 })).toBeTruthy();
    expect(provider.search).toHaveBeenCalledTimes(2);
    expect(provider.search).toHaveBeenLastCalledWith('radiohead', 'song');
    expect(screen.getByRole('status').textContent).toBe('1 result');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('names a partial album score with the average and how many songs are rated', async () => {
    const trackIds = [1, 2, 3, 4, 5].map((n) => `itunes:song:${n}`);
    let lib = addItem(emptyLibrary(), { ...album, trackCount: 5, trackIds });
    for (let i = 0; i < 3; i++) {
      lib = addItem(lib, {
        id: trackIds[i],
        provider: 'itunes',
        kind: 'song',
        title: `Track ${i + 1}`,
        artist: 'Radiohead',
        album: album.title,
        albumId: album.id,
        artworkUrl: '',
        previewUrl: '',
        externalUrl: '',
        releaseDate: album.releaseDate,
      });
    }
    lib = setBucketOrder(lib, 'song', 'liked', trackIds.slice(0, 3));
    provider.search.mockResolvedValue([album]);
    render(<Harness initialKind="album" lib={lib} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    // Three liked songs score 10, 8.4, and 6.7. The album average is 8.4, with 2 tracks still unrated.
    expect(await screen.findByText('OK Computer', {}, { timeout: 2000 })).toBeTruthy();
    const name = screen.getByText('Average 8.4, 3 of 5 songs rated');
    expect(name.className).toContain('visually-hidden');
    const scoreEl = name.parentElement.querySelector('.score');
    expect(scoreEl.textContent).toBe('8.4');
    expect(scoreEl.getAttribute('aria-hidden')).toBe('true');
    expect(scoreEl.className).toContain('score--sm');
    expect(scoreEl.className).toContain('score--liked');
    expect(scoreEl.className).toContain('score--partial');
    expect(screen.getByRole('button', { name: 'Open OK Computer' }).textContent).toBe('Open');
  });

  it('hides + Queue for an unrated song already in the library', async () => {
    provider.search.mockResolvedValue([song]);
    const fresh = render(<Harness />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    expect(await screen.findByText('Airbag', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rate Airbag' }).textContent).toBe('Rate');
    expect(screen.getByRole('button', { name: 'Add Airbag to library' }).textContent).toBe('Add');
    expect(screen.getByRole('button', { name: 'Queue Airbag' }).textContent).toBe('+ Queue');
    fresh.unmount();

    render(<Harness lib={addItem(emptyLibrary(), song)} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'radiohead' } });
    expect(await screen.findByText('Airbag', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rate Airbag' }).textContent).toBe('Rate');
    expect(screen.queryByRole('button', { name: 'Add Airbag to library' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Queue Airbag' })).toBeNull();
    expect(screen.queryByText('Queued')).toBeNull();
  });
});
