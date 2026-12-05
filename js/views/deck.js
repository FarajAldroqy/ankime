import { h, icon, topbar, missingView, actionSheet, confirmSheet, promptSheet, toast, stepper, nCards } from '../ui.js';
import { S, deckById, saveDeck, deleteDeck } from '../store.js';
import { buildQueues } from '../queue.js';
import { dayIndex } from '../scheduler.js';
import { go, back, refresh } from '../nav.js';
import { setBrowseDeck } from './browse.js';

/** Lets the deck take `n` more new cards today, on top of its daily limit. */
export function grantExtraNew(deck, n) {
  const today = dayIndex(Date.now());
  const had = deck.bonus && deck.bonus.day === today ? deck.bonus.n : 0;
  deck.bonus = { day: today, n: had + n };
  saveDeck(deck);
}

const tile = (label, value, dot) =>
  h('div', { class: 'tile' },
    h('div', { class: 'tile-label' }, h('i', { class: 'dot', style: { background: `var(--${dot})` } }), label),
    h('div', { class: 'tile-value' }, String(value)));

const linkRow = (ic, title, onclick, sub) =>
  h('button', { class: 'row', onclick },
    h('span', { class: 'row-icon' }, icon(ic)),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), sub && h('span', { class: 'row-sub' }, sub)),
    h('span', { class: 'chev' }, icon('fwd', 18)));

export function deckView(id) {
  const deck = deckById(id);
  if (!deck) return missingView('المجموعة غير موجودة');

  const q = buildQueues(id);
  const c = q.counts;
  const due = c.new + c.learn + c.review;
  const total = S.cards.reduce((n, x) => n + (x.deckId === id ? 1 : 0), 0);
  const extra = Math.min(10, q.moreNew);

  async function rename() {
    const name = await promptSheet({ title: 'إعادة تسمية المجموعة', value: deck.name });
    if (!name) return;
    deck.name = name;
    saveDeck(deck);
    refresh();
  }

  async function remove() {
    const ok = await confirmSheet({
      title: `حذف «${deck.name}»؟`,
      message: total ? `ستُحذف المجموعة مع ${nCards(total, true)} نهائياً.` : 'ستُحذف المجموعة نهائياً.',
      confirm: 'حذف',
      danger: true,
    });
    if (!ok) return;
    deleteDeck(id);
    toast('حُذفت المجموعة');
    back('');
  }

  async function menu() {
    const v = await actionSheet(deck.name, [
      { label: 'إعادة تسمية', icon: 'edit', value: 'rename' },
      { label: 'حذف المجموعة', icon: 'trash', danger: true, value: 'delete' },
    ]);
    if (v === 'rename') rename();
    if (v === 'delete') remove();
  }

  const limitRow = (label, field, fallback, opts) =>
    h('div', { class: 'row' },
      h('span', { class: 'row-main row-title' }, label),
      stepper(deck[field] == null ? fallback : deck[field], {
        ...opts,
        label,
        onChange: (v) => {
          deck[field] = v;
          saveDeck(deck);
          refresh();
        },
      }));

  return h('section', { class: 'view' },
    topbar({
      title: deck.name,
      onBack: () => back(''),
      end: h('button', { class: 'icon-btn', 'aria-label': 'خيارات المجموعة', onclick: menu }, icon('more')),
    }),
    h('div', { class: 'scroll' },
      h('div', { class: 'tiles' }, tile('جديدة', c.new, 's1'), tile('قيد التعلّم', c.learn, 's2'), tile('للمراجعة', c.review, 's3')),
      h('p', { class: 'muted small center' }, total ? `${nCards(total)} في هذه المجموعة` : 'لا توجد بطاقات في هذه المجموعة بعد'),

      total === 0
        ? h('button', { class: 'btn primary big', onclick: () => go(`add?deck=${id}`) }, icon('plus'), 'أضف أول بطاقة')
        : h('button', { class: 'btn primary big', disabled: !due, onclick: () => go(`study/${id}`) },
          due ? 'ابدأ المراجعة' : 'لا شيء مستحق الآن'),
      total > 0 && !due && extra > 0 && h('button', {
        class: 'btn tonal',
        style: { marginTop: '10px' },
        onclick: () => {
          grantExtraNew(deck, extra);
          go(`study/${id}`);
        },
      }, `ادرس بطاقات جديدة إضافية (+${extra})`),

      h('div', { class: 'group', style: { marginTop: '18px' } },
        linkRow('plus', 'إضافة بطاقة', () => go(`add?deck=${id}`)),
        total > 0 && linkRow('cards', 'تصفّح البطاقات', () => {
          setBrowseDeck(id);
          go('browse');
        }),
        linkRow('text', 'استيراد بطاقات من نص', () => go(`import?deck=${id}`), 'الصق قائمة: سؤال ثم إجابة في كل سطر'),
        total > 0 && linkRow('shuffle', 'تدريب حر', () => go(`practice/${id}`), 'قلّب كل البطاقات دون تغيير مواعيدها')),

      h('h2', { class: 'section-title' }, 'الحدود اليومية'),
      h('div', { class: 'group' },
        limitRow('بطاقات جديدة في اليوم', 'newPerDay', 20, { min: 0, max: 500, step: 5 }),
        limitRow('أقصى عدد للمراجعات', 'revPerDay', 200, { min: 0, max: 2000, step: 50 }))));
}
