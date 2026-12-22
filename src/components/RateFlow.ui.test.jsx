// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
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

function renderFlow(onDone = () => {}, onCancel = () => {}) {
  return render(
    <RateFlow
      item={newbie}
      lib={likedLib()}
      onDone={onDone}
      onCancel={onCancel}
      preview={{ playing: '', toggle() {} }}
    />
  );
}

describe('RateFlow dismiss', () => {
  afterEach(() => cleanup());

  it('closes on a backdrop tap only during the bucket step', () => {
    const onCancel = vi.fn();
    renderFlow(() => {}, onCancel);
    fireEvent.click(document.querySelector('.sheet'));
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    cleanup();
    onCancel.mockClear();
    renderFlow(() => {}, onCancel);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(screen.getByRole('heading', { name: 'Which is better?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('dialog'));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Which is better?' })).toBeTruthy();
  });

  it('still closes a comparison with Escape, the close button, and Cancel', () => {
    const onCancel = vi.fn();
    renderFlow(() => {}, onCancel);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Close rating' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel rating' }));
    expect(onCancel).toHaveBeenCalledTimes(3);
  });
});

describe('RateFlow change bucket', () => {
  afterEach(() => cleanup());

  it('returns to the bucket step and resets the comparison', () => {
    const onDone = vi.fn();
    const onCancel = vi.fn();
    renderFlow(onDone, onCancel);
    expect(screen.queryByRole('button', { name: 'Change bucket' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    const existing = screen.getByRole('dialog').querySelectorAll('.versus__pick')[1];
    fireEvent.click(existing);
    expect(screen.getByText(/Question 2/)).toBeTruthy();

    const change = screen.getByRole('button', { name: 'Change bucket' });
    expect(change.classList.contains('btn')).toBe(true);
    expect(change.classList.contains('btn--ghost')).toBe(true);
    expect(change.closest('.sheet__foot')).toBeTruthy();
    expect(change.disabled).toBe(false);
    change.focus();
    expect(document.activeElement).toBe(change);

    fireEvent.click(change);
    expect(onDone).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Change bucket' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'How was it?' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'I liked it' }));

    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(screen.getByText(/Question 1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change bucket' })).toBeTruthy();
  });
});

describe('RateFlow comparison previews', () => {
  afterEach(() => cleanup());

  it('lets either comparison song be previewed without nesting the control in a pick', () => {
    const previewable = {
      ...newbie,
      previewUrl: 'https://example.com/let-down.m4a',
    };
    const opponent = {
      ...karma,
      previewUrl: 'https://example.com/karma-police.m4a',
    };
    const lib = likedLib();
    lib.items[previewable.id] = previewable;
    lib.items[opponent.id] = opponent;
    const toggle = vi.fn();
    const onDone = vi.fn();
    render(
      <RateFlow
        item={previewable}
        lib={lib}
        onDone={onDone}
        onCancel={() => {}}
        preview={{ playing: '', toggle }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    const dialog = screen.getByRole('dialog');
    const picks = [...dialog.querySelectorAll('.versus__pick')];
    expect(picks).toHaveLength(2);
    expect(picks[0].querySelector('button')).toBeNull();
    expect(picks[1].querySelector('button')).toBeNull();

    const newPreview = screen.getByRole('button', { name: 'Play 30s preview of Let Down' });
    const oldPreview = screen.getByRole('button', { name: 'Play 30s preview of Karma Police' });
    expect(newPreview.closest('.versus__pick')).toBeNull();
    expect(oldPreview.closest('.versus__pick')).toBeNull();

    fireEvent.click(newPreview);
    fireEvent.click(oldPreview);
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(toggle).toHaveBeenNthCalledWith(1, previewable.previewUrl);
    expect(toggle).toHaveBeenNthCalledWith(2, opponent.previewUrl);
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Which is better?' })).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('hides comparison preview buttons when a song has no preview URL', () => {
    renderFlow();
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(screen.queryByRole('button', { name: /preview of/i })).toBeNull();
  });
});
