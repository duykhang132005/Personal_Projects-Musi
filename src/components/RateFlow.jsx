import { useLayoutEffect, useRef, useState } from 'react';
import { useEscape, useDialogFocus } from '../lib/escapeStack.js';
import { BUCKETS, BUCKET_META, startComparison, currentOpponent, answer, finish, maxComparisons } from '../lib/ranking.js';
import ItemCard from './ItemCard.jsx';

/**
 * Modal flow: pick a bucket, then answer "which is better?" until the item is placed.
 * onDone(kind, bucket, orderedIds) persists the result.
 */
export default function RateFlow({ item, lib, onDone, onCancel, preview }) {
  const [bucket, setBucket] = useState(null);
  const [state, setState] = useState(null);

  function pick(b) {
    const s = startComparison(lib.lists[item.kind][b], item.id);
    setBucket(b);
    if (s.done) onDone(item.kind, b, finish(s));
    else setState(s);
  }

  function choose(choice) {
    const next = answer(state, choice);
    if (next.done) onDone(item.kind, bucket, finish(next));
    else setState(next);
  }

  function changeBucket() {
    setBucket(null);
    setState(null);
  }

  const opponent = state ? lib.items[currentOpponent(state)] : null;

  function previewButton(song) {
    if (!preview || !song?.previewUrl) return null;
    const playing = preview.playing === song.previewUrl;
    return (
      <button
        type="button"
        className="btn versus__preview"
        aria-label={playing ? `Pause preview of ${song.title}` : `Play 30s preview of ${song.title}`}
        onClick={() => preview.toggle(song.previewUrl)}
      >
        {playing ? 'Pause' : 'Preview'}
      </button>
    );
  }
  const sheetRef = useRef(null);
  const sawComparison = useRef(false);
  useEscape(onCancel);
  useDialogFocus(sheetRef);
  // The comparison block stays mounted across answers. If a step change still leaves
  // focus on the page (the bucket buttons unmount into the first question), move it
  // onto a pick so keyboard users can continue without tabbing back in.
  useLayoutEffect(() => {
    if (!state || !opponent) return;
    const root = sheetRef.current;
    if (!root) return;
    const active = document.activeElement;
    if (active && active !== root && root.contains(active)) return;
    const pick = root.querySelector('.versus__pick');
    (pick || root).focus({ preventScroll: true });
  }, [state, opponent]);
  // Change bucket unmounts the comparison controls and drops keyboard focus.
  // Move it onto a bucket choice so the next step is reachable from the keyboard.
  useLayoutEffect(() => {
    if (state) {
      sawComparison.current = true;
      return;
    }
    if (!sawComparison.current) return;
    sawComparison.current = false;
    const root = sheetRef.current;
    if (!root) return;
    const active = document.activeElement;
    if (active && active !== root && root.contains(active)) return;
    const choice = root.querySelector('.bucket');
    (choice || root).focus({ preventScroll: true });
  }, [state]);

  // A backdrop tap cancels only on the bucket step. Escape, the close button,
  // and Cancel still leave at every step.
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="rateflow-title" onClick={(e) => e.target === e.currentTarget && !state && onCancel()}>
      <div className="sheet" ref={sheetRef} tabIndex={-1}>
        <button className="sheet__close" onClick={onCancel} aria-label="Close rating">×</button>
        {!state && (
          <div key="bucket" className="step-in">
            <h2 id="rateflow-title">How was it?</h2>
            <ItemCard item={item} preview={preview} />
            <div className="buckets">
              {BUCKETS.map((b) => (
                <button key={b} className={`bucket bucket--${b}`} onClick={() => pick(b)}>
                  <span className="bucket__dot" />
                  {BUCKET_META[b].label}
                </button>
              ))}
            </div>
            <button className="btn btn--ghost sheet__cancel" onClick={onCancel} aria-label="Cancel rating">Cancel</button>
          </div>
        )}
        {state && opponent && (
          <div key="compare" className="step-in">
            <h2 id="rateflow-title">Which is better?</h2>
            <p className="muted tiny">
              Question {state.steps + 1} of at most {state.steps + maxComparisons(state.hi - state.lo)}
            </p>
            <div className="versus">
              <div className="versus__choice">
                <button className="versus__pick" onClick={() => choose('new')}>
                  <ItemCard item={item} compact />
                </button>
                {previewButton(item)}
              </div>
              <div className="versus__or">or</div>
              <div className="versus__choice">
                <button className="versus__pick" onClick={() => choose('existing')}>
                  <ItemCard item={opponent} compact />
                </button>
                {previewButton(opponent)}
              </div>
            </div>
            <div className="sheet__foot">
              <button className="btn" onClick={() => choose('tie')}>Too close to call</button>
              {bucket && (
                <button className="btn btn--ghost" onClick={changeBucket}>Change bucket</button>
              )}
              <button className="btn btn--ghost" onClick={onCancel} aria-label="Cancel rating">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
