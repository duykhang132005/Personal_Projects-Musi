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

describe('RankedView scores', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('titles a song score badge with the bucket label', () => {
    render(<RankedView {...viewProps(likedLib())} />);
    expect(screen.getByText('10.0').getAttribute('title')).toBe('I liked it');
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
