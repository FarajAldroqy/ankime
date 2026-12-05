import { h, icon, topbar, toast, selectBox, nCards, nLines } from '../ui.js';
import { S, deckById, addDeck, addCards } from '../store.js';
import { go, back } from '../nav.js';

const SEPS = [['auto', 'تلقائي'], ['\t', 'Tab'], [';', ';'], [',', ','], ['|', '|'], ['=', '='], [' - ', '-']];
const CSV_SEPS = new Set(['\t', ';', ',', '|']);
const NAMED = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ' };

function clean(v) {
  let s = (v || '').trim();
  if (/<[a-z/][^>]*>|&[a-z#0-9]+;/i.test(s)) {
    // exported notes often carry HTML; keep the text only
    s = s.replace(/<br\s*\/?>|<\/(div|p|li)>/gi, '\n');
    s = new DOMParser().parseFromString(s, 'text/html').body.textContent || '';
  }
  return s.trim();
}

/** Delimited text with optional "quoted" fields (which may span lines). */
function parseDelimited(text, sep) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
}

export function parseCards(raw, sep = 'auto') {
  let declared = null;
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').filter((l) => {
    const m = /^#separator:(\w+)/i.exec(l);
    if (m) declared = NAMED[m[1].toLowerCase()] || null;
    return l.trim() && !l.startsWith('#');
  });
  if (sep === 'auto') {
    sep = declared;
    if (!sep) {
      // the candidate found on the most lines wins; earlier ones win ties
      let best = 0;
      sep = '\t';
      for (const s of ['\t', ';', '|', ' - ', '=', ',', '،', ':']) {
        const hits = lines.filter((l) => l.includes(s)).length;
        if (hits > best) {
          best = hits;
          sep = s;
        }
      }
    }
  }
  const rows = CSV_SEPS.has(sep)
    ? parseDelimited(lines.join('\n'), sep)
    : lines.map((l) => {
      const i = l.indexOf(sep);
      return i < 0 ? [l] : [l.slice(0, i), l.slice(i + sep.length)];
    });
  const cards = [];
  let skipped = 0;
  for (const r of rows) {
    const front = clean(r[0]);
    const back = clean(r[1]);
    if (front && back) cards.push({ front, back });
    else if (front || back) skipped++;
  }
  return { cards, skipped };
}

export function importView(params) {
  const wanted = params ? params.get('deck') : null;
  const st = { sep: 'auto', deck: deckById(wanted) ? wanted : S.decks.length ? S.decks[0].id : '__new' };
  let parsed = { cards: [], skipped: 0 };

  const area = h('textarea', {
    class: 'input mono',
    rows: 7,
    dir: 'ltr',
    'aria-label': 'نص البطاقات',
    placeholder: 'apple ; تفاحة\nbook ; كتاب\nwater ; ماء',
    oninput: update,
  });
  const newName = h('input', { class: 'input', type: 'text', placeholder: 'اسم المجموعة الجديدة', maxLength: 80, hidden: st.deck !== '__new' });
  const preview = h('div', { class: 'preview' });
  const submit = h('button', { class: 'btn primary big', disabled: true, onclick: run }, 'استيراد');
  const seps = h('div', { class: 'chips', role: 'group', 'aria-label': 'الفاصل بين السؤال والإجابة' });

  function renderSeps() {
    seps.replaceChildren(...SEPS.map(([value, label]) =>
      h('button', {
        class: 'chip' + (st.sep === value ? ' on' : ''),
        'aria-pressed': String(st.sep === value),
        onclick: () => {
          st.sep = value;
          renderSeps();
          update();
        },
      }, label)));
  }

  function update() {
    parsed = parseCards(area.value, st.sep);
    const n = parsed.cards.length;
    submit.disabled = !n;
    submit.textContent = n ? `استيراد ${nCards(n, true)}` : 'استيراد';
    if (!area.value.trim()) {
      preview.replaceChildren();
      return;
    }
    preview.replaceChildren(h('div', null,
      h('p', { class: 'muted small' },
        n ? `معاينة ${n > 3 ? 'أول 3 من ' : ''}${nCards(n, true)}` : 'لم أتعرّف على أي بطاقة. تأكد من الفاصل بين السؤال والإجابة.',
        n && parsed.skipped ? ` · سيُتجاهل ${nLines(parsed.skipped)} بلا إجابة` : ''),
      n > 0 && h('div', { class: 'group' }, parsed.cards.slice(0, 3).map((c) =>
        h('div', { class: 'row' }, h('span', { class: 'row-main' },
          h('span', { class: 'row-title clip', dir: 'auto' }, c.front),
          h('span', { class: 'row-sub clip', dir: 'auto' }, c.back)))))));
  }

  function pickFile() {
    const input = h('input', { type: 'file', accept: '.txt,.csv,.tsv,text/plain,text/csv', hidden: true });
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      area.value = await file.text();
      update();
    });
    document.body.append(input);
    input.click();
  }

  function run() {
    if (!parsed.cards.length) return;
    let deckId = st.deck;
    if (deckId === '__new') {
      const name = newName.value.trim();
      if (!name) {
        toast('اكتب اسم المجموعة الجديدة');
        newName.focus();
        return;
      }
      deckId = addDeck(name).id;
    }
    addCards(parsed.cards.map((c) => ({ ...c, deckId })));
    toast(`استُوردت ${nCards(parsed.cards.length)}`);
    go(`deck/${deckId}`, { replace: true });
  }

  renderSeps();
  return h('section', { class: 'view' },
    topbar({ title: 'استيراد من نص', onBack: () => back('settings') }),
    h('div', { class: 'scroll' },
      h('p', { class: 'muted' }, 'بطاقة في كل سطر: السؤال، ثم فاصل، ثم الإجابة. يمكنك لصق قائمة أو اختيار ملف نصي (مثل ملف مُصدَّر بصيغة نص من برامج البطاقات الأخرى).'),
      h('div', { class: 'field' }, area,
        h('div', { class: 'img-slot' }, h('button', { class: 'chip-btn', onclick: pickFile }, icon('upload', 16), 'اختيار ملف'))),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'الفاصل بين السؤال والإجابة'), seps),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'إلى المجموعة'),
        selectBox([...S.decks.map((d) => [d.id, d.name]), ['__new', '＋ مجموعة جديدة…']], st.deck, (v) => {
          st.deck = v;
          newName.hidden = v !== '__new';
          if (v === '__new') newName.focus();
        }, 'المجموعة'),
        newName),
      preview,
      submit));
}
