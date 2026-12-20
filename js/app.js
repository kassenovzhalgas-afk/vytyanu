/* «Вытяну?» — интерфейс. Математика — в core.js, тексты на русском и казахском — в i18n.js. */
(() => {
'use strict';
const C = window.VytyanuCore, I = window.VytyanuI18n;
const KEY = 'vytyanu.v1';   // тот же ключ, что в v3: после обновления оценки ученика не пропадают
const RULES = { ru: 'https://adilet.zan.kz/rus/docs/V080005191_', kk: 'https://adilet.zan.kz/kaz/docs/V080005191_' };
const TABS = ['subj', 'plan', 'how'];

/* ================= Состояние ================= */
const defaultLang = () => (/^kk/i.test(navigator.language || '') ? 'kk' : 'ru');
const today = () => C.isoDate(new Date());
const newDemo = (lang) => Object.assign(C.demo(I.DEMO_NAMES[lang], today()), { lang });
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') {
        const st = C.clean(d, defaultLang());
        // нетронутый пример пересобираем, чтобы даты СОч всегда были «на этой неделе»
        if (st.demo) {
          return Object.assign(newDemo(st.lang), {
            hours: st.hours, rate: st.rate, w: st.w, preset: st.preset, cur: /^demo\d$/.test(st.cur) ? st.cur : 'demo0'
          });
        }
        return st;
      }
    }
  } catch (e) { /* хранилище недоступно или данные битые — начинаем с примера */ }
  return newDemo(defaultLang());
}
let state = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* приватный режим: просто не запоминаем */ } }
// то, что не нужно хранить: открытый экран, положение ползунка «а если», раскрытые пояснения
const ui = { tab: 'subj', open: false, pushed: false, whatIf: {}, mark: '', undo: null, foList: false, install: null, imp: null, ex: {}, ask: null, live: '', canvas: null };

/* ================= Тексты и форматы ================= */
function t(k, ...a) {
  const L = I.T[state.lang] || I.T.ru;
  const v = k in L ? L[k] : I.T.ru[k];
  if (v === undefined) return k;
  return typeof v === 'function' ? v(...a) : v;
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 1) => { const k = 10 ** d; return String(Math.round(n * k) / k).replace('.', ','); };
const hrs = (u) => fmt(u * C.STEP);                 // получасы -> «3,5»
const qg = I.qg;
const nameOf = (s) => (s.name.trim() || t('untitled'));
const analyze = (s) => C.analyze(s, state.w);
const cur = () => state.subjects.find((s) => s.id === state.cur) || null;
const plan = () => C.hoursPlan(state.subjects, state.w, state.hours, state.rate);
const narrow = () => matchMedia('(max-width: 759px)').matches;
const pct = (v, m) => (m > 0 ? Math.min(100, Math.max(0, v / m * 100)) : 0).toFixed(2) + '%';
// Мини-ответ над редактором: появляется, когда большой ответ уехал вверх (на узком экране, где колонки не рядом)
function peekCheck() {
  const p = $('#peek'), v = $('#result .verdict'), bar = $('.bar');
  if (!p) return;
  const on = !!v && ui.tab === 'subj' && !matchMedia('(min-width: 1100px)').matches && v.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom + 4;
  p.classList.toggle('show', on);
}

function dLabel(iso) { const d = C.parseISO(iso); return d ? t('date', d.getDate(), d.getMonth()) : ''; }
function sochWhen(iso) { return t('sochWhen', C.daysBetween(today(), iso), dLabel(iso)); }
function dayLabel(iso) {
  const n = C.daysBetween(today(), iso), d = C.parseISO(iso);
  if (n === 0) return t('dayToday');
  if (n === 1) return t('dayTomorrow');
  return t('wd', d.getDay()) + ', ' + dLabel(iso);
}

/* ================= Значки ================= */
// Оценка, обведённая красной ручкой учителя: кольцо и цифра нарисованы от руки одной линией
const RING = 'M52 9C79 8 94 28 92 53C90 79 67 93 46 91C21 89 7 70 9 47C11 24 31 10 61 13';
const DIGITS = {
  5: 'M63 30.5L41.5 31.5L38.5 50C45 46 55 45.5 61 49.5C67.5 54 67 66 60 71C53 76 43.5 75.5 37.5 70',
  4: 'M55.5 29L35 60L68 59.5M57 42L56.5 75.5',
  3: 'M38 35C42 29 49 27.5 55 29C62 31 63.5 40 56 45C54 46.5 51 47.5 48.5 48C58 47.5 66 52 66 60.5C66 70 56 75 47 74.5C42 74 38.5 72 36 69',
  2: 'M37 38C38 30 46 27 53 28C61 29 65 35 63 42C61 49 52 56 36 73L66 72',
  '?': 'M39 38C39 30 46 27 52 27.5C60 28 64 33 63 39.5C62 46 54 48 51.5 53C50.5 55 50.5 58 50.5 61M50.5 71.5L50.5 72.5'
};
// kind: final — итог известен (сплошное кольцо), maybe — можно получить (пунктир), none — неизвестно (серый)
function mark(g, kind, cls) {
  return '<svg class="mk ' + kind + (cls ? ' ' + cls : '') + '" viewBox="0 0 100 100" aria-hidden="true">' +
    '<path class="ring" pathLength="1" d="' + RING + '"/><path class="dg" pathLength="1" d="' + (DIGITS[g] || DIGITS['?']) + '"/></svg>';
}
const ico = (d) => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
const ICON = {
  plus: ico('M12 5v14M5 12h14'),
  back: ico('M15 5l-7 7 7 7'),
  cal: ico('M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3.5V7M16 3.5V7')
};

/* ================= Мелкие элементы: всплывашка, окна ================= */
let toastTimer = 0;
function toast(text, undo) {
  ui.undo = undo || null;
  const el = $('#toast'), dlg = $('#dlg');
  (dlg.open ? dlg : document.body).appendChild(el);
  el.innerHTML = '<span>' + esc(text) + '</span>' + (undo ? '<button class="tbtn" data-act="undo">' + esc(t('undo')) + '</button>' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; ui.undo = null; }, undo ? 7000 : 3500);
}
function openDialog(html, cls) {
  const d = $('#dlg');
  document.body.appendChild($('#toast'));   // всплывашка могла остаться внутри прошлого окна
  d.className = cls || '';
  d.innerHTML = html;
  if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute('open', ''); } }
  const f = $('[autofocus]', d);
  if (f) f.focus();
}
function closeDialog() { const d = $('#dlg'); if (d.open) d.close(); }
function ask(title, text, ok, danger) {
  return new Promise((res) => {
    openDialog('<div class="dlg-body"><h2>' + esc(title) + '</h2>' + (text ? '<p class="muted">' + esc(text) + '</p>' : '') +
      '<div class="dlg-act"><button class="btn ghost" data-act="dlg-cancel">' + esc(t('cancel')) + '</button>' +
      '<button class="btn ' + (danger ? 'danger' : 'primary') + '" data-act="dlg-ok" autofocus>' + esc(ok) + '</button></div></div>', 'small');
    ui.ask = res;
  });
}
function answer(v) { const r = ui.ask; ui.ask = null; closeDialog(); if (r) r(v); }
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

/* ================= Список предметов ================= */
function status(s, a) {
  if (a.kind === 'known') return { g: a.grade, kind: 'final', sub: t('lsKnown', fmt(a.pct)) };
  if (a.kind === 'pending') {
    const txt = a.best < 3 ? t('lsBad') : a.need === 0 ? t('lsSure', a.best) : t('lsNeed', a.need, a.max, a.best);
    return { g: a.best, kind: 'maybe', sub: (s.soch.date ? sochWhen(s.soch.date) + ' · ' : '') + txt };
  }
  if (a.kind === 'nomax') return { g: '?', kind: 'none', sub: t('lsNoMax') };
  return { g: '?', kind: 'none', sub: t('lsEmpty') };
}
function renderList() {
  const box = $('#list');
  if (!state.subjects.length) { box.innerHTML = '<div class="blank-list">' + t('listEmpty') + '</div>'; return; }
  box.innerHTML = (state.demo ? '<div class="note">' + esc(t('demoNote')) + ' <button class="link" data-act="clear">' + esc(t('demoClear')) + '</button></div>' : '') +
    '<ul class="slist">' + state.subjects.map((s) => {
      const st = status(s, analyze(s)), on = s.id === state.cur;
      return '<li><button class="srow' + (on ? ' on' : '') + '" data-sel="' + esc(s.id) + '"' + (on ? ' aria-current="true"' : '') + '>' +
        '<span class="sn">' + esc(nameOf(s)) + '</span><span class="ss">' + esc(st.sub) + '</span>' + mark(st.g, st.kind) + '</button></li>';
    }).join('') + '</ul>';
}

/* ================= Редактор предмета ================= */
function chips(s) {
  return s.fo.length
    ? s.fo.map((m, i) => '<button class="chip" data-act="fo-del" data-i="' + i + '" aria-label="' + esc(t('foDelAria', m)) + '">' + m + '</button>').join('')
    : '<span class="muted">' + esc(t('foNone')) + '</span>';
}
function field(id, label, value, f, mode) {
  return '<label class="field" for="' + id + '"><span>' + esc(label) + '</span><input class="num" id="' + id + '" type="text" inputmode="' + (mode || 'decimal') +
    '" autocomplete="off" data-f="' + f + '" value="' + esc(value) + '"></label>';
}
function renderEditor() {
  const box = $('#editor'), head = $('#dhead'), s = cur();
  if (!s) { head.innerHTML = ''; box.innerHTML = '<div class="blank">' + t('edEmpty') + '</div>'; return; }
  const v = (n) => (n === null || n === undefined ? '' : n);
  const FO = t('FO'), SOR = t('SOR'), SOCH = t('SOCH');
  head.innerHTML = '<button class="back" data-act="back">' + ICON.back + '<span>' + esc(t('back')) + '</span></button>' +
    '<input id="sName" class="title-in" data-f="name" value="' + esc(s.name) + '" placeholder="' + esc(t('namePh')) + '" maxlength="40" autocomplete="off" aria-label="' + esc(t('namePh')) + '">';
  let h = '';

  h += '<section class="sec"><div class="sh"><h3>' + FO + ' <small>' + esc(t('foSub')) + '</small></h3><output id="foCalc"></output></div>' +
    '<div class="chips" id="foChips">' + chips(s) + '</div>' +
    '<div class="keys" role="group" aria-label="' + esc(t('foKeys')) + '">' +
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => '<button class="key" data-act="fo-add" data-n="' + n + '" aria-label="' + esc(t('foAddAria', n)) + '">' + n + '</button>').join('') + '</div>' +
    (ui.foList
      ? '<div class="inline"><input id="foText" type="text" inputmode="numeric" autocomplete="off" placeholder="' + esc(t('foListPh')) + '" aria-label="' + esc(t('foList')) + '"><button class="btn" data-act="fo-text">' + esc(t('foListAdd')) + '</button></div>'
      : '<button class="link" data-act="fo-list">' + esc(t('foList')) + '</button>') + '</section>';

  h += '<section class="sec"><div class="sh"><h3>' + SOR + ' <small>' + esc(t('sorSub')) + '</small></h3><output id="sorCalc"></output></div>' +
    (s.sor.length ? '<div class="rows">' + s.sor.map((r, i) => '<div class="row"><span class="rn">' + SOR + ' ' + (i + 1) + '</span>' +
      '<input class="num" id="sorGot' + i + '" type="text" inputmode="decimal" autocomplete="off" data-f="sor-got" data-i="' + i + '" value="' + esc(v(r.got)) + '" placeholder="' + esc(t('ptsPh')) + '" aria-label="' + esc(SOR + ' ' + (i + 1) + ': ' + t('ptsPh')) + '">' +
      '<span class="of">' + esc(t('of')) + '</span>' +
      '<input class="num" id="sorMax' + i + '" type="text" inputmode="decimal" autocomplete="off" data-f="sor-max" data-i="' + i + '" value="' + esc(v(r.max)) + '" placeholder="' + esc(t('maxPh')) + '" aria-label="' + esc(SOR + ' ' + (i + 1) + ': ' + t('maxPh')) + '">' +
      '<button class="x" data-act="sor-del" data-i="' + i + '" aria-label="' + esc(t('sorDelAria', i + 1)) + '">×</button></div>').join('') + '</div>'
      : '<p class="muted gap">' + esc(t('sorNone')) + '</p>') +
    '<button class="btn" data-act="sor-add">' + ICON.plus + esc(t('sorAdd')) + '</button></section>';

  h += '<section class="sec"><div class="sh"><h3>' + SOCH + ' <small>' + esc(t('sochSub')) + '</small></h3>' +
    '<label class="check" for="noSoch"><input type="checkbox" id="noSoch" data-f="nosoch"' + (s.hasSoch ? '' : ' checked') + '><span>' + esc(t('noSoch')) + '</span></label></div>';
  if (!s.hasSoch) h += '<p class="muted">' + esc(t('noSochText')) + '</p>';
  else {
    h += '<div class="seg" role="group" aria-label="' + esc(SOCH) + '">' +
      '<button class="' + (s.soch.done ? '' : 'on') + '" data-act="soch-done" data-v="0" aria-pressed="' + !s.soch.done + '">' + esc(t('sochAhead')) + '</button>' +
      '<button class="' + (s.soch.done ? 'on' : '') + '" data-act="soch-done" data-v="1" aria-pressed="' + s.soch.done + '">' + esc(t('sochDone')) + '</button></div><div class="fields">' +
      (s.soch.done
        ? field('sochGot', t('sochGot'), v(s.soch.got), 'soch-got') + field('sochMax', t('sochOutOf'), v(s.soch.max), 'soch-max', 'numeric')
        : field('sochMax', t('sochMax'), v(s.soch.max), 'soch-max', 'numeric') +
          '<label class="field" for="sochDate"><span>' + esc(t('sochDate')) + '</span><input class="num date" id="sochDate" type="date" data-f="soch-date" value="' + esc(s.soch.date || '') + '"></label>') +
      '</div>';
  }
  h += '<p class="warn" id="badHint" hidden>' + esc(t('badHint')) + '</p></section>' +
    '<div class="ed-foot"><button class="link danger" data-act="del">' + esc(t('delSubj')) + '</button></div>';
  box.innerHTML = h;
}

/* ================= Ответ по предмету ================= */
function verdict(s, a) {
  if (a.kind === 'empty') return { main: t('vEmpty'), sub: t('vEmptySub') };
  if (a.kind === 'nomax') return { main: t('vNomax'), sub: t('vNomaxSub') };
  if (a.kind === 'known') {
    if (a.grade === 5) return { main: t('vKnown', 5), sub: fmt(a.pct) + '%' };
    const nx = C.LEVELS.find((l) => l.g === a.grade + 1);
    return { main: t('vKnown', a.grade), sub: t('vKnownSub', fmt(a.pct), nx.g, fmt(nx.min - a.pct)) };
  }
  if (a.best < 3) return { main: t('vBad', a.max), sub: t('vBadSub') };
  if (a.need === 0) return { main: t('vZero', a.best), sub: '' };
  let sub = '';
  if (a.best === 5) sub = a.needs[4] === 0 ? t('v4sure') : t('v4need', a.needs[4]);
  else sub = t('vNoNext', a.best + 1);
  return { main: t('vNeed', a.best, a.need, a.max), sub };
}
function needsHtml(s, a) {
  const L = C.levelPct(s), k = L ? C.usualPts(L, a.max) : null;
  const rows = [5, 4, 3].map((g) => {
    const n = a.needs[g], r = C.realism(s, a, g), c = r.c === 'ok0' ? 'ok' : r.c;
    const txt = n === null ? t('needNo') : n === 0 ? t('needHave') : t('needRow', n, a.max);
    const w = n === null ? 0 : n / a.max * 100;
    return '<li class="nr ' + c + '">' + mark(g, n === null ? 'none' : 'maybe', 'sm') +
      '<div class="nb"><div class="nl"><span class="nt">' + txt + '</span><span class="tag ' + c + '">' + esc(t('tag_' + r.c)) + '</span></div>' +
      '<div class="meter"><i style="width:' + w.toFixed(1) + '%"></i>' + (k !== null ? '<b style="left:' + (k / a.max * 100).toFixed(1) + '%"></b>' : '') + '</div></div></li>';
  }).join('');
  return '<ul class="needs">' + rows + '</ul>' + (k !== null ? '<p class="legend"><b></b>' + esc(t('usual', k, a.max)) + '</p>' : '');
}
function realHtml(s, a) {
  if (a.best < 3 || a.need === 0) return '';
  const L = C.levelPct(s);
  if (!L) return '';
  const k = C.usualPts(L, a.max), r = C.realism(s, a, a.best);
  const x = fmt(Math.max(1, Math.round(r.gap)), 0);
  let v = r.c === 'ok' ? t('realOk', a.best) : r.c === 'mid' ? t('realMid', a.best, x) : t('realHard', a.best, x);
  if (r.c !== 'ok') { const sg = C.safeGoal(s, a, a.best); if (sg) v += t('realSafe', sg, a.needs[sg]); }
  return '<section class="real ' + r.c + '" id="real"><h3>' + esc(t('realH')) + '</h3><p>' + t(L.src === 'sor' ? 'realSor' : 'realFo', fmt(L.p), k, a.max) + '</p>' +
    '<p class="rv">' + esc(v) + '</p></section>';
}
function zones(s, a, val) {
  const cuts = [{ g: 2, at: 0 }];
  for (const g of [3, 4, 5]) if (a.needs[g] !== null) cuts.push({ g, at: a.needs[g] });
  const pos = (n) => Math.min(1, Math.max(0, (n - 0.5) / a.max));
  const gNow = C.grade(C.total(s, val, state.w));
  return cuts.map((c, i) => {
    const from = i === 0 ? 0 : pos(c.at), to = i + 1 < cuts.length ? pos(cuts[i + 1].at) : 1, w = (to - from) * 100;
    return w > 0.01 ? '<span class="z z' + c.g + (c.g === gNow ? ' cur' : '') + '" style="width:' + w.toFixed(2) + '%" title="' + esc(t('zoneFrom', c.g, c.at)) + '">' + (w > 6 ? c.g : '') + '</span>' : '';
  }).join('');
}
function wiOut(s, val) {
  const p = C.total(s, val, state.w);
  return p === null ? '' : t('wiOut', fmt(p), C.grade(p));
}
function whatIfHtml(s, a) {
  let v = ui.whatIf[s.id];
  if (v === undefined || v > a.max) v = a.need !== null ? a.need : a.max;
  return '<section class="wi"><label for="wi">' + t('wiLabel', v, a.max) + '</label>' +
    '<input type="range" id="wi" min="0" max="' + a.max + '" step="1" value="' + v + '" style="--p:' + pct(v, a.max) + '">' +
    '<div class="zones" id="wiZones" aria-hidden="true">' + zones(s, a, v) + '</div><p class="wo" id="wiOut">' + wiOut(s, v) + '</p></section>';
}
function updWhatIf(s) {
  const a = analyze(s), el = $('#wi');
  if (!el || a.kind !== 'pending') return;
  const v = Number(el.value);
  el.style.setProperty('--p', pct(v, a.max));
  $('#wiVal').textContent = v;
  $('#wiZones').innerHTML = zones(s, a, v);
  $('#wiOut').innerHTML = wiOut(s, v);
}
function explainHtml(s, a) {
  const pend = a.kind === 'pending';
  const ps = C.parts(s, pend ? 0 : (s.hasSoch ? s.soch.got : null), state.w);
  const sw = ps.reduce((x, p) => x + p.w, 0);
  if (!sw || a.kind === 'empty') return '';
  const lines = ps.map((p) => '<li><span>' + t(p.k) + ' ' + (pend && p.k === 'SOCH' ? 'x' : fmt(p.p) + '%') + '</span><span>× ' + fmt(p.w / sw * 100) + '%</span></li>').join('');
  const tail = a.kind === 'known' ? '<p class="fxr">= <b>' + fmt(a.pct) + '%</b> → ' + qg(a.grade) + '</p>'
    : (a.pct !== null && a.pct !== undefined ? '<p class="fxr">' + t('exNow', fmt(a.pct)) + '</p>' : '');
  let h = '<details class="ex" data-ex="calc"' + (ui.ex.calc ? ' open' : '') + '><summary>' + esc(t('exCalc')) + '</summary><ul class="fx">' + lines + '</ul>' + tail + '</details>';
  if (pend && a.best >= 3 && a.need > 0) {
    const steps = [];
    C.needFor(s, a.best, state.w, steps);
    h += '<details class="ex" data-ex="bs"' + (ui.ex.bs ? ' open' : '') + '><summary>' + esc(t('exBs', a.need, a.max)) + '</summary><ol class="bs">' +
      steps.map((st) => '<li class="' + (st.ok ? 'ok' : '') + '">' + t('bsStep', st.lo, st.hi, st.mid, fmt(st.p), st.g, st.ok) + '</li>').join('') +
      '</ol><p class="fxr">' + t('bsDone', a.need, steps.length, a.max) + '</p></details>';
  }
  return h;
}
function renderResult() {
  const box = $('#result'), s = cur();
  if (!s) { box.innerHTML = ''; $('#peek').innerHTML = ''; return; }
  const a = analyze(s), vd = verdict(s, a);
  const g = a.kind === 'known' ? a.grade : a.kind === 'pending' ? a.best : '?';
  const kind = a.kind === 'known' ? 'final' : a.kind === 'pending' ? 'maybe' : 'none';
  // учитель «обводит» оценку заново, только когда она поменялась
  const key = s.id + ':' + kind + ':' + g, fresh = key !== ui.mark;
  ui.mark = key;
  let h = '<section class="answer"><div class="verdict">' + mark(g, kind, 'lg' + (fresh ? ' draw' : '')) + '<div><h2 class="vt">' + vd.main + '</h2>' +
    (vd.sub ? '<p class="vs">' + esc(vd.sub) + '</p>' : '') + '</div></div>' + (a.kind === 'pending' ? needsHtml(s, a) : '') + '</section>';
  if (a.kind === 'pending') h += realHtml(s, a) + whatIfHtml(s, a);
  h += explainHtml(s, a);
  if (a.kind === 'pending' && a.best >= 3) h += '<button class="btn wide" data-tab="plan">' + esc(t('toPlan')) + '</button>';
  box.innerHTML = h;
  $('#peek').innerHTML = '<button class="pk" data-act="peek" tabindex="-1" aria-hidden="true">' + mark(g, kind, 'sm' + (fresh ? ' draw' : '')) + '<span>' + vd.main + '</span></button>';
  peekCheck();
  const live = vd.main.replace(/<[^>]+>/g, '');
  if (live !== ui.live) { ui.live = live; $('#live').textContent = live; }
}

// Пересчёт без перерисовки полей ввода, чтобы курсор не прыгал
function refresh() {
  renderList();
  renderResult();
  const s = cur();
  if (!s) return;
  const f = C.foPct(s), r = C.sorSum(s);
  const fc = $('#foCalc'), sc = $('#sorCalc');
  if (fc) fc.innerHTML = f === null ? '' : t('foCalc', fmt(f / 10), fmt(f));
  if (sc) sc.innerHTML = r.max > 0 ? t('sorCalc', fmt(r.got), fmt(r.max), fmt(r.got / r.max * 100)) : '';
  let any = false;
  $$('#editor input[data-f]').forEach((el) => {
    const f2 = el.dataset.f;
    if (!/^(sor|soch)-(got|max)$/.test(f2)) return;
    const raw = el.value.trim(), v = C.toNum(raw), row = s.sor[Number(el.dataset.i)];
    let bad = raw !== '' && v === null;
    if (!bad && f2 === 'sor-got' && row) bad = row.got !== null && row.max > 0 && row.got > row.max;
    if (!bad && f2 === 'sor-max') bad = raw !== '' && !(v > 0);
    if (!bad && f2 === 'soch-got') bad = s.soch.got !== null && s.soch.max > 0 && s.soch.got > s.soch.max;
    if (!bad && f2 === 'soch-max') bad = raw !== '' && !(v >= 1);
    el.classList.toggle('bad', bad);
    if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    any = any || bad;
  });
  const hint = $('#badHint');
  if (hint) hint.hidden = !any;
}

/* ================= План подготовки ================= */
function hoursCard() {
  return '<section class="card hours"><div class="hq"><div><h2>' + esc(t('hoursQ')) + '</h2><p class="muted">' + esc(t('hoursSub')) + '</p></div>' +
    '<div class="stepper"><button class="sbtn" data-act="h-" aria-label="' + esc(t('hMinus')) + '">−</button>' +
    '<output class="hv" id="hOut"><span id="hVal">' + fmt(state.hours) + '</span><small>' + esc(t('hUnit')) + '</small></output>' +
    '<button class="sbtn" data-act="h+" aria-label="' + esc(t('hPlus')) + '">+</button></div></div>' +
    '<input type="range" id="hRange" min="0" max="' + C.MAX_HOURS + '" step="' + C.STEP + '" value="' + state.hours + '" style="--p:' + pct(state.hours, C.MAX_HOURS) + '" aria-label="' + esc(t('hoursQ')) + '">' +
    '<div class="rate"><span>' + esc(t('rateQ')) + '</span><div class="seg sm" role="group" aria-label="' + esc(t('rateQ')) + '">' +
    C.RATES.map((r) => '<button class="' + (state.rate === r ? 'on' : '') + '" data-act="rate" data-v="' + r + '" aria-pressed="' + (state.rate === r) + '">+' + r + '%</button>').join('') +
    '</div><span class="muted">' + esc(t('rateSub')) + '</span></div></section>';
}
function planRows(hp) {
  const u = (r) => (r.pick ? r.pick.u : -1);
  const items = hp.rows.slice().sort((x, y) => u(y) - u(x));
  const maxU = Math.max(1, ...items.map((r) => Math.max(0, u(r))));
  return '<section class="card"><h2>' + esc(t('planListH')) + '</h2><p class="muted small">' + esc(t('planListSub')) + '</p><ul class="prows">' + items.map((r) => {
    let note, g0 = '?', g1 = '?', used = 0;
    if (!r.o) note = t('prNoLevel');
    else {
      const p = r.pick, M = r.a.max, nxt = r.o.opts.find((o) => o.g > p.g);
      g0 = r.o.opts[0].g; g1 = p.g; used = p.u;
      if (p.g < 3) note = t('prBad');
      else {
        note = p.u > 0 ? t('prTarget', p.n, M, r.o.k) : t('prEasy', p.g);
        if (nxt) note += ' · ' + t('prNext', nxt.g, hrs(nxt.u));
      }
    }
    const when = r.s.soch.date ? '<span class="when">' + esc(sochWhen(r.s.soch.date)) + '</span>' : '';
    return '<li><button class="prow" data-sel="' + esc(r.s.id) + '"><span class="pn"><b>' + esc(nameOf(r.s)) + '</b>' + when + '<small>' + esc(note) + '</small>' +
      '<span class="pbar"><i style="width:' + (used / maxU * 100).toFixed(1) + '%"></i></span></span>' +
      '<span class="pg">' + (used > 0 ? mark(g0, 'none', 'sm') + '<span class="arr">→</span>' : '') + mark(g1, g1 === '?' ? 'none' : 'maybe', 'sm') + '</span>' +
      '<span class="ph' + (used ? '' : ' zero') + '">' + (r.o ? hrs(used) + ' ' + esc(t('hUnit')) : '—') + '</span></button></li>';
  }).join('') + '</ul></section>';
}
function scheduleOf(hp) {
  const live = hp.rows.filter((r) => r.pick && r.pick.u > 0);
  return C.schedule(live.map((r) => ({ id: r.s.id, units: r.pick.u, due: r.s.soch.date })), today());
}
function daysHtml(hp) {
  const live = hp.rows.filter((r) => r.pick && r.pick.u > 0);
  if (!live.length) return '';
  if (!hp.rows.some((r) => r.s.soch.date)) {
    return '<section class="card days"><h2>' + esc(t('daysH')) + '</h2><p class="muted">' + esc(t('daysNoDates')) + '</p></section>';
  }
  const td = today(), sched = scheduleOf(hp), exams = {};
  for (const r of hp.rows) { const d = r.s.soch.date; if (d && d >= td) (exams[d] = exams[d] || []).push(r.s); }
  const byId = Object.fromEntries(state.subjects.map((s) => [s.id, s]));
  const dates = [...new Set(sched.map((d) => d.date).concat(Object.keys(exams)))].sort();
  return '<section class="card days"><div class="dh"><h2>' + esc(t('daysH')) + '</h2><button class="btn" data-act="ics">' + ICON.cal + esc(t('icsBtn')) + '</button></div>' +
    '<p class="muted small">' + esc(t('daysSub')) + '</p><ol class="dlist">' + dates.map((d) => {
      const day = sched.find((x) => x.date === d);
      const items = day ? day.items.map((i) => '<span class="ditem">' + esc(nameOf(byId[i.id])) + ' <b>' + hrs(i.units) + ' ' + esc(t('hUnit')) + '</b></span>').join('') : '';
      const ex = exams[d] ? '<span class="dexam">' + esc(t('dayExam', exams[d].map(nameOf).join(', '))) + '</span>' : '';
      const heavy = day && day.units * C.STEP > 6 ? '<span class="dwarn">' + esc(t('dayHeavy')) + '</span>' : '';
      return '<li' + (d === td ? ' class="now"' : '') + '><span class="dd">' + esc(dayLabel(d)) + '</span><span class="di">' + items + ex + heavy + '</span></li>';
    }).join('') + '</ol></section>';
}
function summaryHtml(hp) {
  if (hp.avg === null) return '';
  return '<section class="card sum"><h2>' + esc(t('sumH')) + '</h2><div class="avg"><span class="a0"><b>' + fmt(hp.avg0, 2) + '</b><small>' + esc(t('sumBefore')) + '</small></span>' +
    '<span class="arr" aria-hidden="true">→</span><span class="a1"><b>' + fmt(hp.avg, 2) + '</b><small>' + esc(t('sumAfter')) + '</small></span></div><p class="muted small">' + esc(t('sumUsed', hrs(hp.used), fmt(state.hours))) + '</p>' +
    '<ul class="grades">' + state.subjects.map((s) => {
      const r = hp.rows.find((x) => x.s === s), a = analyze(s);
      const g = r ? (r.pick ? r.pick.g : '?') : a.kind === 'known' ? a.grade : '?';
      return '<li>' + mark(g, r ? (r.pick ? 'maybe' : 'none') : a.kind === 'known' ? 'final' : 'none', 'sm') + '<span>' + esc(nameOf(s)) + '</span></li>';
    }).join('') + '</ul></section>';
}
function dpHtml(hp) {
  if (!hp.live) return '';
  return '<section class="card"><h2>' + esc(t('dpH')) + '</h2><p class="muted small">' + t('dpTxt', hp.live, hp.combos, hp.cells) + '</p></section>';
}
function renderPlan() {
  const box = $('#v-plan');
  let h = '<header class="vh"><h1>' + esc(t('planH')) + '</h1><p>' + esc(t('planP')) + '</p></header>';
  if (!state.subjects.length) { box.innerHTML = h + '<div class="blank">' + t('planEmpty') + '</div>'; return; }
  const hp = plan();
  if (!hp.rows.length) { box.innerHTML = h + '<div class="blank">' + t('planNone') + '</div>'; return; }
  box.innerHTML = h + '<div class="pgrid"><div class="pmain">' + hoursCard() + '<div id="planBody"></div></div><aside class="pside" id="planSide"></aside></div>';
  updPlan();
}
function updPlan() {
  const hp = plan(), hv = $('#hVal'), rg = $('#hRange');
  if (!$('#planBody')) return;
  if (hv) hv.textContent = fmt(state.hours);
  if (rg) { if (Number(rg.value) !== state.hours) rg.value = state.hours; rg.style.setProperty('--p', pct(state.hours, C.MAX_HOURS)); }
  $('#planBody').innerHTML = planRows(hp) + daysHtml(hp);
  $('#planSide').innerHTML = summaryHtml(hp) + dpHtml(hp);
}
function setHours(h) {
  state.hours = Math.min(C.MAX_HOURS, Math.max(0, Math.round(h / C.STEP) * C.STEP));
  save();
  updPlan();
}

/* ================= Календарь ================= */
function exportIcs() {
  const hp = plan(), td = today(), sched = scheduleOf(hp);
  const byId = Object.fromEntries(state.subjects.map((s) => [s.id, s]));
  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const events = [];
  for (const day of sched) {
    let start = Math.max(7 * 60, Math.min(17 * 60, 23 * 60 - day.units * 30));   // обычно с 17:00, большой день — раньше
    for (const it of day.items) {
      const s = byId[it.id], r = hp.rows.find((x) => x.s === s);
      events.push({ uid: 'study-' + it.id + '-' + day.date + '@vytyanu', date: day.date, start: hm(start), minutes: it.units * 30,
        title: t('icsStudy', nameOf(s), hrs(it.units)), note: r ? t('icsStudyNote', r.pick.n, r.a.max, r.pick.g) : '', alarm: '-PT10M' });
      start += it.units * 30;
    }
  }
  for (const r of hp.rows) {
    const d = r.s.soch.date;
    if (!d || d < td) continue;
    const goal = r.pick && r.pick.g >= 3 ? t('icsExamNote', r.pick.n, r.a.max, r.pick.g) : '';
    events.push({ uid: 'soch-' + r.s.id + '-' + d + '@vytyanu', date: d, start: null, title: t('icsExam', nameOf(r.s)), note: goal, alarm: '-PT5H' });
  }
  download(new Blob([C.ics(events)], { type: 'text/calendar;charset=utf-8' }), 'vytyanu.ics');
  toast(t('icsSaved', events.length));
}

/* ================= Как считаем ================= */
function renderHow() {
  const w = state.w;
  const scale = [[2, 0, 39], [3, 40, 64], [4, 65, 84], [5, 85, 100]];
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const install = standalone ? '<p class="muted">' + esc(t('installDone')) + '</p>'
    : ui.install ? '<button class="btn primary" data-act="install">' + esc(t('installBtn')) + '</button>'
      : '<p class="muted">' + esc(ios ? t('installIos') : t('installOther')) + '</p>';
  $('#v-how').innerHTML = '<header class="vh"><h1>' + esc(t('howH')) + '</h1><p>' + esc(t('howP')) + '</p></header><div class="how">' +
    '<article class="prose"><div class="formula" id="fx"></div>' + t('howBody', RULES[state.lang]) + '</article><aside class="hside">' +
    '<section class="card"><h2>' + esc(t('scaleH')) + '</h2><div class="scale">' + scale.map(([g, a, b]) =>
      '<div class="z' + g + '" style="flex:' + (b - a + 1) + '"><b>' + g + '</b><span>' + a + '–' + b + '%</span></div>').join('') + '</div>' +
    '<p class="muted small">' + esc(t('scaleSrc')) + '</p></section>' +
    '<section class="card"><h2>' + esc(t('weightsH')) + '</h2><p class="muted small">' + esc(t('weightsP')) + '</p><div class="presets">' +
    Object.keys(C.PRESETS).map((k) => '<button class="btn' + (state.preset === k ? ' on' : '') + '" data-act="preset" data-k="' + k + '">' + esc(t('preset_' + k)) + '</button>').join('') +
    '</div><div class="weights">' + ['fo', 'sor', 'soch'].map((k) => '<label class="field" for="w_' + k + '"><span>' + t({ fo: 'FO', sor: 'SOR', soch: 'SOCH' }[k]) + ', %</span>' +
      '<input class="num" id="w_' + k + '" data-w="' + k + '" type="text" inputmode="decimal" autocomplete="off" value="' + w[k] + '"></label>').join('') +
    '</div><p class="hint" id="wHint"></p></section>' +
    '<section class="card"><h2>' + esc(t('dataH')) + '</h2><p class="muted small">' + esc(t('dataP')) + '</p></section>' +
    '<section class="card"><h2>' + esc(t('installH')) + '</h2>' + install + '</section>' +
    '<p class="about">' + esc(t('about')) + '</p></aside></div>';
  updFx();
}
function updFx() {
  const w = state.w, sum = w.fo + w.sor + w.soch, fx = $('#fx'), wh = $('#wHint');
  if (fx) fx.textContent = t('fxTotal') + ' = ' + t('FO') + ' × ' + fmt(w.fo) + '% + ' + t('SOR') + ' × ' + fmt(w.sor) + '% + ' + t('SOCH') + ' × ' + fmt(w.soch) + '%';
  if (wh) wh.textContent = sum === 100 ? '' : sum > 0 ? t('wSum', fmt(sum)) : t('wZero');
}

/* ================= Вставка оценок текстом ================= */
function openImport() {
  openDialog('<form class="dlg-body" data-form="imp"><h2>' + esc(t('impH')) + '</h2><p class="muted">' + esc(t('impP')) + '</p>' +
    '<textarea id="impText" rows="6" spellcheck="false" autocomplete="off" placeholder="' + esc(t('impPh')) + '" aria-label="' + esc(t('impH')) + '" autofocus></textarea>' +
    '<div><button type="button" class="link" data-act="imp-sample">' + esc(t('impSample')) + '</button></div>' +
    '<div id="impPrev" class="imp-prev" aria-live="polite"></div>' +
    '<div class="dlg-act"><button type="button" class="btn ghost" data-act="dlg-close">' + esc(t('cancel')) + '</button>' +
    '<button type="button" class="btn" data-act="imp-replace" id="impReplace" disabled>' + esc(t('impReplace')) + '</button>' +
    '<button type="submit" class="btn primary" id="impAdd" disabled>' + esc(t('impAdd', 0)) + '</button></div></form>', 'wide');
  updImport();
}
function updImport() {
  const ta = $('#impText');
  if (!ta) return;
  const r = C.parseGrades(ta.value), box = $('#impPrev');
  ui.imp = r;
  const n = r.subjects.length;
  $('#impAdd').disabled = !n;
  $('#impAdd').textContent = t(state.demo ? 'impAddDemo' : 'impAdd', n);
  $('#impReplace').disabled = !n;
  $('#impReplace').hidden = state.demo || !state.subjects.length;
  if (!ta.value.trim()) { box.innerHTML = ''; return; }
  if (!n) { box.innerHTML = '<p class="muted">' + esc(t('impNone')) + '</p>'; return; }
  const names = new Set(state.subjects.map((s) => s.name.trim().toLowerCase()));
  box.innerHTML = '<p class="small"><b>' + esc(t('impFound', n)) + '</b></p><ul>' + r.subjects.map((p) => {
    const s = C.cleanSubject(Object.assign({ id: 'preview' }, p)), a = analyze(s), st = status(s, a);
    const bits = [t('FO') + ': ' + p.fo.length, t('SOR') + ': ' + p.sor.length,
      !p.hasSoch ? t('impNoSoch') : p.soch.done ? t('SOCH') + ' ' + p.soch.got + ' ' + t('of') + ' ' + p.soch.max : p.soch.max ? t('impSochMax', p.soch.max) : t('impSochNone')];
    const upd = !state.demo && p.name && names.has(p.name.toLowerCase()) ? ' <span class="badge">' + esc(t('impUpdate')) + '</span>' : '';
    return '<li><span><b>' + esc(p.name || t('untitled')) + '</b>' + upd + '<small>' + esc(bits.join(' · ')) + '</small></span>' + mark(st.g, st.kind, 'sm') + '</li>';
  }).join('') + '</ul>' + (r.skipped ? '<p class="muted small">' + esc(t('impSkipped', r.skipped)) + '</p>' : '');
}
function applyImport(replace) {
  const r = ui.imp;
  if (!r || !r.subjects.length) return;
  const before = JSON.stringify({ subjects: state.subjects, cur: state.cur, demo: state.demo });
  if (replace || state.demo) state.subjects = [];
  let first = null;
  for (const p of r.subjects) {
    const ex = p.name && state.subjects.find((s) => s.name.trim().toLowerCase() === p.name.toLowerCase());
    if (ex) {
      ex.fo = p.fo.slice();
      ex.sor = p.sor.map((x) => ({ ...x }));
      if (!p.hasSoch) ex.hasSoch = false;
      else if (p.soch.max) { ex.hasSoch = true; ex.soch = { ...p.soch, date: ex.soch.date }; }
      first = first || ex.id;
    } else {
      const s = C.cleanSubject(Object.assign({}, p, { id: C.uid() }));
      if (s.hasSoch && !s.soch.max) s.soch.max = null;
      state.subjects.push(s);
      first = first || s.id;
    }
  }
  state.cur = first;
  state.demo = false;
  save();
  closeDialog();
  ui.open = false;
  setTab('subj');
  toast(t('impDone', r.subjects.length), () => { Object.assign(state, JSON.parse(before)); save(); setTab('subj'); });
}

/* ================= Отчёт для родителей ================= */
function reportLines() {
  const hp = plan(), out = [];
  for (const s of state.subjects) {
    const a = analyze(s), n = nameOf(s);
    if (a.kind === 'known') out.push(t('repKnown', n, a.grade, fmt(a.pct)));
    else if (a.kind === 'pending') {
      if (a.best < 3) out.push(t('repBad', n));
      else if (a.need === 0) out.push(t('repSure', n, a.best));
      else {
        const r = C.realism(s, a, a.best), sg = r.c === 'ok' ? null : C.safeGoal(s, a, a.best);
        out.push(t('repNeed', n, a.best, a.need, a.max, t('tag_' + r.c).toLowerCase()) + (sg ? t('repSafe', sg, a.needs[sg]) : '') +
          (s.soch.date ? t('repWhen', dLabel(s.soch.date)) : ''));
      }
    } else out.push(t('repEmpty', n));
  }
  const items = hp.rows.filter((r) => r.pick && r.pick.u > 0).sort((x, y) => y.pick.u - x.pick.u)
    .map((r) => t('repPlanItem', nameOf(r.s), hrs(r.pick.u), r.pick.g));
  const tail = [];
  if (items.length) tail.push(t('repPlan', fmt(state.hours)) + items.join(', ') + '.');
  if (hp.avg !== null && hp.rows.length) tail.push(t('repAvg', fmt(hp.avg, 2), fmt(hp.avg0, 2)));
  return { out, tail, hp };
}
function reportText() {
  const { out, tail } = reportLines();
  return [t('repTitle', dLabel(today()))].concat(out, tail.length ? [''].concat(tail) : [], ['', t('repFoot', fmt(state.w.fo), fmt(state.w.sor), fmt(state.w.soch))]).join('\n');
}
function drawMark(g, d, kind, x, y, size) {
  g.save();
  g.translate(x, y);
  g.scale(size / 100, size / 100);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 5;
  g.strokeStyle = kind === 'none' ? '#8f939a' : '#d5342b';
  if (kind !== 'final') g.setLineDash([8, 7]);
  g.stroke(new Path2D(RING));
  g.setLineDash([]);
  g.stroke(new Path2D(DIGITS[d] || DIGITS['?']));
  g.restore();
}
// Картинка 1080 px шириной — удобно переслать в WhatsApp или Telegram
function reportCanvas() {
  const F = getComputedStyle(document.body).fontFamily, W = 1080, P = 72, RH = 116;
  const rows = state.subjects.map((s) => ({ s, a: analyze(s) }));
  const { tail } = reportLines();
  const m = document.createElement('canvas').getContext('2d');
  const wrap = (txt, font, width) => {
    m.font = font;
    const lines = [];
    let line = '';
    for (const word of txt.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (m.measureText(test).width > width && line) { lines.push(line); line = word; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  };
  const fit = (g, txt, width) => {
    if (g.measureText(txt).width <= width) return txt;
    while (txt.length > 1 && g.measureText(txt + '…').width > width) txt = txt.slice(0, -1);
    return txt + '…';
  };
  const tailFont = '400 30px ' + F, tailLines = tail.map((x) => wrap(x, tailFont, W - 2 * P));
  const H = 236 + rows.length * RH + (tail.length ? 40 + tailLines.reduce((a, l) => a + l.length * 42 + 14, 0) : 0) + 110;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  drawMark(g, 5, 'final', P - 12, 52, 108);
  g.fillStyle = '#16171a';
  g.font = '700 62px ' + F;
  g.fillText('Вытяну?', P + 112, 122);
  g.fillStyle = '#5c6067';
  g.font = '400 30px ' + F;
  g.fillText(t('imgSub', dLabel(today())), P + 114, 166);
  let y = 214;
  for (const { s, a } of rows) {
    const st = status(s, a);
    g.fillStyle = '#e3e2de';
    g.fillRect(P, y, W - 2 * P, 2);
    g.fillStyle = '#16171a';
    g.font = '600 36px ' + F;
    g.fillText(fit(g, nameOf(s), W - 2 * P - 130), P, y + 52);
    g.fillStyle = '#5c6067';
    g.font = '400 28px ' + F;
    g.fillText(fit(g, st.sub.replace(/<[^>]+>/g, ''), W - 2 * P - 130), P, y + 92);
    drawMark(g, st.g, st.kind, W - P - 92, y + 12, 92);
    y += RH;
  }
  g.fillStyle = '#e3e2de';
  g.fillRect(P, y, W - 2 * P, 2);
  y += 40;
  tailLines.forEach((lines, i) => {
    g.fillStyle = i === tailLines.length - 1 ? '#16171a' : '#5c6067';
    g.font = (i === tailLines.length - 1 ? '600 ' : '400 ') + '30px ' + F;
    for (const l of lines) { y += 42; g.fillText(l, P, y); }
    y += 14;
  });
  g.fillStyle = '#8f939a';
  g.font = '400 24px ' + F;
  g.fillText(fit(g, t('imgFoot', fmt(state.w.fo), fmt(state.w.sor), fmt(state.w.soch)), W - 2 * P), P, H - 50);
  return c;
}
function openReport() {
  if (!state.subjects.length) { toast(t('repNothing')); return; }
  const text = reportText();
  openDialog('<div class="dlg-body"><h2>' + esc(t('repH')) + '</h2><p class="muted">' + esc(t('repP')) + '</p>' +
    '<div class="rep"><img id="repImg" class="rep-img" alt="' + esc(t('repImgAlt')) + '"><pre class="rep-text" id="repText" tabindex="0">' + esc(text) + '</pre></div>' +
    '<div class="dlg-act"><button class="btn ghost" data-act="dlg-close">' + esc(t('close')) + '</button>' +
    '<button class="btn" data-act="rep-img">' + esc(t('repImg')) + '</button>' +
    '<button class="btn' + (navigator.share ? '' : ' primary') + '" data-act="rep-copy">' + esc(t('repCopy')) + '</button>' +
    (navigator.share ? '<button class="btn primary" data-act="rep-share" autofocus>' + esc(t('repSend')) + '</button>' : '') + '</div></div>', 'wide');
  try { ui.canvas = reportCanvas(); $('#repImg').src = ui.canvas.toDataURL('image/png'); } catch (e) { $('#repImg').remove(); }
}
function copyText(text) {
  const done = () => toast(t('repCopied'));
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;opacity:0';
    ($('#dlg').open ? $('#dlg') : document.body).appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* старый браузер */ }
    ta.remove();
    if (ok) done(); else toast(t('copyFail'));
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
}
async function saveImage() {
  const c = ui.canvas || reportCanvas();
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!blob) return;
  const file = typeof File === 'function' ? new File([blob], 'vytyanu.png', { type: 'image/png' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Вытяну?' }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  download(blob, 'vytyanu.png');
}

/* ================= Отрисовка и навигация ================= */
function applyStatic() {
  document.documentElement.lang = state.lang;
  document.title = t('docTitle');
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  $$('[data-lang]').forEach((b) => { const on = b.dataset.lang === state.lang; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
function render() {
  applyStatic();
  $$('.tabs [data-tab], .tabbar [data-tab]').forEach((b) => {
    const on = b.dataset.tab === ui.tab;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  TABS.forEach((k) => { $('#v-' + k).hidden = ui.tab !== k; });
  $('#v-subj').classList.toggle('open', ui.open && !!cur());
  if (ui.tab === 'subj') { renderList(); renderEditor(); refresh(); }
  else if (ui.tab === 'plan') renderPlan();
  else renderHow();
}
function setTab(tab, keepScroll) {
  ui.tab = TABS.includes(tab) ? tab : 'subj';
  if (ui.tab !== 'subj') ui.open = false;
  const want = '#' + (ui.tab === 'subj' && ui.open ? 'subject' : ui.tab);
  if (location.hash !== want) { try { history.replaceState(null, '', want); } catch (e) { /* file:// в старых браузерах */ } }
  render();
  if (!keepScroll) window.scrollTo(0, 0);
}
function openSubject(id) {
  if (narrow() && !ui.open) ui.listY = window.scrollY;
  state.cur = id;
  save();
  ui.tab = 'subj';
  if (narrow()) {
    ui.open = true;
    if (location.hash !== '#subject') { try { history.pushState(null, '', '#subject'); ui.pushed = true; } catch (e) { /* без истории */ } }
  }
  render();
  window.scrollTo(0, 0);
  $$('.detail, .editor, .result').forEach((el) => { el.scrollTop = 0; });
}
function leaveSubject() {
  ui.open = false;
  if (ui.pushed && location.hash === '#subject') { ui.pushed = false; history.back(); return; }
  setTab('subj', true);
  window.scrollTo(0, ui.listY || 0);
}
function setLang(lang) {
  if (!I.T[lang] || lang === state.lang) return;
  // названия из примера переводим вместе с интерфейсом
  const from = I.DEMO_NAMES[state.lang], to = I.DEMO_NAMES[lang];
  state.subjects.forEach((s) => { const i = from.indexOf(s.name); if (i >= 0) s.name = to[i]; });
  state.lang = lang;
  save();
  render();
}

/* ================= Действия ================= */
function addSubject() {
  const s = { id: C.uid(), name: '', fo: [], sor: [], hasSoch: true, soch: { done: false, got: null, max: 25, date: null } };
  state.subjects.push(s);
  state.demo = false;
  ui.foList = false;
  openSubject(s.id);
  const n = $('#sName');
  if (n) n.focus();
}
function deleteSubject(s) {
  const idx = state.subjects.indexOf(s);
  state.subjects.splice(idx, 1);
  state.cur = state.subjects.length ? state.subjects[Math.min(idx, state.subjects.length - 1)].id : null;
  state.demo = false;
  save();
  if (narrow()) leaveSubject(); else setTab('subj');
  toast(t('deleted', nameOf(s)), () => {
    state.subjects.splice(Math.min(idx, state.subjects.length), 0, s);
    state.cur = s.id;
    save();
    setTab('subj');
  });
}
function changed(s, what) {
  state.demo = false;
  save();
  if (what === 'editor') renderEditor();
  else if (what === 'chips') { const c = $('#foChips'); if (c) c.innerHTML = chips(s); }
  refresh();
}
function act(a, el) {
  switch (a) {
    case 'add': return addSubject();
    case 'import': return openImport();
    case 'report': return openReport();
    case 'back': return leaveSubject();
    case 'dlg-close': return closeDialog();
    case 'dlg-ok': return answer(true);
    case 'dlg-cancel': return answer(false);
    case 'undo': { const f = ui.undo; ui.undo = null; $('#toast').hidden = true; if (f) f(); return; }
    case 'demo': {
      const before = JSON.stringify(state);
      const go = (undo) => {
        const keep = { hours: state.hours, rate: state.rate, w: state.w, preset: state.preset };
        state = Object.assign(newDemo(state.lang), keep); ui.whatIf = {}; ui.open = false; save(); setTab('subj');
        if (undo) toast(t('demoLoaded'), () => { state = JSON.parse(before); save(); setTab('subj'); });
      };
      if (state.demo || !state.subjects.length) return go(false);
      return ask(t('askDemo'), t('askDemoSub'), t('askDemoOk')).then((ok) => { if (ok) go(true); });
    }
    case 'clear': {
      const go = () => {
        const before = JSON.stringify({ subjects: state.subjects, cur: state.cur, demo: state.demo });
        state.subjects = []; state.cur = null; state.demo = false; ui.whatIf = {}; ui.open = false;
        save(); setTab('subj');
        toast(t('cleared'), () => { Object.assign(state, JSON.parse(before)); save(); setTab('subj'); });
      };
      if (state.demo) return go();
      return ask(t('askClear'), t('askClearSub'), t('askClearOk'), true).then((ok) => { if (ok) go(); });
    }
    case 'imp-sample': { const ta = $('#impText'); ta.value = t('impSampleText'); updImport(); ta.focus(); return; }
    case 'imp-replace': return applyImport(true);
    case 'rep-copy': return copyText(reportText());
    case 'rep-share': return navigator.share({ title: 'Вытяну?', text: reportText() }).catch(() => {});
    case 'rep-img': return saveImage();
    case 'preset': {
      const p = C.PRESETS[el.dataset.k];
      if (p) { state.w = { ...p }; state.preset = el.dataset.k; save(); renderHow(); }
      return;
    }
    case 'rate': {
      const r = Number(el.dataset.v);
      if (C.RATES.includes(r)) {
        state.rate = r; save();
        $$('[data-act="rate"]').forEach((b) => { const on = Number(b.dataset.v) === r; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        updPlan();
      }
      return;
    }
    case 'h-': return setHours(state.hours - C.STEP);
    case 'h+': return setHours(state.hours + C.STEP);
    case 'ics': return exportIcs();
    case 'install': {
      if (ui.install) { ui.install.prompt(); ui.install.userChoice.finally(() => { ui.install = null; renderHow(); }); }
      return;
    }
    case 'peek': return $('#result').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    case 'fo-list': { ui.foList = true; renderEditor(); refresh(); const f = $('#foText'); if (f) f.focus(); return; }
  }
  const s = cur();
  if (!s) return;
  const i = Number(el.dataset.i);
  switch (a) {
    case 'fo-add': s.fo.push(Number(el.dataset.n)); return changed(s, 'chips');
    case 'fo-del': {
      const [g] = s.fo.splice(i, 1);
      changed(s, 'chips');
      return toast(t('foDeleted', g), () => { s.fo.splice(Math.min(i, s.fo.length), 0, g); changed(s, 'chips'); });
    }
    case 'fo-text': {
      const inp = $('#foText'), good = ((inp && inp.value) || '').split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 10);
      if (!good.length) { if (inp) inp.focus(); return; }
      s.fo.push(...good);
      inp.value = '';
      inp.focus();
      return changed(s, 'chips');
    }
    case 'sor-add': {
      s.sor.push({ got: null, max: 10 });
      changed(s, 'editor');
      const all = $$('[data-f="sor-got"]');
      if (all.length) all[all.length - 1].focus();
      return;
    }
    case 'sor-del': s.sor.splice(i, 1); return changed(s, 'editor');
    case 'soch-done': s.soch.done = el.dataset.v === '1'; return changed(s, 'editor');
    case 'del': return deleteSubject(s);
  }
}

/* ================= События ================= */
document.addEventListener('click', (e) => {
  const dlg = $('#dlg');
  if (e.target === dlg) { closeDialog(); return; }   // клик по затемнению вокруг окна
  const el = e.target.closest('[data-tab],[data-sel],[data-act],[data-lang]');
  if (!el) return;
  if (el.dataset.lang) { setLang(el.dataset.lang); return; }
  if (el.dataset.tab) {
    e.preventDefault();
    // повторное нажатие на «Предметы» внутри предмета возвращает к списку, как в приложениях на телефоне
    if (el.dataset.tab === 'subj' && ui.tab === 'subj' && ui.open) leaveSubject(); else setTab(el.dataset.tab);
    return;
  }
  if (el.dataset.sel) { openSubject(el.dataset.sel); return; }
  act(el.dataset.act, el);
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'impText') { updImport(); return; }
  if (el.dataset.w) {
    state.w[el.dataset.w] = C.toNum(el.value) ?? 0;
    state.preset = 'custom';
    $$('[data-act="preset"]').forEach((b) => b.classList.remove('on'));
    save();
    updFx();
    return;
  }
  if (el.id === 'hRange') { state.hours = Number(el.value); save(); updPlan(); return; }
  const s = cur();
  if (!s) return;
  if (el.id === 'wi') { ui.whatIf[s.id] = Number(el.value); updWhatIf(s); return; }
  const f = el.dataset.f, i = Number(el.dataset.i), v = C.toNum(el.value);
  if (f === 'name') s.name = el.value.slice(0, 40);
  else if (f === 'sor-got' && s.sor[i]) s.sor[i].got = v;
  else if (f === 'sor-max' && s.sor[i]) s.sor[i].max = v;
  else if (f === 'soch-got') s.soch.got = v;
  else if (f === 'soch-max') s.soch.max = v;
  else return;
  state.demo = false;
  save();
  refresh();
});
document.addEventListener('change', (e) => {
  const el = e.target, s = cur();
  if (!s) return;
  if (el.dataset.f === 'nosoch') { s.hasSoch = !el.checked; changed(s, 'editor'); }
  else if (el.dataset.f === 'soch-date') { s.soch.date = C.parseISO(el.value) ? el.value : null; state.demo = false; save(); refresh(); }
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.dataset.form === 'imp') applyImport(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'foText') { e.preventDefault(); act('fo-text', e.target); }
  else if (e.target.id === 'sName') e.target.blur();
});
// раскрытые пояснения остаются раскрытыми, пока ученик вводит оценки
document.addEventListener('toggle', (e) => { const k = e.target.dataset && e.target.dataset.ex; if (k) ui.ex[k] = e.target.open; }, true);
$('#dlg').addEventListener('close', () => { document.body.appendChild($('#toast')); ui.imp = null; ui.canvas = null; if (ui.ask) { const r = ui.ask; ui.ask = null; r(false); } });
window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1), was = ui.open;
  if (h === 'subject') { ui.tab = 'subj'; ui.open = !!cur(); }
  else { ui.tab = TABS.includes(h) ? h : 'subj'; ui.open = false; ui.pushed = false; }   // «Назад» к адресу без # — это список
  render();
  if (was && !ui.open && ui.tab === 'subj') window.scrollTo(0, ui.listY || 0);
});
window.addEventListener('resize', () => peekCheck());
document.addEventListener('scroll', () => requestAnimationFrame(peekCheck), { capture: true, passive: true });
// приложение открыто в двух вкладках — держим их в одном состоянии
window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ui.install = e; if (ui.tab === 'how') renderHow(); });

/* ================= Запуск ================= */
const start = location.hash.slice(1);
if (TABS.includes(start)) ui.tab = start;
if (start === 'subject' && narrow() && cur()) ui.open = true;
// ссылка вида …/?lang=kk сразу открывает казахскую версию (удобно для QR-кода)
const qLang = new URLSearchParams(location.search).get('lang');
if (qLang && I.T[qLang] && qLang !== state.lang) setLang(qLang);
else render();
// офлайн и установка на телефон (работает, когда открыто по ссылке, а не файлом)
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* например, в песочнице */ }); });
}

// для автотестов
window.__vytyanu = {
  C, I, t, render, setTab, setLang, openSubject, reportText, reportCanvas, parse: C.parseGrades,
  get state() { return state; }, set state(v) { state = v; }, get ui() { return ui; }
};
})();
