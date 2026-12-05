import { h, nCards, nReviews, dayLabel, weekdayShort, dayOfMonth } from '../ui.js';
import { S } from '../store.js';
import { dayIndex } from '../scheduler.js';
import { tallies, streakDays } from '../queue.js';

const MATURE_DAYS = 21;

function niceMax(v) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 4, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const tile = (label, value) =>
  h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value' }, value));

/**
 * Single-series column chart. Tapping, hovering or focusing a column selects it:
 * the value appears on its cap and the full label in the readout.
 */
function barChart({ title, data, selected, xLabel, tip }) {
  const max = niceMax(Math.max(...data.map((d) => d.n)));
  const readout = h('div', { class: 'chart-readout', 'aria-live': 'polite' });
  const cols = data.map((d, i) =>
    h('button', {
      class: 'col' + (d.n ? '' : ' zero'),
      'aria-label': tip(d),
      onclick: () => select(i),
      onmouseenter: () => select(i),
      onfocus: () => select(i),
    }, h('span', { class: 'bar-fill', style: { height: d.n ? Math.max(3, (d.n / max) * 100) + '%' : '' } },
      h('span', { class: 'cap' }, String(d.n)))));

  function select(i) {
    cols.forEach((c, j) => c.classList.toggle('sel', i === j));
    readout.textContent = tip(data[i]);
  }
  select(selected);

  return h('div', { class: 'chart-card' },
    h('div', { class: 'chart-head' }, h('h3', { class: 'chart-title' }, title), readout),
    h('div', { class: 'plot' },
      h('div', { class: 'grid-layer', 'aria-hidden': 'true' }, [1, 0.5, 0].map((f) =>
        h('div', { class: 'gridline', style: { bottom: f * 100 + '%' } }, h('span', null, String(max * f))))),
      h('div', { class: 'cols' }, cols)),
    h('div', { class: 'xlabels', 'aria-hidden': 'true' }, data.map((d) => h('span', null, xLabel(d)))));
}

function stateBreakdown(st) {
  const parts = [
    ['جديدة', st.new, 's1'],
    ['قيد التعلّم', st.learn, 's2'],
    ['حديثة', st.young, 's3'],
    ['راسخة', st.mature, 's4'],
    ['معلّقة', st.off, 's-off'],
  ];
  const total = parts.reduce((n, p) => n + p[1], 0);
  const summary = parts.filter((p) => p[1]).map((p) => `${p[0]} ${p[1]}`).join('، ');
  return h('div', { class: 'chart-card' },
    h('div', { class: 'chart-head' },
      h('h3', { class: 'chart-title' }, 'حالة البطاقات'),
      h('div', { class: 'chart-readout' }, nCards(total))),
    total > 0 && h('div', { class: 'seg-bar', role: 'img', 'aria-label': summary },
      parts.filter((p) => p[1]).map((p) => h('i', { style: { flexGrow: p[1], background: `var(--${p[2]})` } }))),
    h('div', { class: 'legend' }, parts.map((p) =>
      h('div', { class: p[1] ? '' : 'zero' },
        h('i', { class: 'dot', style: { background: `var(--${p[2]})` } }), h('span', null, p[0]), h('b', null, String(p[1]))))),
    h('p', { class: 'muted small' }, `الراسخة: بطاقات تجاوز فاصل مراجعتها ${MATURE_DAYS} يوماً. الحديثة: دون ذلك.`));
}

export function statsView() {
  const now = Date.now();
  const today = dayIndex(now);
  const t = tallies(now).all;

  const perDay = new Map();
  let reviews30 = 0;
  let passed30 = 0;
  for (const l of S.logs) {
    const d = dayIndex(l.ts);
    perDay.set(d, (perDay.get(d) || 0) + 1);
    if (d > today - 30 && l.prev === 'review') {
      reviews30++;
      if (l.rating > 1) passed30++;
    }
  }
  const history = Array.from({ length: 14 }, (_, i) => ({ day: today - 13 + i, n: perDay.get(today - 13 + i) || 0 }));

  const st = { new: 0, learn: 0, young: 0, mature: 0, off: 0 };
  const forecast = Array.from({ length: 7 }, (_, i) => ({ day: today + i, n: 0 }));
  for (const c of S.cards) {
    if (c.suspended) {
      st.off++;
      continue;
    }
    if (c.state === 'new') {
      st.new++;
      continue;
    }
    let ahead;
    if (c.state === 'review') {
      if (c.ivl >= MATURE_DAYS) st.mature++;
      else st.young++;
      ahead = c.due - today;
    } else {
      st.learn++;
      ahead = dayIndex(c.due) - today;
    }
    ahead = Math.max(0, ahead);
    if (ahead < 7) forecast[ahead].n++;
  }

  const streak = streakDays(now);
  const minutes = Math.round(t.timeMs / 60000);

  const scroll = h('div', { class: 'scroll' },
    h('header', { class: 'page-head' }, h('h1', null, 'الإحصائيات')),
    h('div', { class: 'tiles' },
      tile('أجبت اليوم', String(t.total)),
      tile('أيام متتالية', String(streak)),
      tile('نسبة التذكّر', reviews30 ? Math.round((passed30 / reviews30) * 100) + '%' : '—'),
      tile('صحيحة اليوم', t.total ? Math.round((t.correct / t.total) * 100) + '%' : '—'),
      tile('وقت اليوم', t.timeMs >= 60000 ? `${minutes} د` : t.total ? `${Math.max(1, Math.round(t.timeMs / 1000))} ث` : '—'),
      tile('كل الإجابات', String(S.logs.length))),
    barChart({
      title: 'الإجابات · آخر 14 يوماً',
      data: history,
      selected: history.length - 1,
      xLabel: (d) => String(dayOfMonth(d.day)),
      tip: (d) => `${dayLabel(d.day, today)}: ${nReviews(d.n)}`,
    }),
    barChart({
      title: 'المستحق · الأيام السبعة القادمة',
      data: forecast,
      selected: 0,
      xLabel: (d) => (d.day === today ? 'اليوم' : d.day === today + 1 ? 'غداً' : weekdayShort(d.day)),
      tip: (d) => `${dayLabel(d.day, today)}: ${nCards(d.n)}`,
    }),
    stateBreakdown(st),
    h('p', { class: 'muted small center' }, 'نسبة التذكّر محسوبة على مراجعات آخر 30 يوماً. المستحق لا يشمل البطاقات الجديدة التي لم تبدأ دراستها.'));

  return h('section', { class: 'view' }, scroll);
}
