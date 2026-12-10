import { useRef, useState } from 'react';
import { exportLibrary, importLibrary, emptyLibrary, rankedList, songScores } from '../lib/library.js';
import { clearCache } from '../data/cache.js';

export default function DataView({ lib, setLib }) {
  const fileRef = useRef(null);
  const [msg, setMsg] = useState('');
  const [msgKind, setMsgKind] = useState('ok');
  const notice = (text, kind = 'ok') => {
    setMsg(text);
    setMsgKind(kind);
  };
  const scores = songScores(lib);
  const counts = {
    songs: rankedList(lib, 'song', scores).length,
    albums: rankedList(lib, 'album', scores).length,
    queue: lib.queue.length,
  };

  function doExport() {
    const blob = new Blob([exportLibrary(lib)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    a.href = url;
    a.download = `musi-library-${now.getFullYear()}-${month}-${day}.json`;
    a.click();
    // Revoke on a later turn so Firefox and Safari can start the download.
    setTimeout(() => URL.revokeObjectURL(url), 0);
    notice('Exported.');
  }

  async function doImport(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const next = importLibrary(await file.text());
      if (!confirm('Replace your current library with this file?')) return;
      setLib(next);
      notice('Imported.');
    } catch (err) {
      if (err instanceof SyntaxError) {
        notice("That file isn't a Musi library export.", 'error');
        return;
      }
      notice(`Import failed: ${err.message}`, 'error');
    }
  }

  function doReset() {
    if (confirm('Delete your whole library? Export first if you want a backup.')) {
      setLib(emptyLibrary());
      notice('Library cleared.');
    }
  }

  return (
    <section>
      <h2 className="h">Your data</h2>
      <p className="muted">
        {counts.songs} rated songs, {counts.albums} rated albums, {counts.queue} in queue. Everything is stored in this
        browser only.
      </p>
      <div className="stack">
        <button className="btn btn--primary" onClick={doExport}>Export JSON</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={doImport} />
        <button className="btn" onClick={() => { clearCache(); notice('Search cache cleared.'); }}>Clear search cache</button>
        <button className="btn btn--danger" onClick={doReset}>Delete library</button>
      </div>
      <p role="status" aria-live="polite" className={msgKind === 'error' ? 'error' : 'muted'}>{msg}</p>
      <p className="muted tiny">
        Apple Music library sync is planned via MusicKit (needs an Apple Developer account). See README.
      </p>
    </section>
  );
}
