// Spaced-repetition scheduler (SM-2 family, with learning steps).
// Pure functions only: nothing here touches storage or the DOM.

export const DAY_MS = 86400000;
const ROLLOVER_MS = 4 * 3600000; // a study day starts at 04:00 local time

export const CFG = {
  learnSteps: [1, 10], // minutes
  relearnSteps: [10], // minutes
  graduatingIvl: 1, // days
  easyIvl: 4, // days
  startEase: 2.5,
  minEase: 1.3,
  easyBonus: 1.3,
  hardFactor: 1.2,
  maxIvl: 36500,
  learnAheadMin: 20,
};

// Card scheduling fields:
//   state  'new' | 'learn' | 'review' | 'relearn'
//   due    review cards: day index (integer) · learn/relearn cards: timestamp in ms
//   ivl    current review interval in days
//   ease   ease factor · step: index into the learning steps

/** Integer that identifies the local study day containing `ts`. */
export function dayIndex(ts) {
  const d = new Date(ts - ROLLOVER_MS);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/** Local timestamp at which study day `idx` begins. */
export function dayStartTs(idx) {
  const u = new Date(idx * DAY_MS);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()).getTime() + ROLLOVER_MS;
}

function hashStr(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
}

function rand01(seed) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function fuzzDelta(ivl) {
  if (ivl < 2.5) return 0;
  let d = 1;
  for (const [start, end, f] of [[2.5, 7, 0.15], [7, 20, 0.1], [20, Infinity, 0.05]]) {
    d += f * Math.max(0, Math.min(ivl, end) - start);
  }
  return d;
}

// Spread intervals slightly so cards added together don't stay glued together.
// `factor` is derived from the card, so a preview and the real answer agree.
function fuzzed(ivl, min, max, factor) {
  min = Math.min(min, max);
  ivl = clamp(ivl, min, max);
  const d = fuzzDelta(ivl);
  let lo = clamp(Math.round(ivl - d), min, max);
  let hi = clamp(Math.round(ivl + d), min, max);
  if (hi === lo && hi > 2 && hi < max) hi = lo + 1;
  return Math.floor(lo + factor * (1 + hi - lo));
}

/**
 * Returns the new scheduling fields for `card` after answering with `rating`
 * (1 again · 2 hard · 3 good · 4 easy). Does not mutate `card`.
 */
export function schedule(card, rating, now, cfg = CFG) {
  const c = {
    state: card.state,
    due: card.due,
    ivl: card.ivl || 0,
    ease: card.ease || cfg.startEase,
    step: card.step || 0,
    reps: (card.reps || 0) + 1,
    lapses: card.lapses || 0,
  };
  const today = dayIndex(now);
  const factor = rand01(hashStr(String(card.id)) ^ Math.imul(c.reps, 2654435761));
  const fz = (ivl, min) => fuzzed(ivl, Math.max(1, min), cfg.maxIvl, factor);
  const toLearn = (state, step, secs) => {
    c.state = state;
    c.step = step;
    c.due = now + Math.round(secs * 1000);
  };
  const toReview = (ivl) => {
    c.state = 'review';
    c.step = 0;
    c.ivl = ivl;
    c.due = today + ivl;
  };

  if (card.state === 'review') {
    const cur = Math.max(1, c.ivl);
    const late = Math.max(0, today - card.due);
    if (rating === 1) {
      c.lapses++;
      c.ease = Math.max(cfg.minEase, c.ease - 0.2);
      c.ivl = 1;
      if (cfg.relearnSteps.length) toLearn('relearn', 0, cfg.relearnSteps[0] * 60);
      else toReview(1);
      return c;
    }
    const hard = fz(cur * cfg.hardFactor, cur + 1);
    const good = fz((cur + late / 2) * c.ease, hard + 1);
    const easy = fz((cur + late) * c.ease * cfg.easyBonus, good + 1);
    if (rating === 2) {
      c.ease = Math.max(cfg.minEase, c.ease - 0.15);
      toReview(hard);
    } else if (rating === 3) {
      toReview(good);
    } else {
      c.ease += 0.15;
      toReview(easy);
    }
    return c;
  }

  // new, learn, relearn
  const relearn = card.state === 'relearn';
  const steps = relearn ? cfg.relearnSteps : cfg.learnSteps;
  const state = relearn ? 'relearn' : 'learn';
  if (card.state === 'new') c.ease = cfg.startEase;
  const idx = card.state === 'new' ? 0 : clamp(c.step, 0, Math.max(0, steps.length - 1));
  const graduate = (easy) => {
    if (relearn) toReview(Math.max(1, c.ivl) + (easy ? 1 : 0));
    else toReview(fz(easy ? cfg.easyIvl : cfg.graduatingIvl, 1));
  };

  if (!steps.length || rating === 4) {
    graduate(rating === 4);
  } else if (rating === 1) {
    toLearn(state, 0, steps[0] * 60);
  } else if (rating === 2) {
    let secs = steps[idx] * 60;
    if (idx === 0) {
      secs = steps.length > 1 ? (steps[0] + steps[1]) * 30 : Math.min(steps[0] * 90, steps[0] * 60 + 86400);
    }
    toLearn(state, idx, secs);
  } else if (idx + 1 < steps.length) {
    toLearn(state, idx + 1, steps[idx + 1] * 60);
  } else {
    graduate(false);
  }
  return c;
}

/** What each rating would do: { 1: {secs} | {days}, 2: …, 3: …, 4: … }. */
export function preview(card, now, cfg = CFG) {
  const out = {};
  for (const r of [1, 2, 3, 4]) {
    const c = schedule(card, r, now, cfg);
    out[r] = c.state === 'review' ? { days: c.ivl } : { secs: Math.round((c.due - now) / 1000) };
  }
  return out;
}
