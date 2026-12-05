import { h, icon, sheet, confirmSheet, toast, applyTheme, nCards, agoLabel } from '../ui.js';
import { S, exportData, readBackup, importData, wipe, saveSettings } from '../store.js';
import { addSampleDeck } from '../sample.js';
import { go, refresh } from '../nav.js';

const VERSION = '1.0';

async function exportBackup() {
  const name = `dhakirati-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(exportData())], name, { type: 'application/json' });
  const done = () => {
    saveSettings({ lastBackup: Date.now() });
    refresh();
  };
  // On phones the share sheet is the reliable way to save a file ("Save to Files").
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      done();
    } catch (e) {
      if (e.name !== 'AbortError') toast('تعذّرت مشاركة الملف');
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
  done();
}

function pickBackup() {
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    let data;
    try {
      data = readBackup(JSON.parse(await file.text()));
    } catch {
      toast('هذا الملف ليس نسخة احتياطية صالحة');
      return;
    }
    const summary = `في الملف ${nCards(data.cards.length)} ضمن ${data.decks.length} مجموعة.`;
    let mode = 'replace';
    if (S.decks.length) {
      mode = await sheet((close) => h('div', null,
        h('h2', null, 'استيراد النسخة الاحتياطية'),
        h('p', null, summary + ' كيف تريد استيرادها؟'),
        h('div', { class: 'group' },
          h('button', { class: 'row', onclick: () => close('merge') },
            h('span', { class: 'row-main' },
              h('span', { class: 'row-title' }, 'دمج مع بياناتي الحالية'),
              h('span', { class: 'row-sub' }, 'يُضاف ما ليس موجوداً فقط، ولا يُحذف شيء'))),
          h('button', { class: 'row danger', onclick: () => close('replace') },
            h('span', { class: 'row-main' },
              h('span', { class: 'row-title' }, 'استبدال كل بياناتي'),
              h('span', { class: 'row-sub' }, 'تُحذف البيانات الحالية وتحلّ النسخة مكانها')))),
        h('button', { class: 'btn', onclick: () => close(undefined) }, 'إلغاء')));
      if (!mode) return;
    }
    const res = await importData(data, mode);
    toast(mode === 'merge' ? `أُضيفت ${nCards(res.cards)}` : `استُعيدت ${nCards(res.cards)}`);
    refresh();
  });
  document.body.append(input);
  input.click();
}

async function wipeAll() {
  const ok = await confirmSheet({
    title: 'حذف كل البيانات؟',
    message: `ستُحذف كل المجموعات و${nCards(S.cards.length)} وسجلّ المراجعة نهائياً من هذا الجهاز.`,
    confirm: 'حذف الكل',
    danger: true,
  });
  if (!ok) return;
  await wipe();
  toast('حُذفت كل البيانات');
  go('');
}

const row = (ic, title, sub, onclick, cls = '') =>
  h('button', { class: 'row ' + cls, onclick },
    h('span', { class: 'row-icon' }, icon(ic)),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), sub && h('span', { class: 'row-sub' }, sub)));

export function settingsView() {
  const theme = S.settings.theme || 'auto';
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'المظهر' },
    [['auto', 'تلقائي'], ['light', 'فاتح'], ['dark', 'داكن']].map(([key, label]) =>
      h('button', {
        class: theme === key ? 'on' : '',
        'aria-pressed': String(theme === key),
        onclick: () => {
          saveSettings({ theme: key });
          applyTheme(key);
          refresh();
        },
      }, label)));

  const scroll = h('div', { class: 'scroll' },
    h('header', { class: 'page-head' }, h('h1', null, 'الإعدادات')),

    h('h2', { class: 'section-title' }, 'المظهر'),
    seg,

    h('h2', { class: 'section-title' }, 'النسخ الاحتياطي'),
    h('div', { class: 'group' },
      row('download', 'تصدير نسخة احتياطية', `آخر نسخة: ${agoLabel(S.settings.lastBackup)}`, exportBackup),
      row('upload', 'استيراد نسخة احتياطية', 'ملف ‎.json‎ صدّرته من هذا التطبيق', pickBackup)),
    h('p', { class: 'muted small' }, 'بطاقاتك محفوظة على هذا الجهاز فقط. صدّر نسخة بين حين وآخر واحفظها في «الملفات» أو iCloud حتى لا تفقدها.'),

    h('h2', { class: 'section-title' }, 'البطاقات'),
    h('div', { class: 'group' },
      row('text', 'استيراد بطاقات من نص', 'الصق قائمة أو اختر ملفاً نصياً', () => go('import')),
      row('sparkle', 'إضافة المجموعة التجريبية', 'عواصم العالم — 12 بطاقة', () => {
        const deck = addSampleDeck();
        go(`deck/${deck.id}`);
      })),

    !standalone && h('h2', { class: 'section-title' }, 'التثبيت على الآيفون'),
    !standalone && h('ol', { class: 'steps' },
      h('li', null, 'افتح هذه الصفحة في Safari.'),
      h('li', null, 'اضغط زر المشاركة ', icon('share', 16), ' أسفل الشاشة.'),
      h('li', null, 'اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».'),
      h('li', null, 'افتح التطبيق من أيقونته — يعمل بعدها دون إنترنت.')),

    h('h2', { class: 'section-title' }, 'منطقة الخطر'),
    h('div', { class: 'group' }, row('trash', 'حذف كل البيانات', null, wipeAll, 'danger')),

    h('p', { class: 'muted small center' }, `ذاكرتي · الإصدار ${VERSION}`));

  return h('section', { class: 'view' }, scroll);
}
