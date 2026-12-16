// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import QueueView from './QueueView.jsx';
import { emptyLibrary, addToQueue } from '../lib/library.js';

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
  externalUrl: '',
  releaseDate: '1997-05-21',
};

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

function viewProps(lib) {
  return {
    lib,
    onRate: () => {},
    onOpen: () => {},
    onRemove: () => {},
    preview: { playing: '', toggle() {} },
    goSearch: () => {},
  };
}

describe('QueueView rate actions', () => {
  afterEach(() => cleanup());

  it('names rate buttons with the item title and keeps the visible label', () => {
    const lib = addToQueue(addToQueue(emptyLibrary(), song), album);
    render(<QueueView {...viewProps(lib)} />);
    const rateSong = screen.getByRole('button', { name: 'Rate Airbag' });
    expect(rateSong.textContent).toBe('Rate');
    const rateAlbum = screen.getByRole('button', { name: 'Rate songs on OK Computer' });
    expect(rateAlbum.textContent).toBe('Rate songs');
    expect(screen.getByRole('button', { name: 'Remove Airbag from queue' }).textContent).toBe('✕');
    expect(screen.getByRole('button', { name: 'Remove OK Computer from queue' }).textContent).toBe('✕');
  });
});
