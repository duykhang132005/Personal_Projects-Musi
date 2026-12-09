import { useRef, useState, useCallback, useEffect } from 'react';

const SPEED = 40; // px per second
const PAUSE = 0.9; // seconds held at each end
const OVERFLOW_MIN = 1; // px; ignore subpixel noise

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function overflowPx(el) {
  if (!el) return 0;
  return el.scrollWidth - el.clientWidth;
}

/**
 * Single-line text with ellipsis. When it actually overflows, hovering (desktop),
 * tapping (touch), or keyboard focus scrolls it back and forth to reveal the full text.
 */
export default function MarqueeText({ text, className = '', focusable = true }) {
  const outer = useRef(null);
  const inner = useRef(null);
  const [anim, setAnim] = useState(null);
  const [overflowing, setOverflowing] = useState(false);
  const animRef = useRef(null);
  // A tap focuses this span before pointerup. Starting on that focus makes
  // pointerup see the marquee running and stop it, so the first tap does nothing.
  const fromPointer = useRef(false);

  const start = useCallback(() => {
    const o = outer.current;
    if (!o || reducedMotion()) return;
    const overflow = overflowPx(o);
    if (overflow <= OVERFLOW_MIN) return;
    const shift = overflow + 4;
    const travel = shift / SPEED;
    const total = (travel + PAUSE) * 2; // there and back, pausing at each end
    const p = PAUSE / total;
    const t = travel / total;
    setAnim(true);
    // Web Animations API so the pause offsets can depend on the measured length.
    requestAnimationFrame(() => {
      const el = inner.current;
      if (!el) return;
      animRef.current?.cancel();
      animRef.current = el.animate(
        [
          { transform: 'translateX(0)', offset: 0 },
          { transform: 'translateX(0)', offset: p / 2 },
          { transform: `translateX(-${shift}px)`, offset: p / 2 + t },
          { transform: `translateX(-${shift}px)`, offset: p * 1.5 + t },
          { transform: 'translateX(0)', offset: Math.min(1, p * 1.5 + t * 2) },
          { transform: 'translateX(0)', offset: 1 },
        ],
        { duration: total * 1000, iterations: Infinity, easing: 'linear' }
      );
    });
  }, []);
  const stop = useCallback(() => {
    animRef.current?.cancel();
    animRef.current = null;
    setAnim(null);
  }, []);
  useEffect(() => () => animRef.current?.cancel(), []);

  useEffect(() => {
    const o = outer.current;
    if (!o) return undefined;
    const update = () => setOverflowing(overflowPx(o) > OVERFLOW_MIN);
    update();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(o);
    return () => ro.disconnect();
  }, [text]);

  const toggle = (e) => {
    if (e.pointerType === 'mouse') return;
    anim ? stop() : start();
  };

  const onPointerDown = () => {
    fromPointer.current = true;
  };
  const onFocus = () => {
    if (fromPointer.current) {
      fromPointer.current = false;
      return;
    }
    start();
  };
  const onPointerUp = (e) => {
    toggle(e);
    // Focus from this tap already ran, or the tap never focused the span.
    // Clear the flag so a later keyboard focus still starts the marquee.
    fromPointer.current = false;
  };

  return (
    <span
      ref={outer}
      className={`mq ${anim ? 'mq--on' : ''} ${className}`}
      title={overflowing ? text : undefined}
      tabIndex={focusable ? 0 : undefined}
      onPointerEnter={(e) => e.pointerType === 'mouse' && start()}
      onPointerLeave={(e) => e.pointerType === 'mouse' && stop()}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        fromPointer.current = false;
      }}
      onFocus={onFocus}
      onBlur={stop}
    >
      <span ref={inner} className="mq__inner">{text}</span>
    </span>
  );
}
