// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RateFlow from './RateFlow.jsx';
import { emptyLibrary } from '../lib/library.js';

function song(id, title) {
  return {
    id,
    provider: 'itunes',
    kind: 'song',
    title,
    artist: 'Radiohead',
    album: 'OK Computer',
    albumId: 'itunes:album:9',
    artworkUrl: '',
    previewUrl: '',
    externalUrl: '',
    releaseDate: '1997-05-21',
  };
}

const airbag = song('itunes:song:1', 'Airbag');
const karma = song('itunes:song:2', 'Karma Police');
const paranoid = song('itunes:song:3', 'Paranoid Android');
const newbie = song('itunes:song:9', 'Let Down');

function likedLib() {
  const lib = emptyLibrary();
  for (const item of [airbag, karma, paranoid, newbie]) lib.items[item.id] = item;
  lib.lists.song.liked = [airbag.id, karma.id, paranoid.id];
  return lib;
}

describe('RateFlow keyboard focus', () => {
  afterEach(() => cleanup());

  it('moves focus onto a comparison and keeps it there after each answer', () => {
    render(
      <RateFlow
        item={newbie}
        lib={likedLib()}
        onDone={() => {}}
        onCancel={() => {}}
        preview={{ playing: '', toggle() {} }}
      />
    );
    const liked = screen.getByRole('button', { name: 'I liked it' });
    liked.focus();
    fireEvent.click(liked);

    const dialog = screen.getByRole('dialog');
    const picks = () => [...dialog.querySelectorAll('.versus__pick')];
    expect(document.activeElement).toBe(picks()[0]);
    expect(screen.getByText(/Question 1/)).toBeTruthy();

    const existing = picks()[1];
    existing.focus();
    fireEvent.click(existing);
    expect(screen.getByText(/Question 2/)).toBeTruthy();
    expect(document.activeElement).toBe(existing);
    expect(document.activeElement).not.toBe(document.body);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});
