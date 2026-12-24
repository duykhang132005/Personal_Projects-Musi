import { describe, it, expect, afterEach } from 'vitest';
import {
  emptyLibrary, addItem, setBucketOrder, rankedList, bucketOf, removeItem,
  addToQueue, removeFromQueue, unrankedItems, exportLibrary, importLibrary, loadLibrary, saveLibrary,
  STORAGE_KEY, CORRUPT_BACKUP_KEY, CORRUPT_BACKUP_LATEST_KEY, LIBRARY_BACKUP_NOTICE, LIBRARY_UNREADABLE_NOTICE,
  libraryLoadNotice, dismissLibraryLoadNotice, corruptLibraryBackup,
} from './library.js';

const song = (n) => ({ id: `itunes:song:${n}`, provider: 'itunes', kind: 'song', title: `S${n}`, artist: 'A', album: '', artworkUrl: '', previewUrl: '', externalUrl: '', releaseDate: '' });

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

describe('library model', () => {
  afterEach(() => {
    dismissLibraryLoadNotice();
  });

  it('adds, ranks, and scores items', () => {
    let lib = emptyLibrary();
    for (const n of [1, 2, 3]) lib = addItem(lib, song(n));
    expect(unrankedItems(lib, 'song')).toHaveLength(3);
    lib = setBucketOrder(lib, 'song', 'liked', ['itunes:song:2', 'itunes:song:1']);
    lib = setBucketOrder(lib, 'song', 'disliked', ['itunes:song:3']);
    const ranked = rankedList(lib, 'song');
    expect(ranked.map((r) => [r.item.title, r.score, r.rank])).toEqual([
      ['S2', 10, 1], ['S1', 6.7, 2], ['S3', 3.3, 3],
    ]);
    expect(bucketOf(lib, 'itunes:song:3')).toBe('disliked');
  });

  it('moves an item between buckets without duplicating it', () => {
    let lib = addItem(emptyLibrary(), song(1));
    lib = setBucketOrder(lib, 'song', 'liked', ['itunes:song:1']);
    lib = setBucketOrder(lib, 'song', 'fine', ['itunes:song:1']);
    expect(lib.lists.song.liked).toEqual([]);
    expect(lib.lists.song.fine).toEqual(['itunes:song:1']);
  });

  it('removes only the newly placed ids from other buckets and the queue', () => {
    let lib = emptyLibrary();
    for (const n of [1, 2, 3, 4, 5]) lib = addItem(lib, song(n));
    lib = addToQueue(lib, song(4));
    lib = setBucketOrder(lib, 'song', 'liked', ['itunes:song:1', 'itunes:song:2', 'itunes:song:5']);
    lib = setBucketOrder(lib, 'song', 'disliked', ['itunes:song:3']);
    const order = ['itunes:song:3', 'itunes:song:4'];
    lib = setBucketOrder(lib, 'song', 'fine', order);
    order.push('itunes:song:1');
    expect(lib.lists.song).toEqual({
      liked: ['itunes:song:1', 'itunes:song:2', 'itunes:song:5'],
      fine: ['itunes:song:3', 'itunes:song:4'],
      disliked: [],
    });
    expect(lib.queue).toEqual([]);
    expect(lib.lists.album).toEqual(emptyLibrary().lists.album);
  });

  it('removes an item from buckets and the library', () => {
    let lib = addItem(emptyLibrary(), song(1));
    lib = setBucketOrder(lib, 'song', 'liked', ['itunes:song:1']);
    lib = removeItem(lib, 'itunes:song:1');
    expect(bucketOf(lib, 'itunes:song:1')).toBeNull();
    expect(lib.lists.song.liked).toEqual([]);
    expect(lib.items['itunes:song:1']).toBeUndefined();
  });

  it('handles the want-to-listen queue', () => {
    let lib = addToQueue(emptyLibrary(), song(1));
    lib = addToQueue(lib, song(1));
    expect(lib.queue).toEqual(['itunes:song:1']);
    expect(unrankedItems(lib, 'song')).toHaveLength(0);
    // ranking a queued item takes it off the queue
    const ranked = setBucketOrder(lib, 'song', 'fine', ['itunes:song:1']);
    expect(ranked.queue).toEqual([]);
    lib = removeFromQueue(lib, 'itunes:song:1');
    expect(lib.items['itunes:song:1']).toBeUndefined();
  });

  it('keeps a queued album that already has a rated song when it leaves the queue', () => {
    const album = {
      id: 'itunes:album:1', provider: 'itunes', kind: 'album', title: 'LP', artist: 'A', album: 'LP',
      albumId: 'itunes:album:1', artworkUrl: '', previewUrl: '', externalUrl: '', releaseDate: '',
    };
    const track = { ...song(1), album: 'LP', albumId: album.id };
    let lib = addToQueue(emptyLibrary(), album);
    lib = addItem(lib, track);
    lib = setBucketOrder(lib, 'song', 'liked', [track.id]);
    // Rating a song still leaves its album on the queue.
    expect(lib.queue).toEqual([album.id]);
    lib = removeFromQueue(lib, album.id);
    expect(lib.queue).toEqual([]);
    expect(lib.items[album.id]).toBeTruthy();
    expect(rankedList(lib, 'album').map((row) => row.item.id)).toEqual([album.id]);
  });

  it('still drops an unrated queued album from the library', () => {
    const album = {
      id: 'itunes:album:2', provider: 'itunes', kind: 'album', title: 'EP', artist: 'A', album: 'EP',
      albumId: 'itunes:album:2', artworkUrl: '', previewUrl: '', externalUrl: '', releaseDate: '',
    };
    let lib = addToQueue(emptyLibrary(), album);
    lib = removeFromQueue(lib, album.id);
    expect(lib.queue).toEqual([]);
    expect(lib.items[album.id]).toBeUndefined();
  });

  it('round-trips export/import and drops invalid refs', () => {
    let lib = addItem(emptyLibrary(), song(1));
    lib = setBucketOrder(lib, 'song', 'liked', ['itunes:song:1']);
    const data = JSON.parse(exportLibrary(lib));
    data.lists.song.liked.push('itunes:song:999');
    const back = importLibrary(JSON.stringify(data));
    expect(back.lists.song.liked).toEqual(['itunes:song:1']);
    expect(() => importLibrary('{"nope":1}')).toThrow();
  });

  it('keeps the first id across buckets and the queue', () => {
    let lib = emptyLibrary();
    lib = addItem(lib, song(1));
    lib = addItem(lib, song(2));
    lib = addItem(lib, song(3));
    const data = JSON.parse(exportLibrary(lib));
    data.lists.song.liked = ['itunes:song:1', 'itunes:song:1'];
    data.lists.song.fine = ['itunes:song:2', 'itunes:song:1'];
    data.queue = ['itunes:song:3', 'itunes:song:2', 'itunes:song:3'];
    const back = importLibrary(JSON.stringify(data));
    expect(back.lists.song).toEqual({
      liked: ['itunes:song:1'],
      fine: ['itunes:song:2'],
      disliked: [],
    });
    expect(back.queue).toEqual(['itunes:song:3']);
  });

  it('persists to storage', () => {
    const s = memStorage();
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    const lib = addItem(emptyLibrary(), song(5));
    expect(saveLibrary(lib, s)).toBe(true);
    expect(loadLibrary(s).items['itunes:song:5'].title).toBe('S5');
  });

  it('returns false when storage setItem throws', () => {
    const s = { setItem() { throw new Error('quota'); } };
    expect(saveLibrary(emptyLibrary(), s)).toBe(false);
  });

  it('backs up unreadable storage and keeps schema v2 on the main key', () => {
    const s = memStorage();
    const raw = '{"items":';
    s.setItem(STORAGE_KEY, raw);
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(corruptLibraryBackup(s)).toBe(raw);
    expect(libraryLoadNotice()).toBe(LIBRARY_BACKUP_NOTICE);
    expect(saveLibrary(emptyLibrary(), s)).toBe(true);
    expect(JSON.parse(s.getItem(STORAGE_KEY))).toEqual(emptyLibrary());
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(libraryLoadNotice()).toBe(LIBRARY_BACKUP_NOTICE);
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
  });

  it('backs up a library that parses but fails validation', () => {
    const s = memStorage();
    const raw = '{"items":{}}';
    s.setItem(STORAGE_KEY, raw);
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(libraryLoadNotice()).toBe(LIBRARY_BACKUP_NOTICE);
  });

  it('does not replace an existing backup with a later empty save', () => {
    const s = memStorage();
    const first = '{"kept":true';
    s.setItem(CORRUPT_BACKUP_KEY, first);
    s.setItem(STORAGE_KEY, '{"later":');
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(saveLibrary(emptyLibrary(), s)).toBe(true);
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(first);
    expect(JSON.parse(s.getItem(STORAGE_KEY)).version).toBe(2);
    s.setItem(STORAGE_KEY, JSON.stringify(emptyLibrary()).slice(0, 8));
    expect(saveLibrary(emptyLibrary(), s)).toBe(true);
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(first);
  });

  it('leaves the stored text in place when the backup cannot be written', () => {
    const raw = '{"items":';
    const s = {
      main: raw,
      getItem(key) {
        if (key === STORAGE_KEY) return this.main;
        if (key === CORRUPT_BACKUP_KEY) return null;
        return null;
      },
      setItem(key, value) {
        if (key === CORRUPT_BACKUP_KEY) throw new Error('quota');
        if (key === STORAGE_KEY) this.main = String(value);
      },
    };
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(libraryLoadNotice()).toBe(LIBRARY_UNREADABLE_NOTICE);
    expect(saveLibrary(emptyLibrary(), s)).toBe(false);
    expect(s.main).toBe(raw);
  });

  it('keeps the first corrupt backup and stores a later distinct copy as latest', () => {
    const s = memStorage();
    const first = '{"first":';
    const second = '{"second":';
    s.setItem(STORAGE_KEY, first);
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(first);
    expect(s.getItem(CORRUPT_BACKUP_LATEST_KEY)).toBeNull();
    expect(saveLibrary(emptyLibrary(), s)).toBe(true);

    s.setItem(STORAGE_KEY, second);
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(first);
    expect(s.getItem(CORRUPT_BACKUP_LATEST_KEY)).toBe(second);
    expect(corruptLibraryBackup(s)).toBe(second);
    expect(libraryLoadNotice()).toBe(LIBRARY_BACKUP_NOTICE);
    expect(saveLibrary(emptyLibrary(), s)).toBe(true);
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(first);
    expect(s.getItem(CORRUPT_BACKUP_LATEST_KEY)).toBe(second);
    expect(corruptLibraryBackup(s)).toBe(second);
    expect(JSON.parse(s.getItem(STORAGE_KEY))).toEqual(emptyLibrary());
  });

  it('reuses an existing first backup when the same unreadable text is loaded again', () => {
    const s = memStorage();
    const raw = '{"same":';
    s.setItem(CORRUPT_BACKUP_KEY, raw);
    s.setItem(STORAGE_KEY, raw);
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(libraryLoadNotice()).toBe(LIBRARY_BACKUP_NOTICE);
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(s.getItem(CORRUPT_BACKUP_LATEST_KEY)).toBeNull();
    expect(corruptLibraryBackup(s)).toBe(raw);
    expect(saveLibrary(emptyLibrary(), s)).toBe(true);
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBe(raw);
    expect(s.getItem(CORRUPT_BACKUP_LATEST_KEY)).toBeNull();
    expect(JSON.parse(s.getItem(STORAGE_KEY))).toEqual(emptyLibrary());
  });

  it('does not overwrite the stored library when the latest backup cannot be written', () => {
    const first = '{"first":';
    const second = '{"second":';
    const s = {
      main: second,
      first,
      latest: null,
      getItem(key) {
        if (key === STORAGE_KEY) return this.main;
        if (key === CORRUPT_BACKUP_KEY) return this.first;
        if (key === CORRUPT_BACKUP_LATEST_KEY) return this.latest;
        return null;
      },
      setItem(key, value) {
        if (key === CORRUPT_BACKUP_LATEST_KEY) throw new Error('quota');
        if (key === CORRUPT_BACKUP_KEY) this.first = String(value);
        if (key === STORAGE_KEY) this.main = String(value);
      },
    };
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(libraryLoadNotice()).toBe(LIBRARY_UNREADABLE_NOTICE);
    expect(saveLibrary(emptyLibrary(), s)).toBe(false);
    expect(s.main).toBe(second);
    expect(s.first).toBe(first);
    expect(s.latest).toBeNull();
    expect(corruptLibraryBackup(s)).toBe(first);
  });

  it('does not write a backup for an empty or valid library', () => {
    const s = memStorage();
    expect(loadLibrary(s)).toEqual(emptyLibrary());
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
    expect(libraryLoadNotice()).toBeNull();
    const lib = addItem(emptyLibrary(), song(5));
    saveLibrary(lib, s);
    expect(loadLibrary(s).items['itunes:song:5'].title).toBe('S5');
    expect(s.getItem(CORRUPT_BACKUP_KEY)).toBeNull();
    expect(corruptLibraryBackup(s)).toBeNull();
    expect(libraryLoadNotice()).toBeNull();
  });
});
