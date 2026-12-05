import { h, icon, topbar, missingView, toast, confirmSheet, selectBox, nCards, fmtDays, fmtDelay } from '../ui.js';
import { S, deckById, addCards, saveCard, deleteCard, resetCard, saveSettings } from '../store.js';
import { dayIndex } from '../scheduler.js';
import { back } from '../nav.js';

const MAX_SIDE = 1280;

/** Reads a picked photo and returns it as a downscaled JPEG data URL. */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function pickImage(onPicked) {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    try {
      onPicked(await shrink(file));
    } catch {
      toast('تعذّرت قراءة الصورة');
    }
  });
  document.body.append(input);
  input.click();
}

function dueText(card) {
  if (card.suspended) return 'معلّقة';
  if (card.state === 'new') return 'جديدة — لم تُدرس بعد';
  if (card.state === 'review') {
    const d = card.due - dayIndex(Date.now());
    return d <= 0 ? 'مستحقة اليوم' : d === 1 ? 'غداً' : `بعد ${fmtDays(d, true)}`;
  }
  const secs = (card.due - Date.now()) / 1000;
  return secs <= 0 ? 'قيد التعلّم — مستحقة الآن' : `قيد التعلّم — بعد ${fmtDelay(secs, true)}`;
}

export function editorView(cardId, params) {
  const editing = cardId ? S.byId.get(cardId) : null;
  if (cardId && !editing) return missingView('البطاقة غير موجودة');
  if (!S.decks.length) return missingView('أنشئ مجموعة أولاً ثم أضف البطاقات');

  const wanted = params ? params.get('deck') : null;
  const f = {
    deckId: editing ? editing.deckId
      : deckById(wanted) ? wanted
        : deckById(S.settings.lastDeck) ? S.settings.lastDeck : S.decks[0].id,
    frontImg: editing ? editing.frontImg : null,
    backImg: editing ? editing.backImg : null,
  };
  let added = 0;

  const grow = (t) => {
    t.style.height = 'auto';
    t.style.height = Math.max(96, t.scrollHeight + 2) + 'px';
  };
  const area = (value, placeholder, label) => {
    const t = h('textarea', { class: 'input', rows: 3, value, placeholder, 'aria-label': label });
    t.addEventListener('input', () => grow(t));
    return t;
  };
  const front = area(editing ? editing.front : '', 'مثال: ما عاصمة اليابان؟', 'الوجه الأمامي');
  const backArea = area(editing ? editing.back : '', 'مثال: طوكيو', 'الوجه الخلفي');
  const reverse = h('input', { type: 'checkbox' });
  const counter = h('p', { class: 'muted small center', hidden: true });
  const slots = { frontImg: h('div', { class: 'img-slot' }), backImg: h('div', { class: 'img-slot' }) };

  function renderSlot(key) {
    const el = slots[key];
    if (f[key]) {
      el.replaceChildren(
        h('img', { class: 'img-thumb', src: f[key], alt: '' }),
        h('button', {
          class: 'chip-btn',
          type: 'button',
          onclick: () => {
            f[key] = null;
            renderSlot(key);
          },
        }, icon('close', 16), 'إزالة الصورة'));
    } else {
      el.replaceChildren(h('button', {
        class: 'chip-btn',
        type: 'button',
        onclick: () => pickImage((data) => {
          f[key] = data;
          renderSlot(key);
        }),
      }, icon('image', 16), 'إضافة صورة'));
    }
  }
  renderSlot('frontImg');
  renderSlot('backImg');

  const dirty = () => (editing
    ? front.value !== editing.front || backArea.value !== editing.back || f.frontImg !== editing.frontImg ||
      f.backImg !== editing.backImg || f.deckId !== editing.deckId
    : !!(front.value.trim() || backArea.value.trim() || f.frontImg || f.backImg));

  const exit = () => back(editing ? 'browse' : `deck/${f.deckId}`);

  async function cancel() {
    if (dirty()) {
      const ok = await confirmSheet({ title: 'تجاهل التغييرات؟', message: 'لم تُحفظ تعديلاتك بعد.', confirm: 'تجاهل', danger: true });
      if (!ok) return;
    }
    exit();
  }

  function save() {
    const a = front.value.trim();
    const b = backArea.value.trim();
    if (!a && !f.frontImg) {
      toast('اكتب الوجه الأمامي للبطاقة');
      front.focus();
      return;
    }
    if (!b && !f.backImg) {
      toast('اكتب الوجه الخلفي للبطاقة');
      backArea.focus();
      return;
    }
    if (editing) {
      Object.assign(editing, { front: a, back: b, frontImg: f.frontImg, backImg: f.backImg, deckId: f.deckId, modified: Date.now() });
      saveCard(editing);
      toast('حُفظت التعديلات');
      exit();
      return;
    }
    const list = [{ deckId: f.deckId, front: a, back: b, frontImg: f.frontImg, backImg: f.backImg }];
    if (reverse.checked) list.push({ deckId: f.deckId, front: b, back: a, frontImg: f.backImg, backImg: f.frontImg });
    addCards(list);
    saveSettings({ lastDeck: f.deckId });
    added += list.length;
    front.value = '';
    backArea.value = '';
    f.frontImg = null;
    f.backImg = null;
    renderSlot('frontImg');
    renderSlot('backImg');
    grow(front);
    grow(backArea);
    counter.hidden = false;
    counter.textContent = `أُضيفت ${nCards(added)} في هذه الجلسة`;
    toast(list.length > 1 ? 'أُضيفت البطاقة ومعكوستها' : 'أُضيفت البطاقة');
    front.focus();
  }

  const body = h('div', { class: 'scroll' },
    h('div', { class: 'field' }, h('span', { class: 'label' }, 'المجموعة'),
      selectBox(S.decks.map((d) => [d.id, d.name]), f.deckId, (v) => { f.deckId = v; }, 'المجموعة')),
    h('div', { class: 'field' }, h('span', { class: 'label' }, 'الوجه الأمامي (السؤال)'), front, slots.frontImg),
    h('div', { class: 'field' }, h('span', { class: 'label' }, 'الوجه الخلفي (الإجابة)'), backArea, slots.backImg));

  if (!editing) {
    body.append(
      h('label', { class: 'group row switch' },
        h('span', { class: 'row-main' },
          h('span', { class: 'row-title' }, 'أضف بطاقة معكوسة أيضاً'),
          h('span', { class: 'row-sub' }, 'بطاقة ثانية تسأل عن الإجابة وتجيب بالسؤال')),
        reverse),
      h('button', { class: 'btn primary big', onclick: save }, 'إضافة البطاقة'),
      counter);
  } else {
    const info = (label, value) => h('div', { class: 'row' },
      h('span', { class: 'row-main' }, label), h('span', { class: 'muted' }, value));
    body.append(
      h('button', { class: 'btn primary big', onclick: save }, 'حفظ التعديلات'),
      h('h2', { class: 'section-title' }, 'حالة البطاقة'),
      h('div', { class: 'group' },
        info('الموعد القادم', dueText(editing)),
        editing.state === 'review' && info('الفاصل الحالي', fmtDays(editing.ivl)),
        info('عدد المراجعات', String(editing.reps)),
        info('مرات النسيان', String(editing.lapses))),
      h('div', { class: 'group' },
        h('button', {
          class: 'row',
          onclick: () => {
            editing.suspended = !editing.suspended;
            saveCard(editing);
            toast(editing.suspended ? 'عُلّقت البطاقة' : 'أُعيد تفعيل البطاقة');
            exit();
          },
        }, h('span', { class: 'row-icon' }, icon(editing.suspended ? 'play' : 'pause')),
        h('span', { class: 'row-main row-title' }, editing.suspended ? 'إعادة تفعيل البطاقة' : 'تعليق البطاقة')),
        editing.state !== 'new' && h('button', {
          class: 'row',
          onclick: async () => {
            const ok = await confirmSheet({ title: 'إعادة ضبط التقدّم؟', message: 'ستعود البطاقة جديدة كأنها لم تُدرس.', confirm: 'إعادة الضبط' });
            if (!ok) return;
            resetCard(editing);
            toast('أُعيد ضبط البطاقة');
            exit();
          },
        }, h('span', { class: 'row-icon' }, icon('reset')), h('span', { class: 'row-main row-title' }, 'إعادة ضبط التقدّم')),
        h('button', {
          class: 'row danger',
          onclick: async () => {
            const ok = await confirmSheet({ title: 'حذف هذه البطاقة؟', message: 'لا يمكن التراجع عن الحذف.', confirm: 'حذف', danger: true });
            if (!ok) return;
            deleteCard(editing.id);
            toast('حُذفت البطاقة');
            exit();
          },
        }, h('span', { class: 'row-icon' }, icon('trash')), h('span', { class: 'row-main row-title' }, 'حذف البطاقة'))));
  }

  const view = h('section', { class: 'view' },
    topbar({
      title: editing ? 'تعديل البطاقة' : 'بطاقة جديدة',
      onBack: cancel,
      backIcon: 'close',
      backLabel: 'إغلاق',
      end: h('button', { class: 'text-btn', onclick: save }, 'حفظ'),
    }),
    body);

  requestAnimationFrame(() => {
    grow(front);
    grow(backArea);
  });
  return view;
}
