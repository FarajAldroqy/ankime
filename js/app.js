import { S, init, onStoreError } from './store.js';
import { setRenderer, currentPath, track } from './nav.js';
import { h, icon, toast, applyTheme } from './ui.js';
import { homeView } from './views/home.js';
import { deckView } from './views/deck.js';
import { studyView } from './views/study.js';
import { editorView } from './views/editor.js';
import { browseView } from './views/browse.js';
import { statsView } from './views/stats.js';
import { settingsView } from './views/settings.js';
import { importView } from './views/importer.js';

const TABS = [
  ['home', '', 'decks', 'المجموعات'],
  ['browse', 'browse', 'cards', 'البطاقات'],
  ['stats', 'stats', 'chart', 'الإحصائيات'],
  ['settings', 'settings', 'sliders', 'الإعدادات'],
];

const ROUTES = [
  { re: /^$/, tab: 'home', view: () => homeView() },
  { re: /^deck\/([^/]+)$/, view: (id) => deckView(id) },
  { re: /^study\/([^/]+)$/, view: (id) => studyView(id, false) },
  { re: /^practice\/([^/]+)$/, view: (id) => studyView(id, true) },
  { re: /^add$/, view: (params) => editorView(null, params) },
  { re: /^edit\/([^/]+)$/, view: (id, params) => editorView(id, params) },
  { re: /^import$/, view: (params) => importView(params) },
  { re: /^browse$/, tab: 'browse', view: () => browseView() },
  { re: /^stats$/, tab: 'stats', view: () => statsView() },
  { re: /^settings$/, tab: 'settings', view: () => settingsView() },
];

const viewRoot = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
let current = null;
let currentTab = null;

tabbar.append(...TABS.map(([key, path, ic, label]) =>
  h('a', { href: '#/' + path, 'data-tab': key }, icon(ic, 24), h('span', null, label))));

function render({ still = false } = {}) {
  const [path, qs = ''] = currentPath().split('?');
  let route = ROUTES[0];
  let args = [];
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) {
      route = r;
      args = m.slice(1).map(decodeURIComponent);
      break;
    }
  }
  const keepScroll = still && current ? (current.querySelector('.scroll') || {}).scrollTop : 0;
  if (current && current._destroy) current._destroy();
  if (!still) document.querySelectorAll('.sheet-wrap').forEach((n) => n.remove());

  const el = route.view(...args, new URLSearchParams(qs));
  if (still) el.classList.add('still');
  current = el;
  currentTab = route.tab || null;
  viewRoot.replaceChildren(el);
  if (keepScroll) {
    const sc = el.querySelector('.scroll');
    if (sc) sc.scrollTop = keepScroll;
  }
  tabbar.hidden = !route.tab;
  for (const a of tabbar.children) {
    if (a.dataset.tab === route.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

async function start() {
  await init();
  applyTheme(S.settings.theme || 'auto');
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(S.settings.theme || 'auto'));
  onStoreError(() => toast('تعذّر حفظ التغيير الأخير على هذا الجهاز'));

  document.addEventListener('touchstart', () => {}, { passive: true }); // lets iOS apply :active styles

  setRenderer(render);
  window.addEventListener('hashchange', () => {
    track();
    render();
  });
  track();
  render();

  // Counts go stale while the app sits in the background (a new day, cards coming due).
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && currentTab && !document.querySelector('.sheet-wrap')) render({ still: true });
  });

  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || local)) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker', e));
  }
}

start();
