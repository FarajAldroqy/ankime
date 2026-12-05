import { h, icon, promptSheet, nCards, fmtDays, countPills, todayLabel } from '../ui.js';
import { S, addDeck, saveSettings } from '../store.js';
import { buildQueues, tallies, streakDays } from '../queue.js';
import { addSampleDeck } from '../sample.js';
import { go, refresh } from '../nav.js';

export async function createDeck() {
  const name = await promptSheet({ title: 'مجموعة جديدة', placeholder: 'مثال: مفردات إنجليزية', confirm: 'إنشاء' });
  if (!name) return;
  const deck = addDeck(name);
  go(`deck/${deck.id}`);
}

function isIosBrowserTab() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  return ios && !standalone;
}

function emptyHome() {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty-art', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('h2', null, 'ابدأ بأول مجموعة'),
    h('p', null, 'أنشئ مجموعة وأضف إليها بطاقات: سؤال في وجه وإجابة في الوجه الآخر. سيذكّرك التطبيق بكل بطاقة قبل أن تنساها.'),
    h('button', { class: 'btn primary big', onclick: createDeck }, icon('plus'), 'إنشاء مجموعة'),
    h('button', {
      class: 'btn ghost',
      onclick: () => {
        const deck = addSampleDeck();
        go(`deck/${deck.id}`);
      },
    }, 'جرّب مجموعة تجريبية'));
}

export function homeView() {
  const now = Date.now();
  const q = buildQueues('all', now);
  const due = q.counts.new + q.counts.learn + q.counts.review;
  const doneToday = tallies(now).all.total;
  const streak = streakDays(now);

  const scroll = h('div', { class: 'scroll' });
  const view = h('section', { class: 'view' }, scroll);

  scroll.append(h('header', { class: 'page-head' },
    h('div', null, h('p', { class: 'eyebrow' }, todayLabel()), h('h1', null, 'ذاكرتي')),
    streak > 0 && h('div', { class: 'streak', role: 'img', 'aria-label': `سلسلة المراجعة: ${fmtDays(streak)}` },
      icon('flame', 18), h('b', null, String(streak)))));

  if (!S.durable) {
    scroll.append(h('div', { class: 'banner warn' }, 'تعذّر الوصول إلى التخزين (ربما وضع التصفّح الخاص). لن تُحفظ بطاقاتك بعد إغلاق الصفحة.'));
  }

  if (!S.decks.length) {
    scroll.append(emptyHome());
    return view;
  }

  if (isIosBrowserTab() && !S.settings.hintDismissed) {
    scroll.append(h('div', { class: 'banner' },
      h('span', null, 'لتثبيت التطبيق على الآيفون: اضغط زر المشاركة ', icon('share', 16), ' ثم «إضافة إلى الشاشة الرئيسية».'),
      h('button', {
        class: 'icon-btn sm',
        'aria-label': 'إخفاء',
        onclick: () => {
          saveSettings({ hintDismissed: true });
          refresh();
        },
      }, icon('close', 18))));
  }

  const hero = h('div', { class: 'hero' });
  if (due > 0) {
    hero.append(
      h('div', null,
        h('div', { class: 'hero-kicker' }, 'البطاقات المستحقة اليوم'),
        h('div', { class: 'hero-num' }, String(due))),
      h('div', { class: 'hero-break' },
        h('span', null, `${q.counts.new} جديدة`),
        h('span', null, `${q.counts.learn} قيد التعلّم`),
        h('span', null, `${q.counts.review} للمراجعة`)),
      h('button', { class: 'btn big', onclick: () => go('study/all') }, 'ابدأ المراجعة'));
  } else {
    hero.classList.add('calm');
    hero.append(
      h('div', null,
        h('div', { class: 'hero-kicker' }, doneToday ? 'أنهيت مراجعة اليوم' : 'لا شيء مستحق الآن'),
        h('div', { class: 'hero-title' }, doneToday ? `راجعت ${nCards(doneToday, true)}` : 'أضف بطاقات لتبدأ')),
      h('div', { class: 'hero-break' }, doneToday
        ? 'عُد غداً لتحافظ على سلسلتك، أو تدرّب تدريباً حراً من داخل أي مجموعة.'
        : 'افتح مجموعة وأضف إليها بطاقاتك الأولى.'));
  }
  scroll.append(hero);

  const totals = new Map();
  for (const c of S.cards) totals.set(c.deckId, (totals.get(c.deckId) || 0) + 1);

  scroll.append(
    h('div', { class: 'section-row' },
      h('h2', { class: 'section-title' }, 'المجموعات'),
      h('button', { class: 'chip-btn', onclick: createDeck }, icon('plus', 16), 'مجموعة جديدة')),
    h('div', { class: 'group' }, S.decks.map((d) =>
      h('a', { class: 'row', href: `#/deck/${d.id}` },
        h('span', { class: 'row-main' },
          h('span', { class: 'row-title clip', dir: 'auto' }, d.name),
          h('span', { class: 'row-sub' }, nCards(totals.get(d.id) || 0))),
        countPills(q.perDeck.get(d.id), { mini: true }),
        h('span', { class: 'chev' }, icon('fwd', 18))))));

  return view;
}
