import { useEffect, useMemo, useState } from 'react';
import { getProvider } from '../data/providers/index.js';
import { bucketOf, albumStats, songScores } from '../lib/library.js';
import { BUCKET_META, bucketForScore } from '../lib/ranking.js';
import ItemCard from './ItemCard.jsx';
import KindToggle from './KindToggle.jsx';

function coarsePointer() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return !!window.matchMedia('(pointer: coarse)').matches;
}

export default function SearchView({ lib, kind, kindDir = 'fwd', setKind, onRate, onOpen, onAdd, onQueue, preview, revisiting = false }) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  // Bumping attempt re-runs the same term and kind after Retry.
  const [attempt, setAttempt] = useState(0);
  // Switching Songs/Albums drops the previous rows and error before paint.
  const [trackedKind, setTrackedKind] = useState(kind);
  if (trackedKind !== kind) {
    setTrackedKind(kind);
    setResults([]);
    setError('');
    setStatus(term.trim() ? 'loading' : 'idle');
  }
  const shown = results.filter((item) => item.kind === kind);
  const announceResults = status === 'done' && shown.length > 0;
  const resultLabel = shown.length === 1 ? '1 result' : `${shown.length} results`;
  let statusClass = 'muted';
  if (status === 'error') statusClass = 'error';
  else if (announceResults) statusClass = 'visually-hidden';
  // Score every ranked song once per library change instead of once per album result.
  const scores = useMemo(() => songScores(lib), [lib]);

  useEffect(() => {
    const q = term.trim();
    if (!q) {
      setResults([]);
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    const t = setTimeout(async () => {
      try {
        const items = await getProvider().search(q, kind);
        if (!cancelled) {
          setResults(items);
          setStatus('done');
        }
      } catch (e) {
        if (!cancelled) {
          setError(e.message);
          setStatus('error');
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [term, kind, attempt]);

  return (
    <section>
      <div className="searchbar">
        <input
          type="search"
          placeholder={kind === 'song' ? 'Search songs or artists' : 'Search albums or artists'}
          aria-label={kind === 'song' ? 'Search songs or artists' : 'Search albums or artists'}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          autoFocus={!revisiting && !coarsePointer()}
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <KindToggle kind={kind} onChange={setKind} />
      </div>
      <div key={kind} className={`slide-${kindDir}`}>
      <p role="status" aria-live="polite" className={statusClass}>
        {status === 'loading' && 'Searching...'}
        {status === 'error' && `Search failed: ${error}`}
        {status === 'done' && shown.length === 0 && 'No results.'}
        {announceResults && resultLabel}
      </p>
      {status === 'error' && (
        <p className="center">
          <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
        </p>
      )}
      {status === 'idle' && <p className="muted center pad">Find something you listened to and rate it.</p>}
      <ul className="list">
        {shown.map((item) => {
          const known = lib.items[item.id];
          const bucket = known ? bucketOf(lib, item.id) : null;
          const queued = lib.queue.includes(item.id);
          const isAlbum = item.kind === 'album';
          const stats = isAlbum && known ? albumStats(lib, item.id, scores) : null;
          return (
            <li key={item.id} className="enter">
              <ItemCard item={item} preview={preview} onOpen={isAlbum ? onOpen : undefined}>
                {stats?.average != null ? (
                  <>
                    <span className={`score score--sm score--${bucketForScore(stats.average)} ${stats.complete ? '' : 'score--partial'}`} aria-hidden="true">{stats.average.toFixed(1)}</span>
                    <span className="visually-hidden">{`Average ${stats.average.toFixed(1)}, ${stats.rated} of ${stats.total} songs rated`}</span>
                    <button className="btn" onClick={() => onOpen(item)} aria-label={`Open ${item.title}`}>Open</button>
                  </>
                ) : isAlbum ? (
                  <>
                    <button className="btn btn--primary" onClick={() => onOpen(item)} aria-label={`Rate songs on ${item.title}`}>Rate songs</button>
                    {!queued && !known && <button className="btn" onClick={() => onQueue(item)} title="Want to listen" aria-label={`Queue ${item.title}`}>+ Queue</button>}
                    {queued && <span className="chip">Queued</span>}
                  </>
                ) : bucket ? (
                  <span className={`chip chip--${bucket}`}>{BUCKET_META[bucket].short}</span>
                ) : (
                  <>
                    <button className="btn btn--primary" onClick={() => onRate(item)} aria-label={`Rate ${item.title}`}>Rate</button>
                    {!known && <button className="btn" onClick={() => onAdd(item)} title="Add to library, rate later" aria-label={`Add ${item.title} to library`}>Add</button>}
                    {!queued && !known && <button className="btn" onClick={() => onQueue(item)} title="Want to listen" aria-label={`Queue ${item.title}`}>+ Queue</button>}
                    {queued && <span className="chip">Queued</span>}
                  </>
                )}
              </ItemCard>
            </li>
          );
        })}
      </ul>
      </div>
      <p className="muted tiny center">Music data from the iTunes Search API.</p>
    </section>
  );
}
