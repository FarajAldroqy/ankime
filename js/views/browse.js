import { h, icon, selectBox, nCards, fmtDays, fold } from '../ui.js';
import { S, deckById } from '../store.js';
import { dayIndex } from '../scheduler.js';
import { go } from '../nav.js';

const PAGE = 100;
// Remembered across visits so coming back from the editor lands where you were.
const st = { q: '', deck: 'all', state: 'all', limit: PAGE, scroll: 0 };

export function setBrowseDeck(deckId) {
  Object.assign(st, { q: '', deck: deckId, state: 'all', limit: PAGE, scroll: 0 });
}

const STATE_FILTERS = [
  ['all', 'الكل', () => true],
  ['new', 'جديدة', (c) => !c.suspended && c.state === 'new'],
  ['learn', 'قيد التعلّم', (c) => !c.suspended && (c.state === 'learn' || c.state === 'relearn')],
  ['review', 'للمراجعة', (c) => !c.suspended && c.state === 'review'],
  ['off', 'معلّقة', (c) => c.suspended],
];

function badge(card, today) {
  let dot = 's3';
  let text;
  if (card.suspended) [dot, text] = ['s-off', 'معلّقة'];
  else if (card.state === 'new') [dot, text] = ['s1', 'جديدة'];
  else if (card.state === 'review') {
    const d = card.due - today;
    text = d <= 0 ? 'اليوم' : d === 1 ? 'غداً' : `بعد ${fmtDays(d, true)}`;
  } else [dot, text] = ['s2', 'تعلّم'];
  return h('span', { class: 'badge' }, h('i', { class: 'dot', style: { background: `var(--${dot})` } }), text);
}

export function browseView() {
  if (st.deck !== 'all' && !deckById(st.deck)) st.deck = 'all';

  const list = h('div', { class: 'group' });
  const count = h('p', { class: 'muted small' });
  const empty = h('div', { class: 'empty', hidden: true });
  const more = h('button', {
    class: 'btn',
    hidden: true,
    onclick: () => {
      st.limit += PAGE;
      renderList();
    },
  }, 'عرض المزيد');
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'تصفية حسب الحالة' });

  function renderChips() {
    chips.replaceChildren(...STATE_FILTERS.map(([key, label]) =>
      h('button', {
        class: 'chip' + (st.state === key ? ' on' : ''),
        'aria-pressed': String(st.state === key),
        onclick: () => {
          st.state = key;
          st.limit = PAGE;
          renderChips();
          renderList();
        },
      }, label)));
  }

  function renderList() {
    const today = dayIndex(Date.now());
    const needle = fold(st.q.trim());
    const match = STATE_FILTERS.find((x) => x[0] === st.state)[2];
    const rows = S.cards.filter((c) =>
      (st.deck === 'all' || c.deckId === st.deck) && match(c) &&
      (!needle || fold(c.front).includes(needle) || fold(c.back).includes(needle)));
    count.textContent = rows.length ? nCards(rows.length) : '';
    list.hidden = !rows.length;
    more.hidden = rows.length <= st.limit;
    empty.hidden = !!rows.length;
    if (!rows.length) {
      const filtered = needle || st.state !== 'all' || st.deck !== 'all';
      empty.replaceChildren(
        h('h2', null, filtered ? 'لا نتائج مطابقة' : 'لا توجد بطاقات بعد'),
        h('p', null, filtered ? 'جرّب كلمة أخرى أو غيّر التصفية.' : 'أضف أول بطاقة من داخل أي مجموعة.'));
    }
    list.replaceChildren(...rows.slice(0, st.limit).map((c) =>
      h('a', { class: 'row', href: `#/edit/${c.id}` },
        h('span', { class: 'row-main' },
          h('span', { class: 'row-title clip', dir: 'auto' }, c.front || 'صورة'),
          h('span', { class: 'row-sub clip', dir: 'auto' }, c.back || 'صورة')),
        badge(c, today))));
  }

  const search = h('input', {
    class: 'input',
    type: 'search',
    value: st.q,
    placeholder: 'ابحث في البطاقات',
    'aria-label': 'بحث',
    enterKeyHint: 'search',
    autocomplete: 'off',
    oninput: () => {
      st.q = search.value;
      st.limit = PAGE;
      renderList();
    },
  });

  const scroll = h('div', { class: 'scroll' },
    h('header', { class: 'page-head' },
      h('h1', null, 'البطاقات'),
      S.decks.length > 0 && h('button', {
        class: 'icon-btn filled',
        'aria-label': 'بطاقة جديدة',
        onclick: () => go(st.deck === 'all' ? 'add' : `add?deck=${st.deck}`),
      }, icon('plus'))),
    h('div', { class: 'search' }, icon('search', 18), search),
    S.decks.length > 1 && selectBox(
      [['all', 'كل المجموعات'], ...S.decks.map((d) => [d.id, d.name])], st.deck,
      (v) => {
        st.deck = v;
        st.limit = PAGE;
        renderList();
      }, 'المجموعة'),
    chips,
    count,
    list,
    empty,
    more);
  scroll.addEventListener('scroll', () => { st.scroll = scroll.scrollTop; }, { passive: true });

  renderChips();
  renderList();
  requestAnimationFrame(() => { scroll.scrollTop = st.scroll; });
  return h('section', { class: 'view' }, scroll);
}
