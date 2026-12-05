// DOM helpers, shared widgets and Arabic formatting.

import { back } from './nav.js';

const PROPS = new Set([
  'value', 'checked', 'disabled', 'selected', 'hidden', 'type', 'placeholder', 'rows', 'src', 'alt',
  'href', 'id', 'name', 'accept', 'tabIndex', 'dir', 'title', 'maxLength', 'enterKeyHint',
  'autocomplete', 'inputMode', 'download', 'htmlFor',
]);

/** h('div', { class: 'x', onclick: fn }, child, 'text', [more]) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const kid of kids) {
    if (kid == null || kid === false) continue;
    if (Array.isArray(kid)) append(el, kid);
    else el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
}

// ---- icons ------------------------------------------------------------------
// The interface is right-to-left: "back" points right, "fwd" points left.

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M9 5l7 7-7 7"/>',
  fwd: '<path d="M15 5l-7 7 7 7"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  decks: '<rect x="4" y="9" width="16" height="11" rx="2.5"/><path d="M6.5 6h11M9 3h6"/>',
  cards: '<rect x="3.5" y="6.5" width="12" height="14.5" rx="2.5"/><path d="M8 3.5h10a2.5 2.5 0 012.5 2.5v11"/>',
  chart: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="M20 15l-4.5-4.5L7 19"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3.2 2-4.2.3 1.6 1 2.6 2 3.2.2-3-.5-5.5 1-9z"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M8 5l11 7-11 7V5z"/>',
  reset: '<path d="M5 12a7 7 0 107-7H7"/><path d="M10 2L7 5l3 3"/>',
  shuffle: '<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c1.6 0 2.7-1 3.6-2.4M13.4 9.4C14.3 8 15.4 7 17 7h3M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5"/>',
  text: '<path d="M5 6h14M5 10h14M5 14h9M5 18h6"/>',
  share: '<path d="M12 15V4M8 7.5L12 4l4 3.5M7 11H5.5v9h13v-9H17"/>',
  sparkle: '<path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8L12 4z"/>',
};

export function icon(name, size = 22) {
  const s = document.createElement('span');
  s.className = 'ic';
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML =
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
    `stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return s;
}

// ---- sheets, dialogs, toasts ------------------------------------------------

const overlays = () => document.getElementById('overlays');

/**
 * Opens a modal sheet. `build(close)` returns its content; the promise
 * resolves with whatever is passed to `close` (undefined when dismissed).
 */
export function sheet(build, { top = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    if (toastEl) toastEl.remove();
    const close = (value) => {
      if (done) return;
      done = true;
      wrap.classList.remove('open');
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => wrap.remove(), 280);
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(undefined);
      }
    };
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' });
    const wrap = h('div', { class: 'sheet-wrap' + (top ? ' top' : '') },
      h('div', { class: 'backdrop', onclick: () => close(undefined) }), panel);
    if (!top) panel.append(h('div', { class: 'grabber' }));
    panel.append(build(close));
    overlays().append(wrap);
    document.addEventListener('keydown', onKey, true);
    void wrap.offsetWidth; // commit the closed state so the transition runs
    wrap.classList.add('open');
  });
}

export function actionSheet(title, items) {
  return sheet((close) => h('div', null,
    title && h('h2', { dir: 'auto' }, title),
    h('div', { class: 'group' }, items.map((it) =>
      h('button', { class: 'row' + (it.danger ? ' danger' : ''), onclick: () => close(it.value) },
        it.icon && h('span', { class: 'row-icon' }, icon(it.icon)),
        h('span', { class: 'row-main row-title' }, it.label)))),
    h('button', { class: 'btn', onclick: () => close(undefined) }, 'إلغاء')));
}

export function confirmSheet({ title, message, confirm = 'تأكيد', danger = false }) {
  return sheet((close) => h('div', null,
    h('h2', null, title),
    message && h('p', null, message),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn', onclick: () => close(false) }, 'إلغاء'),
      h('button', { class: 'btn ' + (danger ? 'danger-solid' : 'primary'), onclick: () => close(true) }, confirm)))).then(Boolean);
}

export function promptSheet({ title, value = '', placeholder = '', confirm = 'حفظ' }) {
  let input;
  const result = sheet((close) => {
    input = h('input', {
      class: 'input', type: 'text', value, placeholder, maxLength: 80, enterKeyHint: 'done', autocomplete: 'off',
    });
    const submit = (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (v) close(v);
      else input.focus();
    };
    return h('form', { onsubmit: submit },
      h('h2', null, title),
      input,
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => close(null) }, 'إلغاء'),
        h('button', { class: 'btn primary', type: 'submit' }, confirm)));
  }, { top: true });
  // focus inside the tap that opened us, otherwise iOS keeps the keyboard closed
  input.focus();
  input.select();
  return result.then((v) => v || null);
}

let toastEl = null;
let toastTimer = 0;

export function toast(msg, { action, onAction, ms = 2600 } = {}) {
  if (toastEl) toastEl.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' },
    h('span', null, msg),
    action && h('button', { onclick: () => { el.remove(); onAction(); } }, action));
  toastEl = el;
  overlays().append(el);
  toastTimer = setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, ms);
}

// ---- shared view pieces -----------------------------------------------------

export function topbar({ title, onBack, backIcon = 'back', backLabel = 'رجوع', end }) {
  return h('header', { class: 'bar' },
    h('div', { class: 'bar-side' },
      onBack && h('button', { class: 'icon-btn', 'aria-label': backLabel, onclick: onBack }, icon(backIcon))),
    h('h1', { dir: 'auto' }, title),
    h('div', { class: 'bar-side end' }, end));
}

export function missingView(message) {
  return h('section', { class: 'view' },
    topbar({ title: '', onBack: () => back('') }),
    h('div', { class: 'scroll' }, h('div', { class: 'empty' }, h('h2', null, message),
      h('button', { class: 'btn tonal', onclick: () => back('') }, 'العودة إلى الرئيسية'))));
}

const COUNT_KINDS = [['new', 'new', 'جديدة'], ['learn', 'learn', 'قيد التعلّم'], ['rev', 'review', 'للمراجعة']];

/** The three due counters: a coloured dot beside each number. */
export function countPills(c, { active = null, mini = false } = {}) {
  return h('span', { class: 'counts' + (mini ? ' mini' : '') }, COUNT_KINDS.map(([k, field, label]) =>
    h('span', {
      class: `cnt cnt-${k}` + (c[field] ? '' : ' zero') + (active === k ? ' on' : ''),
      title: label,
      'aria-label': `${label}: ${c[field]}`,
    }, h('i'), String(c[field]))));
}

export function stepper(value, { min, max, step, label, onChange }) {
  const out = h('output', null, String(value));
  const bump = (dir) => () => {
    const v = Math.min(max, Math.max(min, value + dir * step));
    if (v === value) return;
    value = v;
    out.textContent = String(v);
    onChange(v);
  };
  return h('div', { class: 'stepper', role: 'group', 'aria-label': label },
    h('button', { 'aria-label': 'إنقاص', onclick: bump(-1) }, '−'),
    out,
    h('button', { 'aria-label': 'زيادة', onclick: bump(1) }, '+'));
}

export function selectBox(options, value, onChange, label) {
  const sel = h('select', { class: 'input', 'aria-label': label, onchange: () => onChange(sel.value) },
    options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
  return h('div', { class: 'select-wrap' }, sel, icon('fwd', 16));
}

// ---- theme ------------------------------------------------------------------

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  try { localStorage.setItem('theme', theme); } catch { /* private mode */ }
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#14161a' : '#f4f1ea';
}

// ---- Arabic formatting ------------------------------------------------------

const LOC = 'ar-u-ca-gregory-nu-latn';

function plural(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  const m = n % 100;
  return m >= 3 && m <= 10 ? `${n} ${few}` : `${n} ${many}`;
}

const trim1 = (x) => String(Math.round(x * 10) / 10);

// `obl`: the word is an object or follows a preposition (only the dual form changes)
export const nCards = (n, obl) => (n === 0 ? 'لا بطاقات' : plural(n, 'بطاقة واحدة', obl ? 'بطاقتين' : 'بطاقتان', 'بطاقات', 'بطاقة'));
export const nReviews = (n) => (n === 0 ? 'لا مراجعات' : plural(n, 'مراجعة واحدة', 'مراجعتان', 'مراجعات', 'مراجعة'));
export const nLines = (n) => plural(n, 'سطر واحد', 'سطران', 'أسطر', 'سطراً');
export const nMinutes = (n, obl) => plural(n, 'دقيقة', obl ? 'دقيقتين' : 'دقيقتان', 'دقائق', 'دقيقة');

export function fmtDays(n, obl) {
  n = Math.max(1, Math.round(n));
  if (n < 30) return plural(n, 'يوم', obl ? 'يومين' : 'يومان', 'أيام', 'يوماً');
  if (n < 365) return `${trim1(n / 30)} شهر`;
  return `${trim1(n / 365)} سنة`;
}

export function fmtDelay(secs, obl) {
  if (secs < 60) return 'ثوانٍ';
  if (secs < 3600) return nMinutes(Math.round(secs / 60), obl);
  if (secs < 86400) return plural(Math.round(secs / 3600), 'ساعة', obl ? 'ساعتين' : 'ساعتان', 'ساعات', 'ساعة');
  return fmtDays(secs / 86400, obl);
}

export const todayLabel = () =>
  new Intl.DateTimeFormat(LOC, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

/** Human name for a study-day index, relative to `today`. */
export function dayLabel(idx, today) {
  if (idx === today) return 'اليوم';
  if (idx === today - 1) return 'أمس';
  if (idx === today + 1) return 'غداً';
  return new Intl.DateTimeFormat(LOC, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(idx * 86400000));
}

export const weekdayShort = (idx) =>
  new Intl.DateTimeFormat(LOC, { weekday: 'short', timeZone: 'UTC' }).format(new Date(idx * 86400000)).replace(/^ال/, '');

export const dayOfMonth = (idx) => new Date(idx * 86400000).getUTCDate();

export function agoLabel(ts) {
  if (!ts) return 'لم تُنشأ بعد';
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (days < 1) return 'اليوم';
  return 'منذ ' + fmtDays(days, true);
}

/** Loose matching for Arabic search: ignores diacritics and common letter variants. */
export function fold(s) {
  return s
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}
