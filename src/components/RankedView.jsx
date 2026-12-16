import { useMemo } from 'react';
import { rankedList, unrankedItems, songScores } from '../lib/library.js';
import { BUCKET_META } from '../lib/ranking.js';
import Menu from './Menu.jsx';
import ItemCard from './ItemCard.jsx';
import KindToggle from './KindToggle.jsx';

export default function RankedView({ lib, kind, kindDir = 'fwd', leaving = new Set(), setKind, onRate, onOpen, onRerank, onRemove, preview, goSearch }) {
  const scores = useMemo(() => songScores(lib), [lib]);
  const ranked = useMemo(() => rankedList(lib, kind, scores), [lib, kind, scores]);
  const unranked = useMemo(() => unrankedItems(lib, kind, scores), [lib, kind, scores]);
  const noun = kind === 'song' ? 'songs' : 'albums';

  return (
    <section>
      <div className="row between">
        <h2 className="h">My {noun}</h2>
        <KindToggle kind={kind} onChange={setKind} />
      </div>

      <div key={kind} className={`slide-${kindDir}`}>
      {unranked.length > 0 && (
        <>
          <h3 className="sub">Not rated yet</h3>
          <ul className="list">
            {unranked.map((item) => (
              <li key={item.id} className={`ranked__row ${leaving.has(item.id) ? 'leave' : 'enter'}`}>
                {/* Empty rank column keeps unrated cards the same width as ranked ones. */}
                <span className="ranked__rank" aria-hidden="true" />
                <ItemCard item={item} preview={preview} onOpen={kind === 'album' ? onOpen : undefined}>
                  <button className="btn btn--primary" onClick={() => onRate(item)} aria-label={kind === 'album' ? `Rate songs on ${item.title}` : `Rate ${item.title}`}>{kind === 'album' ? 'Rate songs' : 'Rate'}</button>
                  <button className="btn btn--ghost" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.title}`}>✕</button>
                </ItemCard>
              </li>
            ))}
          </ul>
        </>
      )}

      {unranked.length > 0 && ranked.length > 0 && <h3 className="sub sub--divider">Ranked</h3>}
      {ranked.length === 0 ? (
        <div className="empty">
          <p>No rated {noun} yet.</p>
          <button className="btn btn--primary" onClick={goSearch}>Find {noun} to rate</button>
        </div>
      ) : (
        <ol className="list ranked">
          {ranked.map(({ item, bucket, rank, score, stats }) => (
            <li key={item.id} className={`ranked__row ${leaving.has(item.id) ? 'leave' : 'enter'}`}>
              <span className="ranked__rank">{rank}</span>
              <ItemCard item={item} preview={preview} onOpen={kind === 'album' ? onOpen : undefined}>
                {stats ? (
                  <span className="score-wrap" title={`Average of ${stats.rated} rated of ${stats.total} songs`}>
                    <span className={`score score--${bucket} ${stats.complete ? '' : 'score--partial'}`} aria-hidden="true">{score.toFixed(1)}</span>
                    <span className="score-wrap__sub" aria-hidden="true">{stats.rated}/{stats.total}</span>
                    <span className="visually-hidden">{`Average ${score.toFixed(1)}, ${stats.rated} of ${stats.total} songs rated`}</span>
                  </span>
                ) : (
                  <span className={`score score--${bucket}`} title={BUCKET_META[bucket].label}>
                    <span aria-hidden="true">{score.toFixed(1)}</span>
                    <span className="visually-hidden">{`Score ${score.toFixed(1)}, ${BUCKET_META[bucket].label}`}</span>
                  </span>
                )}
                <Menu label={`More for ${item.title}`}>
                  {(close) => (
                    <>
                      {kind === 'album' ? (
                        <button role="menuitem" onClick={() => { close(); onOpen(item); }}>Open album</button>
                      ) : (
                        <button role="menuitem" onClick={() => { close(); onRerank(item); }}>Re-rank</button>
                      )}
                      {item.externalUrl && (
                        <a role="menuitem" href={item.externalUrl} target="_blank" rel="noreferrer" onClick={close}>Open in Apple Music (opens in new tab)</a>
                      )}
                      <button role="menuitem" className="danger" onClick={() => { close(); onRemove(item.id); }} aria-label={`Remove ${item.title}`}>Remove</button>
                    </>
                  )}
                </Menu>
              </ItemCard>
            </li>
          ))}
        </ol>
      )}
      </div>
    </section>
  );
}
