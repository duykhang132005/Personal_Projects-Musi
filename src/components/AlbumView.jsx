import { useEffect, useMemo, useRef, useState } from 'react';
import { useEscape, useDialogFocus } from '../lib/escapeStack.js';
import { getAlbumPrefetcher } from '../lib/albumPrefetch.js';
import { songScores } from '../lib/library.js';
import { bucketForScore } from '../lib/ranking.js';
import MarqueeText from './MarqueeText.jsx';

/** Album detail sheet: tracklist with per-song scores; the album score is the average of rated songs. */
export default function AlbumView({ album, lib, onClose, onRate, onTracks, preview }) {
  const [data, setData] = useState({ status: 'loading', album, tracks: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData((d) => (d.status === 'loading' && !d.error ? d : { ...d, status: 'loading', error: undefined }));
    // Shared with the background prefetch, so an in-flight load is reused, not repeated.
    getAlbumPrefetcher()
      .load(album.id, { urgent: true })
      .then((r) => {
        if (cancelled) return;
        const full = { ...album, ...(r.album || {}) };
        setData({ status: 'done', album: full, tracks: r.tracks });
        onTracks?.(full, r.tracks);
      })
      .catch((e) => !cancelled && setData((d) => ({ ...d, status: 'error', error: e.message })));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album.id, attempt]);

  const a = data.album;
  const scores = useMemo(() => songScores(lib), [lib]);
  const rated = data.tracks.filter((t) => typeof scores[t.id] === 'number');
  const total = data.tracks.length;
  const avg = rated.length ? Math.round((rated.reduce((s, t) => s + scores[t.id], 0) / rated.length) * 10) / 10 : null;
  const multiDisc = data.tracks.some((t) => t.discNumber > 1);
  const trackIds = data.tracks.map((t) => t.id);
  const sheetRef = useRef(null);
  useEscape(onClose);
  useDialogFocus(sheetRef);

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={a.title} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet sheet--album step-in" ref={sheetRef} tabIndex={-1}>
        <button className="sheet__close" onClick={onClose} aria-label={`Close ${a.title || 'album'}`}>×</button>
        <header className="album__head">
          <div className="album__art">{a.artworkUrl ? <img src={a.artworkUrl} alt="" /> : null}</div>
          <div className="album__meta">
            <MarqueeText className="album__title" text={a.title} />
            <MarqueeText className="item__sub" text={[a.artist, a.releaseDate ? a.releaseDate.slice(0, 4) : ''].filter(Boolean).join(' · ')} />
            {avg !== null && (
              <div className="row album__score">
                <span className={`score score--${bucketForScore(avg)} ${rated.length < total ? 'score--partial' : ''}`}>{avg.toFixed(1)}</span>
                <span className="muted tiny">{rated.length < total ? 'Partial average' : 'All songs rated'}</span>
              </div>
            )}
          </div>
        </header>

        {data.status === 'done' && total > 0 && (
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuenow={rated.length} aria-valuemax={total} aria-label={`Rated ${rated.length} of ${total} songs`}>
            <div className="progress__label muted tiny">Rated {rated.length} of {total} songs</div>
            <div className="progress__bar"><span style={{ transform: `scaleX(${rated.length / total})` }} /></div>
          </div>
        )}
        <p role="status" aria-live="polite" className={data.status === 'error' ? 'error' : 'muted center'}>
          {data.status === 'loading' && 'Loading tracks...'}
          {data.status === 'error' && `Could not load tracks: ${data.error}`}
        </p>
        {data.status === 'error' && (
          <p className="center">
            <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </p>
        )}
        {data.status === 'done' && total === 0 && <p className="muted">No tracks found for this album.</p>}

        <ol className="tracks">
          {data.tracks.map((t) => {
            const score = scores[t.id];
            const playing = t.previewUrl && preview?.playing === t.previewUrl;
            return (
              <li key={t.id} className="track enter">
                <span className="track__no">{multiDisc ? `${t.discNumber}.` : ''}{t.trackNumber || ''}</span>
                {t.previewUrl ? (
                  <button className="track__play" aria-label={playing ? `Pause preview of ${t.title}` : `Play 30s preview of ${t.title}`} onClick={() => preview.toggle(t.previewUrl)}>
                    {playing ? '❚❚' : '▶'}
                  </button>
                ) : (
                  <span className="track__play track__play--off" />
                )}
                <div className="track__meta">
                  <MarqueeText className="item__title" text={t.title} />
                  {t.artist !== a.artist && <MarqueeText className="item__sub" text={t.artist} />}
                </div>
                <div className="item__actions">
                  {typeof score === 'number' ? (
                    <button
                      className={`score score--${bucketForScore(score)} score--btn`}
                      title="Re-rank"
                      aria-label={`Re-rank ${t.title}, currently ${score.toFixed(1)}`}
                      onClick={() => onRate(t, a, trackIds)}
                    >
                      {score.toFixed(1)}
                    </button>
                  ) : (
                    <button className="btn btn--primary" onClick={() => onRate(t, a, trackIds)} aria-label={`Rate ${t.title}`}>Rate</button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {a.externalUrl && (
          <p className="center tiny"><a href={a.externalUrl} target="_blank" rel="noreferrer">Open in Apple Music (opens in new tab)</a></p>
        )}
      </div>
    </div>
  );
}
