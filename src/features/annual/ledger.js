import { MONTHS_AR, daysInMonth, round2 } from "../../lib/format";
import { codeKey } from "../../lib/parsers";
import { parseJson } from "../../lib/storage";

/**
 * السجل السنوي: مبيعات كل موظف يومًا بيوم، تُجمع من كل تقرير يُرفع في أي أداة.
 *
 * ledger: { years: { "2026": { people: [{ code, name }], cells: { [codeKey]: { "0".."11": cell } } } },
 *           pending: [part] }
 * cell:   { days: { "1": 100.5, "2": 0 }, amount, from }
 *   days   ما قرأته التقارير. اليوم المذكور بصفر يوم غطّاه تقرير بلا مبيعات، وغير المذكور لم يصل بعد.
 *   amount قيمة ثابتة للشهر تعلو على مجموع الأيام (من Excel أو كتابة يدوية)، أو null.
 * part:   نصيب موظف واحد في شهر واحد من ملف واحد. ما يخالف المحفوظ ينتظر في pending حتى يقرّر المستخدم.
 */

export const emptyLedger = () => ({ years: {}, pending: [] });

const EMPTY_CELL = { days: {}, amount: null, from: "report" };
const differs = (a, b) => Math.abs(a - b) >= 0.005;
const sum = (values) => round2(values.reduce((s, v) => s + v, 0));
const daysTotal = (days) => sum(Object.values(days));

/** إجمالي الشهر، أو null إن لم يصل عنه شيء. */
export function cellTotal(cell) {
  if (!cell) return null;
  if (cell.amount !== null) return cell.amount;
  return Object.keys(cell.days).length ? daysTotal(cell.days) : null;
}

export const partId = (p) =>
  JSON.stringify([codeKey(p.code), p.year, p.month, p.days ?? null, p.amount ?? null, p.gap ?? 0]);

export const partMonth = (p) => `${MONTHS_AR[p.month]} ${p.year}`;

/* ---------- ما يدخل السجل ---------- */

const RANGE_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function rangeSide(text) {
  const numeric = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/);
  const named = text.match(/^(\d{1,2})[\s-]*([a-z]{3})[a-z]*[\s-]*(\d{4}|\d{2})?$/i);
  const [, day, monthText, yearText] = numeric ?? named ?? [];
  const month = numeric ? Number(monthText) : RANGE_MONTHS.indexOf(monthText?.toLowerCase()) + 1;
  if (!month || month > 12) return null;
  const year = yearText ? Number(yearText) + (yearText.length === 2 ? 2000 : 0) : null;
  return { monthDay: month * 100 + Number(day), year };
}

/**
 * مدى التقرير [من، إلى] بمفاتيح YYYYMMDD. Videcom يكتبه كما طُلب: «1dec to 27dec» بلا سنة،
 * فتؤخذ السنة من المعاملات. المدى غير المفهوم يُختصر إلى ما بين أول معاملة وآخرها.
 */
export function reportRange(report) {
  const first = report.days[0].key;
  const last = report.days.at(-1).key;
  const sides = String(report.range ?? "").split(/\s+to\s+/i).map((s) => rangeSide(s.trim()));
  if (sides.length !== 2 || sides.includes(null)) return [first, last];
  const yearOf = (key) => Math.floor(key / 10000);
  let from = (sides[0].year ?? yearOf(first)) * 10000 + sides[0].monthDay;
  let to = (sides[1].year ?? yearOf(last)) * 10000 + sides[1].monthDay;
  if (sides[0].year === null && from > first) from -= 10000;
  if (sides[1].year === null && to < last) to += 10000;
  return from <= first && to >= last ? [from, to] : [first, last];
}

export function partsFromReports(reports) {
  const parts = [];
  const problems = [];

  reports.forEach((r) => {
    if (!r.agentId) {
      problems.push(`${r.file}: لم يُقرأ AgentID من الملف، فلم يُحفظ في السجل السنوي.`);
      return;
    }
    if (!r.days.length) {
      problems.push(`${r.file}: لا توجد فيه معاملات مؤرّخة، فلم يُحفظ في السجل السنوي.`);
      return;
    }

    const [from, to] = reportRange(r);
    const lastSale = r.days.at(-1).key;
    const sales = new Map(r.days.map((d) => [d.key, round2(d.total)]));
    const own = [];
    for (let ym = Math.floor(from / 100); ym <= Math.floor(to / 100); ym += ym % 100 === 12 ? 89 : 1) {
      const year = Math.floor(ym / 100);
      const month = (ym % 100) - 1;
      const days = {};
      for (let day = 1; day <= daysInMonth(year, month); day += 1) {
        const key = ym * 100 + day;
        if (key >= from && key <= to) days[day] = sales.get(key) ?? 0;
      }
      // بعد آخر معاملة قد يكون التقرير طُبع قبل نهاية المدى، فصفر تلك الأيام غير مؤكد.
      const last = Math.min(Math.max(lastSale - ym * 100, 0), 31);
      own.push({ code: r.agentId, year, month, days, last, gap: 0, from: "report", file: r.file });
    }
    const gap = r.reportedTotal === null ? 0 : round2(r.reportedTotal - r.dailyTotal);
    if (gap && own.length === 1) own[0].gap = gap;
    else if (gap) {
      problems.push(`${r.file}: مجموعه المطبوع لا يطابق معاملاته، ويغطي أكثر من شهر. حُفظت المعاملات كما قُرئت، فراجع أشهره.`);
    }
    parts.push(...own);
  });

  return { parts, problems };
}

const readAmount = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? round2(value) : null;
  const text = String(value).trim();
  return /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text) ? round2(text) : null;
};

/** ما يكتبه المستخدم: رقم، أو "" لمسح القيمة، أو null إن لم يكن رقمًا. */
export const parseAmount = (text) => (text.trim() === "" ? "" : readAmount(text));

/** يقرأ جدول Excel السنوي (قديمًا أو بعد تعديل الإدارة). الخلية الفارغة تُترك، وغير المقروءة تُذكر. */
export function partsFromTemplate(template, year, file) {
  const parts = [];
  const problems = template.missingCode.map((name) => `${name}: صف بلا Sine Code، فلم يُستورد.`);
  template.employees.forEach((e) => {
    template.monthCols.forEach((col, month) => {
      const raw = template.aoa[e.row]?.[col];
      if (raw === undefined || raw === null || String(raw).trim() === "") return;
      const amount = readAmount(raw);
      if (amount === null) problems.push(`${e.name}، ${MONTHS_AR[month]}: «${raw}» ليس رقمًا، فلم يُستورد.`);
      else parts.push({ code: e.code, year, month, amount, from: "excel", file });
    });
  });
  return { parts, problems, people: template.employees.map(({ code, name }) => ({ code, name })) };
}

/** السنة المكتوبة فوق الجدول، كما في الملف الذي يصدّره التطبيق. */
export function templateYear(template) {
  const above = template.aoa.slice(0, template.headerRow).flat().join(" ");
  const years = [...new Set(above.match(/\b20\d{2}\b/g))];
  return years.length === 1 ? Number(years[0]) : null;
}

/** الأشهر المقفلة قبل وجود السجل، وليست فيه بعد. */
export function partsFromArchive(archive, ledger) {
  return Object.values(archive).flatMap((record) =>
    record.agents
      .filter((a) => !getCell(ledger, { ...record, month: record.index, code: a.code }))
      .map((a) => ({
        code: a.code,
        name: a.name,
        year: record.year,
        month: record.index,
        amount: round2(a.total),
        from: "archive",
        file: `إقفال ${record.label}`,
      })),
  );
}

/* ---------- قراءة وكتابة الخلايا ---------- */

export const getCell = (ledger, { year, code, month }) =>
  ledger.years[year]?.cells[codeKey(code)]?.[month] ?? null;

function knownName(ledger, code) {
  const all = Object.values(ledger.years).flatMap((y) => y.people);
  return all.find((p) => codeKey(p.code) === codeKey(code) && p.name !== p.code)?.name ?? code;
}

const withYear = (ledger, year, change) => ({
  ...ledger,
  years: { ...ledger.years, [year]: change(ledger.years[year] ?? { people: [], cells: {} }) },
});

/** يضيف الموظف إن لم يكن في السنة، ويكمل كوده واسمه إن كانا ناقصين. الاسم المحفوظ لا يُستبدل. */
export function addPerson(ledger, year, { code: rawCode, name }) {
  const given = String(rawCode).trim();
  const found = ledger.years[year]?.people.find((p) => codeKey(p.code) === codeKey(given));
  const code = found && !(given.includes("/") && !found.code.includes("/")) ? found.code : given;
  const label =
    found && found.name !== found.code
      ? found.name
      : name && name !== rawCode
        ? name
        : knownName(ledger, code);
  if (found && found.code === code && found.name === label) return ledger;
  return withYear(ledger, year, (y) => ({
    ...y,
    people: found
      ? y.people.map((p) => (p === found ? { code, name: label } : p))
      : [...y.people, { code, name: label }],
  }));
}

/** cell = null يحذف الخلية. */
export function putCell(ledger, at, cell) {
  const key = codeKey(at.code);
  return withYear(addPerson(ledger, at.year, at), at.year, (y) => {
    const own = { ...y.cells[key] };
    if (cell) own[at.month] = cell;
    else delete own[at.month];
    return { ...y, cells: { ...y.cells, [key]: own } };
  });
}

export const renamePerson = (ledger, year, code, name) =>
  withYear(ledger, year, (y) => ({
    ...y,
    people: y.people.map((p) => (p.code === code ? { ...p, name: name.trim() || p.code } : p)),
  }));

export function removePerson(ledger, year, code) {
  const key = codeKey(code);
  const next = withYear(ledger, year, (y) => ({
    people: y.people.filter((p) => codeKey(p.code) !== key),
    cells: Object.fromEntries(Object.entries(y.cells).filter(([k]) => k !== key)),
  }));
  return {
    ...next,
    pending: next.pending.filter((p) => p.year !== Number(year) || codeKey(p.code) !== key),
  };
}

/** كتابة يدوية: رقم يثبّت قيمة الشهر، و"" يعيدها إلى مجموع التقارير أو يفرغها. */
export function editCell(ledger, at, amount) {
  const { days } = getCell(ledger, at) ?? EMPTY_CELL;
  if (amount !== "") return putCell(ledger, at, { days, amount, from: "manual" });
  return putCell(ledger, at, Object.keys(days).length ? { days, amount: null, from: "report" } : null);
}

/* ---------- المزامنة وكشف التضارب ---------- */

/**
 * يقارن جزءًا من تقرير بالمحفوظ:
 *   same     لا جديد (cell قد تحمل تفصيل الأيام الذي كان ناقصًا)
 *   add      جديد لا يخالف شيئًا، يُحفظ مباشرة
 *   conflict يخالف المحفوظ: options هي الخلية الناتجة عن كل اختيار، وdays الأيام المختلفة
 */
export function comparePart(ledger, part) {
  const stored = getCell(ledger, part);
  const cell = stored ?? EMPTY_CELL;
  const before = cellTotal(stored);

  if (!part.days) {
    const next = { days: cell.days, amount: part.amount, from: part.from };
    if (before === null) return { status: "add", cell: next };
    if (!differs(before, part.amount)) return { status: "same", cell };
    return { status: "conflict", before, days: [], options: { keep: stored, take: next } };
  }

  const added = {};
  const days = [];
  Object.entries(part.days).forEach(([day, now]) => {
    const old = cell.days[day];
    if (old === undefined) {
      if (now || Number(day) <= part.last) added[day] = now;
    } else if (differs(old, now)) days.push({ day: Number(day), before: old, now });
  });
  const merged = { ...cell.days, ...added };
  const taken = { ...merged };
  days.forEach((d) => {
    taken[d.day] = d.now;
  });

  if (!days.length && !Object.keys(added).length) return { status: "same", cell };

  const total = daysTotal(taken);
  const take = { days: taken, amount: null, from: "report" };
  const printed = part.gap ? { days: taken, amount: round2(total + part.gap), from: "printed" } : null;

  if (cell.amount !== null) {
    if (!differs(total, cell.amount)) return { status: "same", cell: take };
    if (printed && !differs(printed.amount, cell.amount)) return { status: "same", cell: printed };
    // تقرير يبدأ بعد أول الشهر قد يكون تكملة للمحفوظ. أما ما يبدأ من أوله فجمعه تكرار.
    const partial = !days.length && !("1" in part.days);
    const extra = partial && {
      days: taken,
      amount: round2(cell.amount + daysTotal(added)),
      from: cell.from,
    };
    return {
      status: "conflict",
      before,
      days,
      options: {
        keep: { ...cell, days: taken },
        take,
        ...(printed && { printed }),
        ...(extra && { add: extra }),
      },
    };
  }

  if (!days.length && !printed) return { status: "add", cell: take };
  return {
    status: "conflict",
    before,
    days,
    options: {
      keep: printed ? stored : { days: merged, amount: null, from: "report" },
      take,
      ...(printed && { printed }),
    },
  };
}

/** يحفظ ما لا خلاف عليه، ويضع المتضارب في الانتظار دون أن يمسّ القيمة المحفوظة. */
export function syncParts(ledger, parts, people = {}) {
  let next = ledger;
  const added = [];
  const touched = [];
  const waiting = [];
  let same = 0;
  let conflicts = 0;

  Object.entries(people).forEach(([year, list]) =>
    list.forEach((p) => {
      next = addPerson(next, year, p);
    }),
  );

  const known = new Set(next.pending.map(partId));
  parts.forEach((part) => {
    const result = comparePart(next, part);
    if (result.status === "conflict") {
      conflicts += 1;
      const id = partId(part);
      next = addPerson(next, part.year, part);
      if (known.has(id)) return;
      known.add(id);
      waiting.push(id);
      next = { ...next, pending: [...next.pending, part] };
      return;
    }
    const old = getCell(next, part);
    if (result.status === "same") same += 1;
    else added.push({ ...part, total: cellTotal(result.cell), before: cellTotal(old) });
    if (result.cell !== old) {
      touched.push({ at: { code: part.code, year: part.year, month: part.month }, old });
      next = putCell(next, part, result.cell);
    }
  });

  const joined = Object.entries(next.years).flatMap(([year, y]) =>
    y.people
      .filter((p) => !ledger.years[year]?.people.some((o) => codeKey(o.code) === codeKey(p.code)))
      .map((p) => ({ ...p, year })),
  );
  const strangers = [...new Set(joined.filter((p) => p.name === p.code).map((p) => p.code))];

  return { ledger: next, added, same, conflicts, strangers, undo: { touched, waiting, joined } };
}

/** يعيد ما غيّرته رفعة واحدة إلى ما كان عليه، ومعه الموظفون الذين أضافتهم ولم يبقَ لهم شيء. */
export function undoSync(ledger, { touched, waiting, joined }) {
  let next = [...touched].reverse().reduce((l, { at, old }) => putCell(l, at, old), ledger);
  next = { ...next, pending: next.pending.filter((p) => !waiting.includes(partId(p))) };
  joined.forEach(({ year, code }) => {
    const own = next.years[year]?.cells[codeKey(code)] ?? {};
    if (!Object.keys(own).length) next = removePerson(next, year, code);
  });
  return next;
}

/** choice: "keep" أو "take" أو "printed" أو "add"، أو { amount } لقيمة يكتبها المستخدم. */
export function resolvePart(ledger, part, choice) {
  const id = partId(part);
  const rest = { ...ledger, pending: ledger.pending.filter((p) => partId(p) !== id) };
  if (typeof choice === "object") {
    const days = { ...(getCell(ledger, part) ?? EMPTY_CELL).days, ...part.days };
    return putCell(rest, part, { days, amount: choice.amount, from: "manual" });
  }
  const result = comparePart(ledger, part);
  // تغيّر المحفوظ منذ التنبيه فلم يعد هناك خلاف.
  const cell = result.status === "conflict" ? result.options[choice] : result.cell;
  return cell ? putCell(rest, part, cell) : rest;
}

/* ---------- الجدول ---------- */

export function yearTable(ledger, year) {
  const { people, cells } = ledger.years[year] ?? { people: [], cells: {} };
  const rows = people.map((p) => {
    const own = cells[codeKey(p.code)] ?? {};
    const months = MONTHS_AR.map((_, m) => cellTotal(own[m]));
    return { ...p, cells: MONTHS_AR.map((_, m) => own[m] ?? null), months, total: sum(months.map((v) => v ?? 0)) };
  });
  const months = MONTHS_AR.map((_, m) => sum(rows.map((r) => r.months[m] ?? 0)));
  const total = sum(rows.map((r) => r.total));
  return {
    rows: rows.map((r) => ({ ...r, share: total ? r.total / total : 0 })),
    months,
    total,
  };
}

/* ---------- الحفظ والنسخ الاحتياطي ---------- */

const isMonth = (m) => /^([0-9]|1[01])$/.test(String(m));

function cleanDays(days) {
  if (!days || typeof days !== "object") return null;
  const entries = Object.entries(days);
  return entries.every(([d, v]) => /^([1-9]|[12]\d|3[01])$/.test(d) && Number.isFinite(v)) ? days : null;
}

function cleanCell(cell) {
  const days = cleanDays(cell?.days);
  const amount = cell?.amount ?? null;
  if (!days || (amount !== null && !Number.isFinite(amount))) return null;
  return { days, amount, from: String(cell.from ?? "report") };
}

function cleanYear(y) {
  const people = (Array.isArray(y?.people) ? y.people : [])
    .filter((p) => typeof p?.code === "string" && p.code.trim())
    .map((p) => ({ code: p.code, name: String(p.name ?? p.code) }));
  const cells = {};
  people.forEach((p) => {
    const key = codeKey(p.code);
    cells[key] = Object.fromEntries(
      Object.entries(y.cells?.[key] ?? {})
        .map(([m, c]) => [m, isMonth(m) ? cleanCell(c) : null])
        .filter(([, c]) => c),
    );
  });
  return { people, cells };
}

const validPart = (p) =>
  typeof p?.code === "string" &&
  Number.isInteger(p.year) &&
  isMonth(p.month) &&
  (p.days ? Boolean(cleanDays(p.days)) : Number.isFinite(p.amount));

export function parseLedger(raw) {
  const data = parseJson(raw);
  if (!data || typeof data !== "object") return emptyLedger();
  return {
    years: Object.fromEntries(
      Object.entries(data.years ?? {})
        .filter(([year]) => /^20\d{2}$/.test(year))
        .map(([year, y]) => [year, cleanYear(y)]),
    ),
    pending: (Array.isArray(data.pending) ? data.pending : []).filter(validPart),
  };
}

const BACKUP_KIND = "berniq-annual-ledger";

export const toLedgerBackup = (ledger) =>
  JSON.stringify({ kind: BACKUP_KIND, version: 1, ledger }, null, 2);

export function readLedgerBackup(raw) {
  const data = parseJson(raw);
  if (data?.kind !== BACKUP_KIND) throw new Error("هذا ليس ملف نسخة احتياطية من السجل السنوي.");
  const ledger = parseLedger(JSON.stringify(data.ledger ?? {}));
  if (!Object.keys(ledger.years).length) throw new Error("النسخة الاحتياطية لا تحتوي على أي سنة.");
  return ledger;
}
