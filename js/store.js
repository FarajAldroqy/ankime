// In-memory state backed by IndexedDB. Everything is loaded once at startup;
// every mutation updates memory synchronously and is then written through.

const DB_NAME = 'dhakirati';
export const APP_ID = 'dhakirati';

export const S = {
  decks: [],
  cards: [], // kept sorted by `ord` (insertion order)
  byId: new Map(),
  logs: [], // kept sorted by `ts`
  settings: { theme: 'auto', lastBackup: 0, hintDismissed: false, lastDeck: null },
  version: 0, // bumped on every mutation; used as a cache key
  durable: true,
};

let db = null;
let nextOrd = 1;
let errorHandler = null;
export const onStoreError = (fn) => { errorHandler = fn; };

const wrap = (r) => new Promise((res, rej) => {
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const name of ['decks', 'cards', 'logs']) d.createObjectStore(name, { keyPath: 'id' });
      d.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function load({ decks, cards, logs, settings }) {
  S.decks = decks.slice().sort((a, b) => a.created - b.created);
  S.cards = cards.slice().sort((a, b) => (a.ord || 0) - (b.ord || 0));
  S.byId = new Map(S.cards.map((c) => [c.id, c]));
  S.logs = logs.slice().sort((a, b) => a.ts - b.ts);
  Object.assign(S.settings, settings || {});
  nextOrd = S.cards.reduce((m, c) => Math.max(m, c.ord || 0), 0) + 1;
  S.version++;
}

export async function init() {
  try {
    db = await openDB();
    const t = db.transaction(['decks', 'cards', 'logs', 'meta']);
    const [decks, cards, logs, settings] = await Promise.all([
      wrap(t.objectStore('decks').getAll()),
      wrap(t.objectStore('cards').getAll()),
      wrap(t.objectStore('logs').getAll()),
      wrap(t.objectStore('meta').get('settings')),
    ]);
    load({ decks, cards, logs, settings });
  } catch (e) {
    console.warn('IndexedDB unavailable; data will not be saved', e);
    db = null;
    S.durable = false;
  }
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch { /* optional */ }
}

function persist(stores, fn) {
  S.version++;
  if (!db) return Promise.resolve();
  return new Promise((res, rej) => {
    const t = db.transaction(stores, 'readwrite');
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
    fn((name) => t.objectStore(name));
  }).catch((e) => {
    console.error('save failed', e);
    if (errorHandler) errorHandler(e);
  });
}

export function uid() {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return Date.now().toString(36) + a[0].toString(36) + a[1].toString(36);
}

// ---- decks ----------------------------------------------------------------

export const deckById = (id) => S.decks.find((d) => d.id === id);

export function addDeck(name) {
  const deck = { id: uid(), name, created: Date.now(), newPerDay: 20, revPerDay: 200 };
  S.decks.push(deck);
  persist(['decks'], (s) => s('decks').put(deck));
  return deck;
}

export function saveDeck(deck) {
  return persist(['decks'], (s) => s('decks').put(deck));
}

/** Removes a deck and its cards. Review history is kept for the statistics. */
export function deleteDeck(id) {
  const gone = S.cards.filter((c) => c.deckId === id);
  S.decks = S.decks.filter((d) => d.id !== id);
  S.cards = S.cards.filter((c) => c.deckId !== id);
  for (const c of gone) S.byId.delete(c.id);
  return persist(['decks', 'cards'], (s) => {
    s('decks').delete(id);
    for (const c of gone) s('cards').delete(c.id);
  });
}

// ---- cards ----------------------------------------------------------------

function makeCard(f) {
  const now = Date.now();
  return {
    id: uid(),
    deckId: f.deckId,
    front: f.front || '',
    back: f.back || '',
    frontImg: f.frontImg || null,
    backImg: f.backImg || null,
    created: now,
    modified: now,
    ord: nextOrd++,
    state: 'new',
    due: 0,
    ivl: 0,
    ease: 0,
    step: 0,
    reps: 0,
    lapses: 0,
    suspended: false,
  };
}

export function addCards(list) {
  const cards = list.map(makeCard);
  for (const c of cards) {
    S.cards.push(c);
    S.byId.set(c.id, c);
  }
  persist(['cards'], (s) => cards.forEach((c) => s('cards').put(c)));
  return cards;
}

export function saveCard(card) {
  return persist(['cards'], (s) => s('cards').put(card));
}

export function deleteCard(id) {
  S.cards = S.cards.filter((c) => c.id !== id);
  S.byId.delete(id);
  return persist(['cards'], (s) => s('cards').delete(id));
}

export function resetCard(card) {
  Object.assign(card, { state: 'new', due: 0, ivl: 0, ease: 0, step: 0, reps: 0, lapses: 0 });
  return saveCard(card);
}

// ---- review log -----------------------------------------------------------

export function recordAnswer(card, log) {
  S.logs.push(log);
  return persist(['cards', 'logs'], (s) => {
    s('cards').put(card);
    s('logs').put(log);
  });
}

export function undoAnswer(card, logId) {
  S.logs = S.logs.filter((l) => l.id !== logId);
  return persist(['cards', 'logs'], (s) => {
    if (card) s('cards').put(card);
    s('logs').delete(logId);
  });
}

// ---- settings -------------------------------------------------------------

export function saveSettings(patch) {
  Object.assign(S.settings, patch);
  return persist(['meta'], (s) => s('meta').put(S.settings, 'settings'));
}

// ---- backup ---------------------------------------------------------------

export function exportData() {
  return { app: APP_ID, version: 1, exportedAt: Date.now(), decks: S.decks, cards: S.cards, logs: S.logs };
}

const STATES = ['new', 'learn', 'review', 'relearn'];
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const img = (v) => (typeof v === 'string' && v.startsWith('data:image/') ? v : null);

/** Checks and normalises a parsed backup file. Throws on anything unusable. */
export function readBackup(obj) {
  if (!obj || obj.app !== APP_ID || !Array.isArray(obj.decks) || !Array.isArray(obj.cards)) {
    throw new Error('not a backup');
  }
  const now = Date.now();
  const decks = obj.decks
    .filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string')
    .map((d) => ({
      id: d.id,
      name: d.name.slice(0, 80),
      created: num(d.created, now),
      newPerDay: num(d.newPerDay, 20),
      revPerDay: num(d.revPerDay, 200),
    }));
  const deckIds = new Set(decks.map((d) => d.id));
  const cards = obj.cards
    .filter((c) => c && typeof c.id === 'string' && deckIds.has(c.deckId))
    .map((c) => ({
      id: c.id,
      deckId: c.deckId,
      front: String(c.front == null ? '' : c.front),
      back: String(c.back == null ? '' : c.back),
      frontImg: img(c.frontImg),
      backImg: img(c.backImg),
      created: num(c.created, now),
      modified: num(c.modified, now),
      ord: num(c.ord),
      state: STATES.includes(c.state) ? c.state : 'new',
      due: num(c.due),
      ivl: num(c.ivl),
      ease: num(c.ease),
      step: num(c.step),
      reps: num(c.reps),
      lapses: num(c.lapses),
      suspended: !!c.suspended,
    }));
  const logs = (Array.isArray(obj.logs) ? obj.logs : [])
    .filter((l) => l && typeof l.id === 'string' && Number.isFinite(+l.ts))
    .map((l) => ({
      id: l.id,
      cardId: String(l.cardId),
      deckId: String(l.deckId),
      ts: +l.ts,
      rating: clampRating(l.rating),
      prev: STATES.includes(l.prev) ? l.prev : 'review',
      ivl: num(l.ivl),
      timeMs: num(l.timeMs),
    }));
  return { decks, cards, logs };
}

const clampRating = (r) => Math.min(4, Math.max(1, Math.round(num(r, 3))));

/** mode 'replace' swaps everything; 'merge' only adds what is not here yet. */
export async function importData(data, mode) {
  if (mode === 'replace') {
    load({ ...data, settings: null });
    await persist(['decks', 'cards', 'logs'], (s) => {
      for (const name of ['decks', 'cards', 'logs']) {
        s(name).clear();
        for (const item of data[name]) s(name).put(item);
      }
    });
    return { decks: data.decks.length, cards: data.cards.length };
  }
  const haveDeck = new Set(S.decks.map((d) => d.id));
  const haveLog = new Set(S.logs.map((l) => l.id));
  const decks = data.decks.filter((d) => !haveDeck.has(d.id));
  const cards = data.cards
    .filter((c) => !S.byId.has(c.id))
    .sort((a, b) => a.ord - b.ord)
    .map((c) => ({ ...c, ord: nextOrd++ }));
  const logs = data.logs.filter((l) => !haveLog.has(l.id));
  S.decks.push(...decks);
  for (const c of cards) {
    S.cards.push(c);
    S.byId.set(c.id, c);
  }
  S.logs = S.logs.concat(logs).sort((a, b) => a.ts - b.ts);
  await persist(['decks', 'cards', 'logs'], (s) => {
    decks.forEach((d) => s('decks').put(d));
    cards.forEach((c) => s('cards').put(c));
    logs.forEach((l) => s('logs').put(l));
  });
  return { decks: decks.length, cards: cards.length };
}

export async function wipe() {
  load({ decks: [], cards: [], logs: [], settings: null });
  await persist(['decks', 'cards', 'logs'], (s) => {
    for (const name of ['decks', 'cards', 'logs']) s(name).clear();
  });
}
