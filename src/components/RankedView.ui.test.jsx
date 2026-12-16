// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import RankedView from './RankedView.jsx';
import { emptyLibrary } from '../lib/library.js';
import * as library from '../lib/library.js';

const song = {
  id: 'itunes:song:1',
  provider: 'itunes',
  kind: 'song',
  title: 'Airbag',
  artist: 'Radiohead',
  album: 'OK Computer',
  albumId: 'itunes:album:9',
  artworkUrl: '',
  previewUrl: '',
  externalUrl: 'https://music.apple.com/us/song/airbag/1',
  releaseDate: '1997-05-21',
};

function viewProps(lib, extra = {}) {
  return {
    lib,
    kind: 'song',
    setKind: () => {},
    onRate: () => {},
    onOpen: () => {},
    onRerank: () => {},
    onRemove: () => {},
    preview: { playing: '', toggle() {} },
    goSearch: () => {},
    ...extra,
  };
}

function likedLib() {
  const lib = emptyLibrary();
  lib.items[song.id] = song;
  lib.lists.song.liked = [song.id];
  return lib;
}

const albumId = 'itunes:album:9';

function partialAlbumLib() {
  const lib = emptyLibrary();
  const trackIds = [1, 2, 3, 4, 5].map((n) => `itunes:song:${n}`);
  lib.items[albumId] = {
    id: albumId,
    provider: 'itunes',
    kind: 'album',
    title: 'OK Computer',
    artist: 'Radiohead',
    album: 'OK Computer',
    albumId,
    artworkUrl: '',
    previewUrl: '',
    externalUrl: '',
    releaseDate: '1997-05-21',
    trackCount: 5,
    trackIds,
  };
  trackIds.forEach((id, i) => {
    lib.items[id] = {
      id,
      provider: 'itunes',
      kind: 'song',
      title: `Track ${i + 1}`,
      artist: 'Radiohead',
      album: 'OK Computer',
      albumId,
      artworkUrl: '',
      previewUrl: '',
      externalUrl: '',
      releaseDate: '1997-05-21',
    };
  });
  lib.lists.song.liked = trackIds.slice(0, 3);
  return lib;
}

describe('RankedView scores', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('names a song score badge with the score and bucket label', () => {
    render(<RankedView {...viewProps(likedLib())} />);
    const name = screen.getByText('Score 10.0, I liked it');
    expect(name.className).toContain('visually-hidden');
    const badge = name.parentElement;
    expect(badge.getAttribute('title')).toBe('I liked it');
    expect(badge.className).toContain('score--liked');
    expect(badge.querySelector('[aria-hidden="true"]').textContent).toBe('10.0');
  });

  it('names an album score badge with the average and how many songs are rated', () => {
    // Three liked songs score 10, 8.4, and 6.7. The album average is 8.4, with 2 tracks still unrated.
    render(<RankedView {...viewProps(partialAlbumLib(), { kind: 'album' })} />);
    const name = screen.getByText('Average 8.4, 3 of 5 songs rated');
    expect(name.className).toContain('visually-hidden');
    const wrap = name.parentElement;
    expect(wrap.className).toBe('score-wrap');
    expect(wrap.getAttribute('title')).toBe('Average of 3 rated of 5 songs');
    const scoreEl = wrap.querySelector('.score');
    expect(scoreEl.textContent).toBe('8.4');
    expect(scoreEl.getAttribute('aria-hidden')).toBe('true');
    expect(scoreEl.className).toContain('score--liked');
    expect(scoreEl.className).toContain('score--partial');
    const progress = wrap.querySelector('.score-wrap__sub');
    expect(progress.textContent).toBe('3/5');
    expect(progress.getAttribute('aria-hidden')).toBe('true');
  });

  it('names an unrated song rate button with the title and keeps the visible label', () => {
    const lib = emptyLibrary();
    lib.items[song.id] = song;
    render(<RankedView {...viewProps(lib)} />);
    const rate = screen.getByRole('button', { name: 'Rate Airbag' });
    expect(rate.textContent).toBe('Rate');
    expect(screen.getByRole('button', { name: 'Remove Airbag' }).textContent).toBe('✕');
  });

  it('names an unrated album rate button with the title and keeps the visible label', () => {
    const lib = emptyLibrary();
    lib.items[albumId] = {
      id: albumId,
      provider: 'itunes',
      kind: 'album',
      title: 'OK Computer',
      artist: 'Radiohead',
      album: 'OK Computer',
      albumId,
      artworkUrl: '',
      previewUrl: '',
      externalUrl: '',
      releaseDate: '1997-05-21',
    };
    render(<RankedView {...viewProps(lib, { kind: 'album' })} />);
    const rate = screen.getByRole('button', { name: 'Rate songs on OK Computer' });
    expect(rate.textContent).toBe('Rate songs');
    expect(screen.getByRole('button', { name: 'Remove OK Computer' }).textContent).toBe('✕');
  });

  it('keeps the ranked and unranked lists while the leaving set changes', () => {
    const ranked = vi.spyOn(library, 'rankedList');
    const unranked = vi.spyOn(library, 'unrankedItems');
    const lib = likedLib();
    const view = render(<RankedView {...viewProps(lib, { leaving: new Set() })} />);
    const rankedCalls = ranked.mock.calls.length;
    const unrankedCalls = unranked.mock.calls.length;
    expect(rankedCalls).toBeGreaterThan(0);
    expect(unrankedCalls).toBeGreaterThan(0);

    view.rerender(<RankedView {...viewProps(lib, { leaving: new Set([song.id]) })} />);
    expect(ranked.mock.calls.length).toBe(rankedCalls);
    expect(unranked.mock.calls.length).toBe(unrankedCalls);
    expect(document.querySelector('.ranked__row').className).toContain('leave');
  });
});
