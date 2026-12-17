// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import AlbumView from './AlbumView.jsx';
import { emptyLibrary } from '../lib/library.js';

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

const airbag = {
  id: 'itunes:song:1',
  provider: 'itunes',
  kind: 'song',
  title: 'Airbag',
  artist: 'Radiohead',
  album: 'OK Computer',
  albumId: album.id,
  trackNumber: 1,
  artworkUrl: '',
  previewUrl: '',
  externalUrl: '',
  releaseDate: '1997-05-21',
};

const karma = {
  ...airbag,
  id: 'itunes:song:2',
  title: 'Karma Police',
  trackNumber: 6,
};

const load = vi.hoisted(() => vi.fn());

vi.mock('../lib/albumPrefetch.js', () => ({
  getAlbumPrefetcher: () => ({ load }),
}));

function ratedLib() {
  const lib = emptyLibrary();
  lib.items[airbag.id] = airbag;
  lib.lists.song.liked = [airbag.id];
  return lib;
}

describe('AlbumView score button', () => {
  beforeEach(() => {
    load.mockReset();
    load.mockResolvedValue({ album, tracks: [airbag, karma] });
  });
  afterEach(() => cleanup());

  it('names the track and the re-rank action on a rated score button', async () => {
    render(
      <AlbumView
        album={album}
        lib={ratedLib()}
        onClose={() => {}}
        onRate={() => {}}
        preview={{ playing: '', toggle() {} }}
      />
    );
    const scoreBtn = await screen.findByRole('button', { name: 'Re-rank Airbag, currently 10.0' });
    expect(scoreBtn.textContent).toBe('10.0');
    expect(scoreBtn.getAttribute('title')).toBe('Re-rank');
    expect(scoreBtn.className).toContain('score');
    expect(screen.getByRole('button', { name: 'Rate Karma Police' }).textContent).toBe('Rate');
  });

  it('retries a failed tracklist load without closing the album', async () => {
    let release;
    load.mockReset();
    load
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(() => new Promise((resolve) => {
        release = resolve;
      }));
    render(
      <AlbumView
        album={album}
        lib={ratedLib()}
        onClose={() => {}}
        onRate={() => {}}
        preview={{ playing: '', toggle() {} }}
      />
    );
    expect(await screen.findByText('Could not load tracks: offline')).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(album.id, { urgent: true });
    fireEvent.click(retry);
    expect(screen.getByText('Loading tracks...')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith(album.id, { urgent: true });
    await act(async () => {
      release({ album, tracks: [airbag, karma] });
    });
    expect(await screen.findByText('Airbag')).toBeTruthy();
    expect(screen.queryByText(/Could not load tracks/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});