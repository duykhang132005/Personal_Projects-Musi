// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useEffect, useRef, useState } from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import Menu from './Menu.jsx';
import RankedView from './RankedView.jsx';
import { emptyLibrary } from '../lib/library.js';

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

function rankedLib() {
  const lib = emptyLibrary();
  lib.items[song.id] = song;
  lib.lists.song.liked = [song.id];
  return lib;
}

function pointerCalls(spy) {
  return spy.mock.calls.filter((call) => call[0] === 'pointerdown').length;
}

describe('Menu focus, roles, and listeners', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('moves focus into the menu and marks actions as menuitems', async () => {
    render(
      <Menu label="More for Airbag">
        {(close) => (
          <>
            <button onClick={close}>Re-rank</button>
            <a href="https://music.apple.com/song/1" onClick={close}>Open in Apple Music (opens in new tab)</a>
          </>
        )}
      </Menu>
    );
    const trigger = screen.getByRole('button', { name: 'More for Airbag' });
    trigger.focus();
    fireEvent.click(trigger);

    const menu = await screen.findByRole('menu');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((el) => el.textContent)).toEqual([
      'Re-rank',
      'Open in Apple Music (opens in new tab)',
    ]);
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).toBe(items[0]);
  });

  it('moves focus between menuitems with ArrowUp, ArrowDown, Home, and End', async () => {
    render(
      <Menu label="More for Airbag">
        {(close) => (
          <>
            <button onClick={close}>Re-rank</button>
            <button onClick={close}>Open album</button>
            <button onClick={close}>Remove</button>
          </>
        )}
      </Menu>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More for Airbag' }));
    const items = screen.getAllByRole('menuitem');
    await waitFor(() => expect(document.activeElement).toBe(items[0]));

    fireEvent.keyDown(document.activeElement, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(document.activeElement, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(document.activeElement, { key: 'End' });
    expect(document.activeElement).toBe(items[2]);
  });

  it('restores focus to the trigger when Escape closes the menu', async () => {
    render(
      <Menu label="More for Airbag">
        {(close) => <button onClick={close}>Re-rank</button>}
      </Menu>
    );
    const trigger = screen.getByRole('button', { name: 'More for Airbag' });
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(trigger);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('does not rebind document listeners when the parent re-renders while open', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    function Harness({ tick }) {
      return (
        <Menu label="More">
          {(close) => <button onClick={close}>Item {tick}</button>}
        </Menu>
      );
    }
    const { rerender } = render(<Harness tick={1} />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('menuitem', { name: 'Item 1' })).toBeTruthy();
    const added = pointerCalls(add);
    const removed = pointerCalls(remove);
    expect(added).toBeGreaterThan(0);

    rerender(<Harness tick={2} />);
    rerender(<Harness tick={3} />);
    expect(screen.getByRole('menuitem', { name: 'Item 3' })).toBeTruthy();
    expect(pointerCalls(add)).toBe(added);
    expect(pointerCalls(remove)).toBe(removed);
  });

  it('returns focus to the trigger when a pointerdown outside closes the menu', async () => {
    render(
      <Menu label="More for Airbag">
        {(close) => <button onClick={close}>Re-rank</button>}
      </Menu>
    );
    const trigger = screen.getByRole('button', { name: 'More for Airbag' });
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('returns focus to the trigger when scrolling closes the menu', async () => {
    render(
      <Menu label="More for Airbag">
        {(close) => <button onClick={close}>Re-rank</button>}
      </Menu>
    );
    const trigger = screen.getByRole('button', { name: 'More for Airbag' });
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    document.activeElement.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.scroll(document.body);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('returns focus to the trigger when Remove is canceled and opens no dialog', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      document.activeElement?.blur();
      return false;
    });
    render(
      <Menu label="More for Airbag">
        {(close) => (
          <button onClick={() => { close(); window.confirm('Remove Airbag from your library?'); }}>Remove</button>
        )}
      </Menu>
    );
    const trigger = screen.getByRole('button', { name: 'More for Airbag' });
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(confirmSpy).toHaveBeenCalledWith('Remove Airbag from your library?');
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('does not steal focus when an action moves it into a dialog', async () => {
    render(
      <>
        <Menu label="More for Airbag">
          {(close) => (
            <button onClick={() => { close(); document.getElementById('rate-dialog').focus(); }}>Re-rank</button>
          )}
        </Menu>
        <div id="rate-dialog" role="dialog" tabIndex={-1} aria-label="Rating">How was it?</div>
      </>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More for Airbag' }));
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Re-rank' }));
    const dialog = screen.getByRole('dialog', { name: 'Rating' });
    expect(document.activeElement).toBe(dialog);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(dialog);
  });

  it('does not steal focus when a dialog opened by the action focuses itself', async () => {
    function RatingDialog() {
      const [open, setOpen] = useState(false);
      const ref = useRef(null);
      useEffect(() => {
        if (open) ref.current?.focus();
      }, [open]);
      return (
        <>
          <Menu label="More for Airbag">
            {(close) => (
              <button onClick={() => { close(); setOpen(true); }}>Re-rank</button>
            )}
          </Menu>
          {open && <div ref={ref} role="dialog" tabIndex={-1} aria-label="Rating">How was it?</div>}
        </>
      );
    }
    render(<RatingDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'More for Airbag' }));
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Re-rank' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rating' });
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(dialog);
  });

  it('returns focus after a confirm() sends it back into the menu and the menu unmounts', async () => {
    vi.spyOn(window, 'confirm').mockImplementation(() => {
      queueMicrotask(() => document.querySelector('[role="menuitem"]')?.focus());
      return false;
    });
    render(
      <Menu label="More for Airbag">
        {(close) => (
          <button onClick={() => { close(); window.confirm('Remove Airbag from your library?'); }}>Remove</button>
        )}
      </Menu>
    );
    const trigger = screen.getByRole('button', { name: 'More for Airbag' });
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('menu').contains(document.activeElement)).toBe(true));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});

describe('RankedView menu items', () => {
  afterEach(() => cleanup());

  it('opens ranked-row actions as menuitems and focuses them', async () => {
    render(
      <RankedView
        lib={rankedLib()}
        kind="song"
        setKind={() => {}}
        onRate={() => {}}
        onOpen={() => {}}
        onRerank={() => {}}
        onRemove={() => {}}
        preview={{ playing: '', toggle() {} }}
        goSearch={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'More for Airbag' }));
    const menu = await screen.findByRole('menu');
    expect(screen.getByRole('menuitem', { name: 'Re-rank' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Open in Apple Music (opens in new tab)' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Remove Airbag' })).toBeTruthy();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  });
});
