import { useEffect, useRef, useState, useCallback } from 'react';

// One shared audio element so only one 30s preview plays at a time.
export function usePreview() {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState('');
  // Bumps on every play, pause, or stop so a stale play() cannot overwrite a newer one.
  const requestRef = useRef(0);
  // play() request that should honor an external pause. Own pause, stop, and
  // track changes bump requestRef first, so the pause they cause is ignored.
  const armedRef = useRef(0);

  useEffect(() => {
    const a = new Audio();
    a.addEventListener('ended', () => setPlaying(''));
    // A stream error does not reject play(). Clear the button and ignore that request.
    a.addEventListener('error', () => {
      requestRef.current += 1;
      setPlaying('');
    });
    // Headphone, lock screen, or another tab can pause without toggle().
    // Bump the token so a late play() cannot mark the preview as playing.
    a.addEventListener('pause', () => {
      // End of clip also pauses; `ended` clears that. A pause we already
      // counted (or a src swap) no longer matches the armed request.
      if (a.ended || requestRef.current !== armedRef.current) return;
      requestRef.current += 1;
      setPlaying('');
    });
    audioRef.current = a;
    return () => {
      requestRef.current += 1;
      a.pause();
      a.removeAttribute('src');
      a.load();
    };
  }, []);

  const toggle = useCallback((url) => {
    const a = audioRef.current;
    if (!a || !url) return;
    if (playing === url) {
      requestRef.current += 1;
      a.pause();
      setPlaying('');
      return;
    }
    const request = ++requestRef.current;
    // Assigning src pauses the previous clip. Arm the new request after that
    // so the pause does not clear state or cancel this play().
    a.src = url;
    armedRef.current = request;
    a.play().then(() => {
      if (requestRef.current !== request) return;
      setPlaying(url);
    }).catch(() => {
      // An aborted play() of track A rejects after track B has started. Ignore it.
      if (requestRef.current !== request) return;
      setPlaying('');
    });
  }, [playing]);

  const stop = useCallback(() => {
    requestRef.current += 1;
    audioRef.current?.pause();
    setPlaying('');
  }, []);

  return { playing, toggle, stop };
}
