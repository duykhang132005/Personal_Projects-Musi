// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { usePreview } from './usePreview.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('usePreview request token', () => {
  let plays;

  beforeEach(() => {
    plays = [];
    globalThis.Audio = class {
      constructor() {
        this._src = '';
        this.paused = true;
        this.ended = false;
        this.listeners = {};
        this.removed = [];
        this.loads = 0;
      }
      get src() {
        return this._src;
      }
      // Changing src while audio is playing pauses it, same as the browser.
      set src(value) {
        const wasPlaying = this.paused === false;
        this._src = value;
        this.paused = true;
        this.ended = false;
        if (wasPlaying) this.emit('pause');
      }
      addEventListener(type, fn) {
        (this.listeners[type] ||= []).push(fn);
      }
      emit(type) {
        for (const fn of this.listeners[type] || []) fn(new Event(type));
      }
      pause() {
        if (this.paused) return;
        this.paused = true;
        this.emit('pause');
      }
      play() {
        this.paused = false;
        this.ended = false;
        const pending = deferred();
        plays.push({ src: this.src, audio: this, ...pending });
        return pending.promise;
      }
      removeAttribute(name) {
        this.removed.push(name);
        if (name === 'src') this._src = '';
      }
      load() {
        this.loads += 1;
      }
    };
  });

  afterEach(() => {
    cleanup();
    delete globalThis.Audio;
  });

  it('keeps track B playing when an aborted track A play() rejects later', async () => {
    const { result } = renderHook(() => usePreview());
    act(() => {
      result.current.toggle('https://audio.example/a.m4a');
      result.current.toggle('https://audio.example/b.m4a');
    });
    expect(plays.map((p) => p.src)).toEqual([
      'https://audio.example/a.m4a',
      'https://audio.example/b.m4a',
    ]);

    await act(async () => {
      plays[1].resolve();
      await plays[1].promise;
    });
    expect(result.current.playing).toBe('https://audio.example/b.m4a');

    await act(async () => {
      plays[0].reject(new DOMException('The play() request was interrupted', 'AbortError'));
      await plays[0].promise.catch(() => {});
    });
    expect(result.current.playing).toBe('https://audio.example/b.m4a');
  });

  it('still clears playing when the latest play() rejects', async () => {
    const { result } = renderHook(() => usePreview());
    act(() => {
      result.current.toggle('https://audio.example/a.m4a');
    });
    await act(async () => {
      plays[0].reject(new Error('NotAllowedError'));
      await plays[0].promise.catch(() => {});
    });
    expect(result.current.playing).toBe('');
  });

  it('clears playing when the stream errors and ignores that play() resolving later', async () => {
    const { result } = renderHook(() => usePreview());
    const url = 'https://audio.example/a.m4a';
    act(() => {
      result.current.toggle(url);
    });
    act(() => {
      plays[0].audio.emit('error');
    });
    expect(result.current.playing).toBe('');

    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });
    expect(result.current.playing).toBe('');
  });

  it('clears a preview that is already playing when the audio errors', async () => {
    const { result } = renderHook(() => usePreview());
    const url = 'https://audio.example/a.m4a';
    act(() => {
      result.current.toggle(url);
    });
    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });
    expect(result.current.playing).toBe(url);
    act(() => {
      plays[0].audio.emit('error');
    });
    expect(result.current.playing).toBe('');
  });

  it('ignores a play() that resolves after stop', async () => {
    const { result } = renderHook(() => usePreview());
    act(() => {
      result.current.toggle('https://audio.example/a.m4a');
      result.current.stop();
    });
    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });
    expect(result.current.playing).toBe('');
  });

  it('clears playing on an external pause so the next tap plays again', async () => {
    const { result } = renderHook(() => usePreview());
    const url = 'https://audio.example/a.m4a';
    act(() => {
      result.current.toggle(url);
    });
    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });
    expect(result.current.playing).toBe(url);

    act(() => {
      plays[0].audio.emit('pause');
    });
    expect(result.current.playing).toBe('');

    act(() => {
      result.current.toggle(url);
    });
    expect(plays.map((p) => p.src)).toEqual([url, url]);

    await act(async () => {
      plays[1].resolve();
      await plays[1].promise;
    });
    expect(result.current.playing).toBe(url);
  });

  it('ignores a play() that resolves after an external pause', async () => {
    const { result } = renderHook(() => usePreview());
    const url = 'https://audio.example/a.m4a';
    act(() => {
      result.current.toggle(url);
    });
    act(() => {
      plays[0].audio.emit('pause');
    });
    expect(result.current.playing).toBe('');

    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });
    expect(result.current.playing).toBe('');
  });

  it('still settles on the new track when switching pauses the previous one', async () => {
    const { result } = renderHook(() => usePreview());
    const first = 'https://audio.example/a.m4a';
    const second = 'https://audio.example/b.m4a';
    act(() => {
      result.current.toggle(first);
    });
    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });
    expect(result.current.playing).toBe(first);

    act(() => {
      result.current.toggle(second);
    });
    expect(result.current.playing).toBe(first);

    await act(async () => {
      plays[1].resolve();
      await plays[1].promise;
    });
    expect(result.current.playing).toBe(second);
  });

  it('clears playing from the play button without dropping the next play', async () => {
    const { result } = renderHook(() => usePreview());
    const url = 'https://audio.example/a.m4a';
    act(() => {
      result.current.toggle(url);
    });
    await act(async () => {
      plays[0].resolve();
      await plays[0].promise;
    });

    act(() => {
      result.current.toggle(url);
    });
    expect(result.current.playing).toBe('');
    expect(plays[0].audio.paused).toBe(true);

    act(() => {
      result.current.toggle(url);
    });
    expect(plays.map((p) => p.src)).toEqual([url, url]);
    await act(async () => {
      plays[1].resolve();
      await plays[1].promise;
    });
    expect(result.current.playing).toBe(url);
  });

  it('releases the audio source on cleanup', () => {
    const { result, unmount } = renderHook(() => usePreview());
    const url = 'https://audio.example/a.m4a';
    act(() => {
      result.current.toggle(url);
    });
    const audio = plays[0].audio;
    expect(audio.src).toBe(url);

    unmount();
    expect(audio.removed).toEqual(['src']);
    expect(audio.src).toBe('');
    expect(audio.loads).toBe(1);
  });
});
