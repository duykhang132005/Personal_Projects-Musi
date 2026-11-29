// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { emptyLibrary } from '../lib/library.js';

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

function Harness({ initialKind = 'song', revisiting = false }) {
  const [kind, setKind] = useState(initialKind);
  return (
    <SearchView
      lib={emptyLibrary()}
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
    expect(screen.getByRole('button', { name: 'Rate songs' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Songs' }));
    expect(screen.queryByText('OK Computer')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rate songs' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rate' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Searching...');

    expect(await screen.findByText('Airbag', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rate' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rate songs' })).toBeNull();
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
});
