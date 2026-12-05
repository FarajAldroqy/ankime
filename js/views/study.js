import { h, icon, toast, actionSheet, confirmSheet, countPills, missingView, fmtDays, fmtDelay, nCards, nMinutes } from '../ui.js';
import { S, deckById, uid, recordAnswer, undoAnswer, saveCard, deleteCard } from '../store.js';
import { schedule, preview, dayIndex } from '../scheduler.js';
import { buildQueues, pickNext } from '../queue.js';
import { go, back } from '../nav.js';
import { grantExtraNew } from './deck.js';

const RATES = [[1, 'again', 'مجدداً'], [2, 'hard', 'صعب'], [3, 'good', 'جيد'], [4, 'easy', 'سهل']];
const SCHED_FIELDS = ['state', 'due', 'ivl', 'ease', 'step', 'reps', 'lapses'];
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Kept at module level so a detour (editing the current card) resumes the session.
let session = null;

function newSession(scope, mode) {
  const s = { scope, mode, answered: 0, correct: 0, timeMs: 0, undo: [], lastId: null, forced: null, done: false };
  if (mode === 'practice') {
    const ids = S.cards.filter((c) => !c.suspended && (scope === 'all' || c.deckId === scope)).map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    s.queue = ids;
    s.total = ids.length;
    s.known = 0;
  }
  return s;
}

function textBlock(text, cls) {
  const len = Array.from(text).length;
  const size = len <= 24 ? 'xl' : len <= 70 ? 'lg' : len <= 180 ? 'md' : 'sm';
  return h('div', { class: `${cls} t-${size}`, dir: 'auto' }, text);
}

export function studyView(scope, practice = false) {
  const deck = scope === 'all' ? null : deckById(scope);
  if (scope !== 'all' && !deck) return missingView('المجموعة غير موجودة');
  const mode = practice ? 'practice' : 'study';
  if (!session || session.scope !== scope || session.mode !== mode || session.done) session = newSession(scope, mode);
  const s = session;

  let card = null;
  let q = null;
  let revealed = false;
  let face = 'front';
  let shownAt = 0;
  let busy = false;
  let cardEl = null;

  const mid = h('div', { class: 'bar-mid' });
  const undoBtn = h('button', { class: 'icon-btn', 'aria-label': 'تراجع عن آخر إجابة', onclick: undo }, icon('undo'));
  const moreBtn = h('button', { class: 'icon-btn', 'aria-label': 'خيارات البطاقة', onclick: menu }, icon('more'));
  const fill = h('i');
  const stage = h('main', { class: 'stage' });
  const footer = h('footer', { class: 'answer-bar' });
  const view = h('section', { class: 'view study' },
    h('header', { class: 'bar' },
      h('div', { class: 'bar-side' },
        h('button', { class: 'icon-btn', 'aria-label': 'إنهاء الجلسة', onclick: close }, icon('close'))),
      mid,
      h('div', { class: 'bar-side end' }, mode === 'study' && undoBtn, moreBtn)),
    h('div', { class: 'progress' }, fill),
    stage,
    footer);

  const home = () => (scope === 'all' ? '' : `deck/${scope}`);

  function close() {
    s.done = true;
    back(home());
  }

  // ---- rendering ----

  function renderHeader() {
    let left = 0;
    if (mode === 'practice') {
      left = s.queue.length;
      mid.replaceChildren(h('span', { class: 'bar-note' }, card ? `تدريب حر · بقي ${left}` : 'تدريب حر'));
    } else {
      const c = q ? q.counts : { new: 0, learn: 0, review: 0 };
      left = c.new + c.learn + c.review;
      const active = !card ? null : card.state === 'new' ? 'new' : card.state === 'review' ? 'rev' : 'learn';
      mid.replaceChildren(countPills(c, { active }));
    }
    const doneCount = mode === 'practice' ? s.known : s.answered;
    fill.style.width = (doneCount + left ? (doneCount / (doneCount + left)) * 100 : 100) + '%';
    undoBtn.disabled = !s.undo.length;
    moreBtn.disabled = !card;
  }

  function faceContent() {
    const body = h('div', { class: 'fc-body' });
    if (face === 'front') {
      if (card.frontImg) body.append(h('img', { class: 'fc-img', src: card.frontImg, alt: '' }));
      if (card.front) body.append(textBlock(card.front, 'fc-text'));
    } else {
      if (card.front) body.append(h('div', { class: 'fc-q', dir: 'auto' }, card.front));
      else if (card.frontImg) body.append(h('img', { class: 'fc-img small', src: card.frontImg, alt: '' }));
      body.append(h('hr', { class: 'fc-rule' }));
      if (card.backImg) body.append(h('img', { class: 'fc-img', src: card.backImg, alt: '' }));
      if (card.back) body.append(textBlock(card.back, 'fc-text'));
    }
    const d = deckById(card.deckId);
    return [
      h('div', { class: 'fc-top' },
        h('span', { class: 'fc-tag', dir: 'auto' }, d ? d.name : ''),
        h('span', { class: 'fc-side' }, face === 'front' ? 'السؤال' : 'الإجابة')),
      h('div', { class: 'fc-scroll' }, body),
      !revealed && h('div', { class: 'fc-hint' }, 'اضغط على البطاقة لقلبها'),
    ];
  }

  function renderCard(animate) {
    cardEl = h('div', {
      class: 'flashcard',
      role: 'button',
      tabIndex: 0,
      'aria-label': 'اقلب البطاقة',
      onclick: flip,
    }, faceContent());
    stage.replaceChildren(cardEl);
    if (animate && !still() && cardEl.animate) {
      cardEl.animate(
        [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }],
        { duration: 200, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
  }

  function renderFooter() {
    footer.hidden = false;
    if (!revealed) {
      footer.replaceChildren(h('button', { class: 'btn primary big', onclick: flip }, 'أظهر الإجابة'));
      return;
    }
    if (mode === 'practice') {
      footer.replaceChildren(h('div', { class: 'rates two' },
        h('button', { class: 'rate rate-again', onclick: () => practiceAnswer(false) }, h('small', null, 'ستعود بعد قليل'), h('b', null, 'لم أعرفها')),
        h('button', { class: 'rate rate-good', onclick: () => practiceAnswer(true) }, h('small', null, 'تُرفع من الجلسة'), h('b', null, 'عرفتها'))));
      return;
    }
    const pv = preview(card, Date.now());
    footer.replaceChildren(h('div', { class: 'rates' }, RATES.map(([r, key, label]) =>
      h('button', { class: `rate rate-${key}`, onclick: () => answer(r) },
        h('small', null, pv[r].days != null ? fmtDays(pv[r].days) : fmtDelay(pv[r].secs)),
        h('b', null, label)))));
  }

  // ---- flow ----

  function next(animate) {
    const now = Date.now();
    if (mode === 'practice') {
      while (s.queue.length) {
        const c = S.byId.get(s.queue[0]);
        if (c && !c.suspended) break;
        s.queue.shift();
      }
      card = s.queue.length ? S.byId.get(s.queue[0]) : null;
    } else {
      q = buildQueues(scope, now);
      const forced = s.forced && S.byId.get(s.forced);
      s.forced = null;
      card = forced && !forced.suspended ? forced : pickNext(q, now, s);
    }
    if (!card) return finish();
    s.done = false;
    revealed = false;
    face = 'front';
    shownAt = now;
    renderHeader();
    renderCard(animate);
    renderFooter();
  }

  async function flip() {
    if (busy || !card) return;
    busy = true;
    const to = face === 'front' ? 'back' : 'front';
    if (to === 'back' && !revealed) {
      revealed = true;
      renderFooter();
    }
    const swap = () => {
      face = to;
      cardEl.classList.toggle('is-back', to === 'back');
      cardEl.replaceChildren(...faceContent().filter(Boolean));
    };
    if (still() || !cardEl.animate) {
      swap();
    } else {
      const out = cardEl.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }],
        { duration: 140, easing: 'ease-in', fill: 'forwards' });
      await out.finished.catch(() => {});
      swap();
      const into = cardEl.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0)' }],
        { duration: 210, easing: 'cubic-bezier(.2,.7,.2,1)' });
      out.cancel();
      await into.finished.catch(() => {});
    }
    busy = false;
  }

  async function leave() {
    if (still() || !cardEl || !cardEl.animate) return;
    await cardEl.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px) scale(.98)' }],
      { duration: 110, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
  }

  async function answer(rating) {
    if (busy || !revealed || !card) return;
    busy = true;
    const now = Date.now();
    const before = {};
    for (const k of SCHED_FIELDS) before[k] = card[k];
    Object.assign(card, schedule(card, rating, now));
    const log = {
      id: uid(),
      cardId: card.id,
      deckId: card.deckId,
      ts: now,
      rating,
      prev: before.state,
      ivl: card.state === 'review' ? card.ivl : 0,
      timeMs: Math.min(now - shownAt, 60000),
    };
    recordAnswer(card, log);
    s.undo.push({ cardId: card.id, before, logId: log.id, rating, timeMs: log.timeMs });
    s.answered++;
    if (rating > 1) s.correct++;
    s.timeMs += log.timeMs;
    s.lastId = card.id;
    await leave();
    busy = false;
    next(true);
  }

  async function practiceAnswer(knew) {
    if (busy || !revealed || !card) return;
    busy = true;
    const id = s.queue.shift();
    if (knew) s.known++;
    else s.queue.splice(Math.min(s.queue.length, 3), 0, id);
    s.answered++;
    await leave();
    busy = false;
    next(true);
  }

  function undo() {
    if (busy || mode !== 'study') return;
    const u = s.undo.pop();
    if (!u) return;
    const c = S.byId.get(u.cardId);
    if (c) Object.assign(c, u.before);
    undoAnswer(c, u.logId);
    s.answered--;
    if (u.rating > 1) s.correct--;
    s.timeMs -= u.timeMs;
    s.lastId = s.undo.length ? s.undo[s.undo.length - 1].cardId : null;
    s.forced = u.cardId;
    toast('تم التراجع عن آخر إجابة');
    next(true);
  }

  async function menu() {
    if (!card) return;
    const current = card;
    const v = await actionSheet('خيارات البطاقة', [
      { label: 'تعديل البطاقة', icon: 'edit', value: 'edit' },
      { label: 'تعليق البطاقة (لن تظهر حتى تُفعّلها)', icon: 'pause', value: 'suspend' },
      { label: 'حذف البطاقة', icon: 'trash', danger: true, value: 'delete' },
    ]);
    if (v === 'edit') go(`edit/${current.id}`);
    if (v === 'suspend') {
      current.suspended = true;
      saveCard(current);
      toast('عُلّقت البطاقة');
      next(true);
    }
    if (v === 'delete') {
      const ok = await confirmSheet({ title: 'حذف هذه البطاقة؟', message: 'لا يمكن التراجع عن الحذف.', confirm: 'حذف', danger: true });
      if (!ok) return;
      deleteCard(current.id);
      toast('حُذفت البطاقة');
      next(true);
    }
  }

  function finish() {
    card = null;
    s.done = true;
    renderHeader();
    footer.hidden = true;
    const lines = [];
    const actions = [];
    let title;
    let text;

    if (mode === 'practice') {
      title = s.total ? 'انتهى التدريب' : 'لا توجد بطاقات للتدريب';
      text = s.total ? `مررت على ${nCards(s.total, true)}.` : 'أضف بطاقات إلى المجموعة أولاً.';
      if (s.total) {
        actions.push(h('button', {
          class: 'btn tonal',
          onclick: () => {
            session = newSession(scope, mode);
            go(`practice/${scope}`);
          },
        }, 'أعد التدريب'));
      }
    } else {
      const now = Date.now();
      const today = dayIndex(now);
      if (s.answered) {
        title = 'أحسنت!';
        const mins = Math.round(s.timeMs / 60000);
        text = `أجبت عن ${nCards(s.answered, true)}` + (mins >= 1 ? ` في ${nMinutes(mins, true)}` : '') +
          ` · ${Math.round((s.correct / s.answered) * 100)}% إجابات صحيحة`;
      } else {
        title = 'لا شيء مستحق الآن';
        text = 'أنت على اطّلاع بكل بطاقاتك.';
      }
      if (q.learn.length) {
        lines.push(`${nCards(q.learn.length)} قيد التعلّم تعود خلال ${fmtDelay(Math.max(60, (q.learn[0].due - now) / 1000), true)}.`);
      }
      const tomorrow = S.cards.reduce((n, c) =>
        n + (!c.suspended && c.state === 'review' && c.due === today + 1 && (scope === 'all' || c.deckId === scope) ? 1 : 0), 0);
      if (tomorrow) lines.push(`غداً: ${nCards(tomorrow)} للمراجعة.`);
      const extra = Math.min(10, q.moreNew);
      if (deck && extra > 0) {
        actions.push(h('button', {
          class: 'btn tonal',
          onclick: () => {
            grantExtraNew(deck, extra);
            next(true);
          },
        }, `بطاقات جديدة إضافية (+${extra})`));
      }
      if (deck) {
        actions.push(h('button', { class: 'btn', onclick: () => go(`practice/${scope}`, { replace: true }) }, 'تدريب حر'));
      }
    }
    actions.push(h('button', { class: 'btn primary', onclick: () => back(home()) }, 'تم'));

    stage.replaceChildren(h('div', { class: 'done' },
      h('div', { class: 'done-badge' }, icon('check', 40)),
      h('h2', null, title),
      h('p', null, text),
      lines.map((l) => h('p', { class: 'muted small' }, l)),
      h('div', { class: 'done-actions' }, actions)));
  }

  // ---- keyboard (desktop) ----

  function onKey(e) {
    if (document.querySelector('.sheet-wrap') || e.target.closest('input, textarea, select')) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (!card) return;
      e.preventDefault();
      if (!revealed) flip();
      else if (mode === 'study') answer(3);
      else practiceAnswer(true);
    } else if (revealed && mode === 'study' && '1234'.includes(e.key)) {
      answer(+e.key);
    } else if (revealed && mode === 'practice' && (e.key === '1' || e.key === '2')) {
      practiceAnswer(e.key === '2');
    } else if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      undo();
    } else if (e.key === 'Escape') {
      close();
    }
  }
  document.addEventListener('keydown', onKey);
  view._destroy = () => document.removeEventListener('keydown', onKey);

  next(false);
  return view;
}
