// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import MarqueeText from './MarqueeText.jsx';

const LONG = 'A long song title that overflows';

function box(scrollWidth, clientWidth) {
  const prev = {
    scroll: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth'),
    client: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
  };
  Object.defineProperty(Element.prototype, 'scrollWidth', {
    configurable: true,
    get() {
      return scrollWidth;
    },
  });
  Object.defineProperty(Element.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return clientWidth;
    },
  });
  return () => {
    Object.defineProperty(Element.prototype, 'scrollWidth', prev.scroll);
    Object.defineProperty(Element.prototype, 'clientWidth', prev.client);
  };
}

function marquee(props = {}) {
  const { container } = render(<MarqueeText text={LONG} {...props} />);
  return container.querySelector('.mq');
}

describe('MarqueeText', () => {
  let restoreBox;
  let originalMatchMedia;
  let originalAnimate;

  beforeEach(() => {
    originalMatchMedia = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    });
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      cb();
      return 1;
    });
    originalAnimate = Element.prototype.animate;
    Element.prototype.animate = () => ({ cancel() {} });
    restoreBox = box(240, 80);
  });

  afterEach(() => {
    cleanup();
    restoreBox?.();
    window.matchMedia = originalMatchMedia;
    if (originalAnimate) Element.prototype.animate = originalAnimate;
    else delete Element.prototype.animate;
    vi.unstubAllGlobals();
  });

  it('starts on the first tap and stops on the second', () => {
    const el = marquee();

    fireEvent.pointerDown(el, { pointerType: 'touch' });
    fireEvent.focus(el);
    expect(el.classList.contains('mq--on')).toBe(false);

    fireEvent.pointerUp(el, { pointerType: 'touch' });
    expect(el.classList.contains('mq--on')).toBe(true);

    fireEvent.pointerDown(el, { pointerType: 'touch' });
    fireEvent.pointerUp(el, { pointerType: 'touch' });
    expect(el.classList.contains('mq--on')).toBe(false);
  });

  it('starts on keyboard focus, including after a tap', () => {
    const el = marquee();

    fireEvent.focus(el);
    expect(el.classList.contains('mq--on')).toBe(true);
    fireEvent.blur(el);
    expect(el.classList.contains('mq--on')).toBe(false);

    fireEvent.pointerDown(el, { pointerType: 'touch' });
    fireEvent.focus(el);
    fireEvent.pointerUp(el, { pointerType: 'touch' });
    fireEvent.pointerDown(el, { pointerType: 'touch' });
    fireEvent.pointerUp(el, { pointerType: 'touch' });
    fireEvent.blur(el);

    fireEvent.focus(el);
    expect(el.classList.contains('mq--on')).toBe(true);
  });

  it('still toggles a non-focusable title from a tap', () => {
    const el = marquee({ focusable: false });
    expect(el.hasAttribute('tabindex')).toBe(false);

    fireEvent.pointerDown(el, { pointerType: 'touch' });
    fireEvent.pointerUp(el, { pointerType: 'touch' });
    expect(el.classList.contains('mq--on')).toBe(true);
  });

  it('starts on mouse hover and does not stop on the click', () => {
    const el = marquee();

    fireEvent.pointerEnter(el, { pointerType: 'mouse' });
    expect(el.classList.contains('mq--on')).toBe(true);

    fireEvent.pointerDown(el, { pointerType: 'mouse' });
    fireEvent.focus(el);
    fireEvent.pointerUp(el, { pointerType: 'mouse' });
    expect(el.classList.contains('mq--on')).toBe(true);

    fireEvent.pointerLeave(el, { pointerType: 'mouse' });
    expect(el.classList.contains('mq--on')).toBe(false);
  });

  it('sets the title attribute only when the text overflows', () => {
    restoreBox();
    restoreBox = box(80, 80);
    const fit = marquee({ text: 'Short' });
    expect(fit.hasAttribute('title')).toBe(false);
    expect(fit.textContent).toBe('Short');

    cleanup();
    restoreBox();
    restoreBox = box(240, 80);
    const cut = marquee();
    expect(cut.getAttribute('title')).toBe(LONG);
  });
});
