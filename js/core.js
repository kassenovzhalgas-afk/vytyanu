/* «Вытяну?» — вся математика, без интерфейса.
   Один и тот же файл работает в браузере (window.VytyanuCore) и в Node (require),
   поэтому автотесты проверяют ровно тот код, который считает у ученика. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VytyanuCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ================= Правила ================= */
  // Веса частей четвертной, %. Источник: п. 28 Типовых правил текущего контроля успеваемости
  // (приказ МОН РК от 18.03.2008 № 125, ред. от 16.09.2026 № 257-НҚ).
  const PRESETS = {
    mon: { fo: 25, sor: 25, soch: 50 },
    sum: { fo: 0, sor: 50, soch: 50 }
  };
  // Перевод процента в оценку — приложение 1 к тем же Правилам.
  const LEVELS = [{ g: 5, min: 85 }, { g: 4, min: 65 }, { g: 3, min: 40 }, { g: 2, min: 0 }];
  const RATES = [3, 5, 8];   // на сколько % поднимает результат СОч один час подготовки
  const STEP = 0.5;          // часы считаем получасами
  const MAX_HOURS = 30;

  /* ================= Числа и даты ================= */
  function toNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).trim().replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const pad = (n) => String(n).padStart(2, '0');
  // Дата по местному времени: «2026-12-21». toISOString дал бы дату по Гринвичу.
  function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 ? d : null;
  }
  function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return isoDate(d); }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 864e5); }
  // Сдвиг на n учебных дней (суббота и воскресенье пропускаются) — для дат СОч в примере
  function addSchoolDays(s, n) {
    let d = s;
    const dir = n < 0 ? -1 : 1;
    for (let left = Math.abs(n); left > 0;) {
      d = addDays(d, dir);
      const wd = parseISO(d).getDay();
      if (wd !== 0 && wd !== 6) left--;
    }
    return d;
  }

  /* ================= Части четвертной ================= */
  // ФО: среднее из оценок по 10-балльной шкале -> проценты (8,5 -> 85%)
  function foPct(s) { return s.fo.length ? s.fo.reduce((a, b) => a + b, 0) / s.fo.length * 10 : null; }
  // СОр: все набранные баллы делим на все максимумы (незаполненные строки пропускаем)
  function sorSum(s) {
    let got = 0, max = 0;
    for (const r of s.sor) {
      if (r.got === null || !(r.max > 0)) continue;
      got += Math.min(r.got, r.max);
      max += r.max;
    }
    return { got, max };
  }
  function sorPct(s) { const r = sorSum(s); return r.max > 0 ? r.got / r.max * 100 : null; }
  // Части итога с весами. sochGot = null — СОч пока не учитываем
  function parts(s, sochGot, w) {
    const out = [], f = foPct(s), r = sorPct(s);
    if (f !== null && w.fo > 0) out.push({ k: 'FO', p: f, w: w.fo });
    if (r !== null && w.sor > 0) out.push({ k: 'SOR', p: r, w: w.sor });
    if (s.hasSoch && sochGot !== null && s.soch.max > 0 && w.soch > 0)
      out.push({ k: 'SOCH', p: Math.min(sochGot, s.soch.max) / s.soch.max * 100, w: w.soch });
    return out;
  }
  // Итог = взвешенное среднее частей. Если части нет, её вес делится между остальными.
  function total(s, sochGot, w) {
    const ps = parts(s, sochGot, w), sw = ps.reduce((a, x) => a + x.w, 0);
    return sw > 0 ? ps.reduce((a, x) => a + x.w * x.p, 0) / sw : null;
  }
  // Процент -> оценка. Строго, без округления в пользу ученика.
  function grade(p) {
    if (p === null || p === undefined) return null;
    for (const l of LEVELS) if (p >= l.min - 1e-9) return l.g;
    return 2;
  }

  /* ================= Бинарный поиск ================= */
  // Минимальный балл за СОч, при котором выходит оценка target (null — не достать).
  // Итог растёт вместе с баллом, поэтому отрезок [0; max] делим пополам.
  // steps (необязательно) — сюда записываются шаги, чтобы показать их ученику.
  function needFor(s, target, w, steps) {
    const max = Math.floor(s.soch.max);
    if (!(max >= 1) || !(grade(total(s, max, w)) >= target)) return null;
    let lo = 0, hi = max;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2), p = total(s, mid, w), ok = grade(p) >= target;
      if (steps) steps.push({ lo, hi, mid, p, g: grade(p), ok });
      if (ok) hi = mid; else lo = mid + 1;
    }
    return lo;
  }

  /* ================= Разбор предмета ================= */
  function isPending(s, w) { return s.hasSoch && w.soch > 0 && !(s.soch.done && s.soch.got !== null); }
  function analyze(s, w) {
    if (isPending(s, w)) {
      if (!parts(s, null, w).length) return { kind: 'empty' };          // нет ни ФО, ни СОр
      if (!(s.soch.max >= 1)) return { kind: 'nomax', pct: total(s, null, w) };
      const max = Math.floor(s.soch.max);
      const needs = { 5: needFor(s, 5, w), 4: needFor(s, 4, w), 3: needFor(s, 3, w) };
      const best = grade(total(s, max, w));
      const need = best >= 3 ? needs[best] : null;
      return { kind: 'pending', pct: total(s, null, w), max, needs, best, need, ratio: best >= 3 ? need / max : 2 };
    }
    const pct = total(s, s.hasSoch ? s.soch.got : null, w);
    return pct === null ? { kind: 'empty' } : { kind: 'known', pct, grade: grade(pct) };
  }

  /* ================= «Реально ли?» ================= */
  // Уровень ученика: сколько % он обычно набирает на суммативных (СОр), а если их нет — по ФО
  function levelPct(s) {
    const r = sorPct(s);
    if (r !== null) return { p: r, src: 'sor' };
    const f = foPct(s);
    return f !== null ? { p: f, src: 'fo' } : null;
  }
  // Сколько баллов СОч это обычно (округляем вниз — честнее)
  function usualPts(L, max) { return Math.min(max, Math.floor(L.p / 100 * max + 1e-9)); }
  // Нужный % на СОч против обычного уровня: ≤ 0 — по силам, до +10 — с подготовкой, больше — рискованно
  function realism(s, a, g) {
    const n = a.needs[g];
    if (n === null) return { c: 'no' };
    if (n === 0) return { c: 'ok0' };
    const np = n / a.max * 100, L = levelPct(s);
    if (!L) { const r = n / a.max; return { c: r <= 0.5 ? 'ok' : r <= 0.75 ? 'mid' : 'hard', np }; }
    const gap = np - L.p;
    return { c: gap <= 0 ? 'ok' : gap <= 10 ? 'mid' : 'hard', gap, np, L };
  }
  // Надёжная цель: самая высокая оценка ниже g, которая по силам без подготовки
  function safeGoal(s, a, g) {
    for (let x = g - 1; x >= 3; x--) { const c = realism(s, a, x).c; if (c === 'ok' || c === 'ok0') return x; }
    return null;
  }

  /* ================= План по часам: рюкзак, динамическое программирование ================= */
  // Варианты цели по предмету: первый — «без подготовки», дальше — оценки выше и их цена в получасах
  function optionsOf(s, a, rate, w) {
    const L = levelPct(s);
    if (!L) return null;
    const M = a.max, k = usualPts(L, M), g0 = grade(total(s, k, w));
    const opts = [{ g: g0, u: 0, n: g0 >= 3 ? a.needs[g0] : null }];
    for (const g of [3, 4, 5]) {
      if (g <= g0 || a.needs[g] === null) continue;
      const gap = a.needs[g] / M * 100 - L.p;
      opts.push({ g, u: Math.max(1, Math.ceil(gap / rate / STEP - 1e-9)), n: a.needs[g] });
    }
    return { L, k, opts };
  }
  // items[i] — варианты i-го предмета (у каждого есть вариант ценой 0).
  // best[b] — лучшая сумма оценок по первым i предметам, если потратить не больше b получасов.
  // При равной сумме оценок берём вариант, где часов меньше (поэтому − o.u).
  function knapsack(items, B) {
    const K = 1e6;
    let prev = new Array(B + 1).fill(0);
    const choice = [];
    for (const opts of items) {
      const best = new Array(B + 1).fill(-Infinity), ch = new Array(B + 1).fill(0);
      opts.forEach((o, j) => {
        for (let b = o.u; b <= B; b++) {
          const v = prev[b - o.u] + o.g * K - o.u;
          if (v > best[b]) { best[b] = v; ch[b] = j; }
        }
      });
      choice.push(ch);
      prev = best;
    }
    // восстанавливаем выбор с конца таблицы
    const pick = new Array(items.length);
    let b = B;
    for (let i = items.length - 1; i >= 0; i--) { pick[i] = choice[i][b]; b -= items[i][pick[i]].u; }
    return pick;
  }
  function hoursPlan(subjects, w, hours, rate) {
    const rows = [], known = [];
    for (const s of subjects) {
      const a = analyze(s, w);
      if (a.kind === 'known') known.push(a.grade);
      else if (a.kind === 'pending') rows.push({ s, a, o: optionsOf(s, a, rate, w) });
    }
    const live = rows.filter((r) => r.o), B = Math.round(hours / STEP);
    const pick = knapsack(live.map((r) => r.o.opts), B);
    let used = 0, combos = 1;
    live.forEach((r, i) => { r.pick = r.o.opts[pick[i]]; used += r.pick.u; combos *= r.o.opts.length; });
    const avg = (gs) => (gs.length ? gs.reduce((x, y) => x + y, 0) / gs.length : null);
    return {
      rows, used, B, combos, cells: live.length * (B + 1), live: live.length,
      avg: avg(known.concat(live.map((r) => r.pick.g))),
      avg0: avg(known.concat(live.map((r) => r.o.opts[0].g)))
    };
  }

  /* ================= Расписание по дням ================= */
  // items: [{ id, units (получасы), due ('2026-12-23' — день СОч или null) }]
  // Часы предмета кладём на дни до его СОч. Сначала предметы с ближайшим СОч;
  // каждые полчаса — в самый свободный из подходящих дней (при равенстве — в более ранний).
  function schedule(items, today) {
    const list = items.filter((i) => i.units > 0).map((i) => {
      let last = i.due ? addDays(i.due, -1) : null;
      if (last && last < today) last = today;   // СОч сегодня или дата уже прошла — успеваем только сегодня
      return { id: i.id, units: i.units, last };
    });
    if (!list.length) return [];
    const dated = list.filter((i) => i.last).map((i) => i.last).sort();
    const horizon = dated.length ? dated[dated.length - 1] : addDays(today, 6);
    list.forEach((i) => { if (!i.last) i.last = horizon; });
    list.sort((x, y) => (x.last < y.last ? -1 : x.last > y.last ? 1 : y.units - x.units));
    const load = {}, put = {};
    for (const i of list) {
      for (let u = 0; u < i.units; u++) {
        let best = today, bl = Infinity;
        for (let d = today; d <= i.last; d = addDays(d, 1)) {
          const l = load[d] || 0;
          if (l < bl) { bl = l; best = d; }
        }
        load[best] = bl + 1;
        put[best] = put[best] || {};
        put[best][i.id] = (put[best][i.id] || 0) + 1;
      }
    }
    return Object.keys(put).sort().map((d) => ({
      date: d, units: load[d],
      items: list.filter((i) => put[d][i.id]).map((i) => ({ id: i.id, units: put[d][i.id] }))
    }));
  }

  /* ================= Оценки, вставленные текстом ================= */
  // Понимает строки вида «Алгебра: 8 7 9; СОр 8/10, 11 из 15; СОч из 25» и то же по-казахски (ҚБ, БЖБ/ББЖБ, ТЖБ).
  // Числа 1–10 — ФО, дроби — СОр, после «СОч» число — максимум, дробь — уже написанный СОч.
  const LET = 'A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі';
  const TOKEN = new RegExp('(\\d+(?:\\.\\d+)?)\\s*(?:/|из|of)\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)|([' + LET + '][' + LET + '.-]*)', 'gu');
  const MARKS = [
    ['fo', /^(фо|қб|кб)$/iu],
    ['sor', /^(сор|соры|бжб|ббжб)$/iu],
    ['soch', /^(соч|тжб)$/iu],
    ['skip', /^(итог|итого|средн\S*|ср\.|орташа|қорытынды|балл\S*|балдар|%)$/iu]
  ];
  const NO_SOCH = /(без|нет)\s+(соч|тжб)|(соч|тжб)\s*[:—–-]?\s*(нет|жоқ)/iu;
  function parseGrades(text) {
    const subjects = [];
    let cur = null, skipped = 0;
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      const line = raw.replace(/\t/g, ' ').trim();
      if (!line) continue;
      const got = { fo: [], sor: [], soch: null, noSoch: NO_SOCH.test(line) };
      const name = [];
      let mode = 'fo', data = false, m;
      TOKEN.lastIndex = 0;
      while ((m = TOKEN.exec(line))) {
        if (m[4] !== undefined) {
          const mk = MARKS.find(([, re]) => re.test(m[4]));
          if (mk) { mode = mk[0]; data = true; }
          else if (!data) name.push(m[4]);
          continue;
        }
        data = true;
        if (m[1] !== undefined) {                     // дробь: 8/10, 8 из 10
          const a = toNum(m[1]), b = toNum(m[2]);
          if (mode === 'skip' || !(b > 0) || a > b) { skipped++; continue; }
          if (mode === 'soch') got.soch = { done: true, got: a, max: b };
          else got.sor.push({ got: a, max: b });
        } else {                                      // одно число
          const n = toNum(m[3]);
          if (mode === 'soch' && Number.isInteger(n) && n >= 1 && n <= 100) got.soch = { done: false, got: null, max: n };
          else if (mode === 'fo' && Number.isInteger(n) && n >= 1 && n <= 10) got.fo.push(n);
          else skipped++;
        }
      }
      const nm = name.join(' ').replace(/[\s.:—–-]+$/u, '').trim().slice(0, 40);
      const has = got.fo.length || got.sor.length || got.soch || got.noSoch;
      if (nm) {
        cur = { name: nm, fo: [], sor: [], hasSoch: true, soch: { done: false, got: null, max: null, date: null } };
        subjects.push(cur);
      } else if (!has) continue;
      else if (!cur) {
        cur = { name: '', fo: [], sor: [], hasSoch: true, soch: { done: false, got: null, max: null, date: null } };
        subjects.push(cur);
      }
      cur.fo.push(...got.fo);
      cur.sor.push(...got.sor);
      if (got.soch) cur.soch = Object.assign(got.soch, { date: null });
      if (got.noSoch) cur.hasSoch = false;
    }
    // строки-заголовки без единой оценки предметами не считаем
    return { subjects: subjects.filter((s) => s.fo.length || s.sor.length || s.soch.max || !s.hasSoch), skipped };
  }

  /* ================= Проверка сохранённых данных ================= */
  // Всё, что достали из памяти браузера, чистим: битые данные не должны ломать приложение
  const uid = () => Math.random().toString(36).slice(2, 10);
  function cleanSubject(s) {
    const so = (s && typeof s.soch === 'object' && s.soch) || {};
    return {
      id: String(s.id || uid()).slice(0, 40),
      name: typeof s.name === 'string' ? s.name.slice(0, 40) : '',
      fo: (Array.isArray(s.fo) ? s.fo : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 10).slice(0, 200),
      sor: (Array.isArray(s.sor) ? s.sor : []).slice(0, 40).map((r) => ({ got: toNum(r && r.got), max: toNum(r && r.max) })),
      hasSoch: s.hasSoch !== false,
      soch: { done: !!so.done, got: toNum(so.got), max: toNum(so.max), date: parseISO(so.date) ? so.date : null }
    };
  }
  function clean(d, lang) {
    const subjects = (Array.isArray(d.subjects) ? d.subjects : []).filter((s) => s && typeof s === 'object').slice(0, 40).map(cleanSubject);
    const ids = new Set();
    subjects.forEach((s) => { while (ids.has(s.id)) s.id = uid(); ids.add(s.id); });
    const w = d.w && typeof d.w === 'object'
      ? { fo: toNum(d.w.fo) ?? 25, sor: toNum(d.w.sor) ?? 25, soch: toNum(d.w.soch) ?? 50 }
      : { ...PRESETS.mon };
    const h = toNum(d.hours);
    return {
      cur: subjects.some((s) => s.id === d.cur) ? d.cur : (subjects[0] ? subjects[0].id : null),
      preset: (PRESETS[d.preset] || d.preset === 'custom') ? d.preset : 'mon',
      w, subjects,
      demo: d.demo === true,
      lang: d.lang === 'kk' || d.lang === 'ru' ? d.lang : (lang || 'ru'),
      hours: h === null ? 6 : Math.min(MAX_HOURS, Math.round(h / STEP) * STEP),
      rate: RATES.includes(d.rate) ? d.rate : 5
    };
  }

  /* ================= Пример ================= */
  // Выдуманные оценки для показа. Даты СОч — ближайшие учебные дни от сегодняшнего.
  function demo(names, today) {
    const t = today || isoDate(new Date());
    const mk = (i, fo, sor, soch, hasSoch = true) =>
      ({ id: 'demo' + i, name: names[i], fo, sor: sor.map(([got, max]) => ({ got, max })), hasSoch, soch });
    const subjects = [
      mk(0, [8, 7, 9, 8, 10, 7], [[8, 10], [11, 15], [6, 8]], { done: false, got: null, max: 25, date: addSchoolDays(t, 2) }),
      mk(1, [6, 7, 5, 8, 6], [[5, 10], [9, 15]], { done: false, got: null, max: 30, date: addSchoolDays(t, 3) }),
      mk(2, [9, 10, 9, 10], [[10, 10], [14, 15]], { done: false, got: null, max: 20, date: addSchoolDays(t, 1) }),
      mk(3, [7, 8, 7], [[12, 20], [13, 20]], { done: false, got: null, max: 30, date: addSchoolDays(t, 4) }),
      mk(4, [8, 9, 8], [[7, 8], [9, 10]], { done: true, got: 21, max: 25, date: addSchoolDays(t, -1) }),
      mk(5, [10, 9, 10], [[9, 10], [10, 10]], { done: false, got: null, max: 20, date: null }, false)
    ];
    return { cur: subjects[0].id, preset: 'mon', w: { ...PRESETS.mon }, subjects, demo: true, hours: 6, rate: 5 };
  }

  /* ================= Календарь (.ics) ================= */
  // Файл открывается в Календаре iPhone, Google Календаре и Outlook; напоминания ставит сам календарь.
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // RFC 5545: строка не длиннее 75 байт, дальше перенос с пробелом; букву пополам не режем
  function icsFold(line) {
    const enc = new TextEncoder();
    let out = '', cur = '', len = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (len + b > 75) { out += cur + '\r\n '; cur = ''; len = 1; }
      cur += ch;
      len += b;
    }
    return out + cur;
  }
  // events: [{ uid, date, start ('17:00' или null — на весь день), minutes, title, note, alarm ('-PT10M') }]
  function ics(events, now) {
    const stamp = (now || new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const day = (d) => d.replace(/-/g, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vytyanu//School helper//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    for (const e of events) {
      L.push('BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + stamp);
      if (e.start) {
        const [h, m] = e.start.split(':').map(Number);
        const end = Math.min(23 * 60 + 59, h * 60 + m + e.minutes);
        L.push('DTSTART:' + day(e.date) + 'T' + pad(h) + pad(m) + '00',
          'DTEND:' + day(e.date) + 'T' + pad(Math.floor(end / 60)) + pad(end % 60) + '00');
      } else {
        L.push('DTSTART;VALUE=DATE:' + day(e.date), 'DTEND;VALUE=DATE:' + day(addDays(e.date, 1)));
      }
      L.push('SUMMARY:' + icsText(e.title));
      if (e.note) L.push('DESCRIPTION:' + icsText(e.note));
      if (e.alarm) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(e.title), 'TRIGGER:' + e.alarm, 'END:VALARM');
      L.push('END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.map(icsFold).join('\r\n') + '\r\n';
  }

  return {
    PRESETS, LEVELS, RATES, STEP, MAX_HOURS,
    toNum, isoDate, parseISO, addDays, daysBetween, addSchoolDays,
    foPct, sorSum, sorPct, parts, total, grade, needFor, isPending, analyze,
    levelPct, usualPts, realism, safeGoal, optionsOf, knapsack, hoursPlan, schedule,
    parseGrades, clean, cleanSubject, demo, ics, icsFold, uid
  };
}));
