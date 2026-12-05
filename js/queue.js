// Decides what is due and which card comes next.

import { S } from './store.js';
import { CFG, dayIndex, dayStartTs } from './scheduler.js';

function hash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
}

const byDue = (a, b) => a.due - b.due || hash(a.id) - hash(b.id);
const blank = () => ({ new: 0, rev: 0, total: 0, correct: 0, timeMs: 0 });

let tallyCache = { key: '', value: null };

/** Today's answers, per deck and overall. */
export function tallies(now = Date.now()) {
  const today = dayIndex(now);
  const key = today + ':' + S.version;
  if (tallyCache.key === key) return tallyCache.value;
  const start = dayStartTs(today);
  const per = new Map();
  const all = blank();
  for (let i = S.logs.length - 1; i >= 0; i--) {
    const l = S.logs[i];
    if (l.ts < start) break;
    let t = per.get(l.deckId);
    if (!t) per.set(l.deckId, (t = blank()));
    for (const o of [t, all]) {
      o.total++;
      if (l.rating > 1) o.correct++;
      o.timeMs += l.timeMs || 0;
      if (l.prev === 'new') o.new++;
      else if (l.prev === 'review') o.rev++;
    }
  }
  tallyCache = { key, value: { per, all } };
  return tallyCache.value;
}

let streakCache = { key: '', value: 0 };

/** Consecutive study days up to today (or yesterday, if today is still empty). */
export function streakDays(now = Date.now()) {
  const today = dayIndex(now);
  const key = today + ':' + S.version;
  if (streakCache.key === key) return streakCache.value;
  const days = new Set();
  for (const l of S.logs) days.add(dayIndex(l.ts));
  let d = days.has(today) ? today : today - 1;
  let n = 0;
  while (days.has(d)) {
    n++;
    d--;
  }
  streakCache = { key, value: n };
  return n;
}

/**
 * Everything studyable right now in `scope` ('all' or a deck id), with the
 * daily limits of each deck applied.
 */
export function buildQueues(scope, now = Date.now()) {
  const today = dayIndex(now);
  const endOfDay = dayStartTs(today + 1);
  const { per } = tallies(now);
  const decks = scope === 'all' ? S.decks : S.decks.filter((d) => d.id === scope);
  const buckets = new Map(decks.map((d) => [d.id, { deck: d, learn: [], review: [], fresh: [] }]));

  for (const c of S.cards) {
    if (c.suspended) continue;
    const b = buckets.get(c.deckId);
    if (!b) continue;
    if (c.state === 'new') b.fresh.push(c);
    else if (c.state === 'review') {
      if (c.due <= today) b.review.push(c);
    } else if (c.due < endOfDay) b.learn.push(c);
  }

  const out = { learn: [], review: [], fresh: [], perDeck: new Map(), moreNew: 0 };
  for (const b of buckets.values()) {
    const done = per.get(b.deck.id) || blank();
    const bonus = b.deck.bonus && b.deck.bonus.day === today ? b.deck.bonus.n : 0;
    const newLeft = Math.max(0, (b.deck.newPerDay == null ? 20 : b.deck.newPerDay) + bonus - done.new);
    const revLeft = Math.max(0, (b.deck.revPerDay == null ? 200 : b.deck.revPerDay) - done.rev);
    b.review.sort(byDue);
    const review = b.review.slice(0, revLeft);
    const fresh = b.fresh.slice(0, newLeft);
    out.moreNew += b.fresh.length - fresh.length;
    out.perDeck.set(b.deck.id, { new: fresh.length, learn: b.learn.length, review: review.length });
    out.learn.push(...b.learn);
    out.review.push(...review);
    out.fresh.push(...fresh);
  }
  out.learn.sort((a, b) => a.due - b.due);
  if (decks.length > 1) {
    out.review.sort(byDue);
    out.fresh.sort((a, b) => a.ord - b.ord);
  }
  out.counts = { new: out.fresh.length, learn: out.learn.length, review: out.review.length };
  return out;
}

/**
 * Next card for the session: learning cards that are due first, then reviews
 * with new cards spread among them, then learning cards that are nearly due.
 */
export function pickNext(q, now, session) {
  const { learn, review, fresh } = q;
  const others = review.length + fresh.length;
  const dueLearn = learn.filter((c) => c.due <= now);
  if (dueLearn.length) {
    // avoid showing the card that was just answered if anything else is waiting
    const c = dueLearn.find((x) => x.id !== session.lastId);
    if (c) return c;
    if (!others) return dueLearn[0];
  }
  if (others) {
    if (!review.length) return fresh[0];
    if (!fresh.length) return review[0];
    const every = Math.max(2, Math.round(others / fresh.length));
    return session.answered % every === every - 1 ? fresh[0] : review[0];
  }
  const ahead = learn.filter((c) => c.due <= now + CFG.learnAheadMin * 60000);
  return ahead.length ? ahead[0] : null;
}
