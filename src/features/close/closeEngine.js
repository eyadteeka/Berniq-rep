import { MONTHS_AR, WEEKDAYS_AR, daysInMonth, money, pad2, round2, toNumber } from "../../lib/format";
import {
  aggregateAgents,
  codeKey,
  coveredMonths,
  dropDuplicateReports,
  refundedOf,
  reportWarnings,
} from "../../lib/parsers";
import { parseJson } from "../../lib/storage";
import { compareStored, matchReports } from "../annual/agencyStore";
import { buildEntries } from "../annual/annualEngine";
import { cellTotal, knownName } from "../annual/ledger";
import { monthReports } from "../annual/reportStore";

const monthKey = (year, index) => `${year}-${pad2(index + 1)}`;
const sameCode = (a, b) => codeKey(a) === codeKey(b);

/** السنوات المذكورة في اسم الملف السنوي أو فوق صف العناوين. */
function templateYears(template, fileName) {
  const above = template.aoa.slice(0, template.headerRow).flat();
  const found = [fileName, template.sheetName, ...above].join(" ").match(/\b20\d{2}\b/g);
  return [...new Set((found ?? []).map(Number))];
}

/** المطابقة بالشامل المرفوع مع التقارير، وإلا بالمحفوظ من رفعة سابقة، وإلا null. */
function matchMonth({ month, agency, txnsOf, stored, unique }) {
  const ym = month.year * 100 + month.index + 1;
  if (!agency) {
    if (!stored[ym]) return null;
    const people = unique
      .filter((r) => r.agentId)
      .map((r) => ({
        code: r.agentId,
        total: r.totals.GRAND,
        days: Object.fromEntries(r.days.map((d) => [d.key % 100, d.total])),
      }));
    return { ...compareStored(stored[ym], ym, people), saved: true };
  }
  const from = ym * 100 + 1;
  const last = ym * 100 + daysInMonth(month.year, month.index);
  if (agency.to < from || agency.from > last) return { outside: true };
  const match = matchReports(agency, unique, txnsOf);
  return {
    ...match,
    full: agency.from <= from && agency.to >= last,
    from: Math.max(agency.from, from) % 100,
    to: Math.min(agency.to, last) % 100,
  };
}

/**
 * يفحص تقارير الشهر قبل إقفاله.
 * blockers: أرقام لا يمكن الوثوق بها، فلا إقفال ولا تنزيل حتى تُعالج.
 * warnings: تحتاج عين المشرف، ثم يُقفل الشهر بإقرار منه.
 *
 * expected: موظفو آخر شهر مقفل، يُستخدمون لكشف الناقص إن لم يُرفع الملف السنوي.
 * agency, txnsOf: التقرير الشامل ومعاملات التقارير كما أعادها parseReportFiles.
 * knownAs: اسم الموظف من السجل السنوي، لمن لم يُذكر اسمه في expected.
 * stored: أرقام الشامل المحفوظة (agencyStore). managerSign: ساين مدير المحطة، بلا تقرير عمدًا.
 */
export function reviewMonth({
  reports,
  failed = [],
  template = null,
  templateFile = "",
  expected = [],
  agency = null,
  txnsOf = new Map(),
  stored = {},
  managerSign = "",
  knownAs = (code) => code,
}) {
  const { unique } = dropDuplicateReports(reports);
  const { entries: raw, problems, notes } = buildEntries(reports);
  const roster = template ? template.employees : expected;
  const nameOf = (code) =>
    roster.find((e) => sameCode(e.code, code) && e.name !== e.code)?.name ?? knownAs(code);
  const entries = raw.map((e) => ({ ...e, name: nameOf(e.code) }));

  const blockers = [...failed, ...problems];
  const warnings = [...notes, ...reportWarnings(unique)];

  const months = coveredMonths(unique);
  if (!months.length && !blockers.length) blockers.push("لا توجد معاملات مؤرّخة في التقارير.");
  if (months.length > 1) {
    const detail = unique.map((r) => `${r.file} (${coveredMonths([r]).map((m) => m.label).join(" + ")})`);
    blockers.push(`التقارير تغطي أكثر من شهر: ${detail.join("، ")}. أبقِ ملفات شهر واحد.`);
  }
  const month = months.length === 1 ? { ...months[0], key: monthKey(months[0].year, months[0].index) } : null;

  const report = aggregateAgents(unique);
  if (report.missingFop.length) {
    warnings.push(
      `معاملات بلا طريقة دفع في تقارير: ${report.missingFop.join("، ")}. تدخل في المجموع ولا تظهر في الكاش أو الصك.`,
    );
  }

  // المبيعات اليومية تُجمع من المعاملات، والملف السنوي من المجموع المطبوع.
  const total = round2(entries.reduce((s, e) => s + e.total, 0));
  if (!blockers.length && Math.abs(total - report.totals.total) >= 0.01) {
    warnings.push(
      `الورقتان لن تتطابقا: تقرير المبيعات يظهر ${money(report.totals.total)} (مجموع المعاملات)، والملف السنوي والإقفال ${money(total)} (المجموع المطبوع في التقارير). المعتمد هو المطبوع، فراجع الفرق قبل التسليم.`,
    );
  }

  let match = blockers.length ? null : matchMonth({ month, agency, txnsOf, stored, unique });
  if (match?.outside) {
    blockers.push(`التقرير الشامل المرفوع لا يغطي ${month.label}.`);
    match = null;
  }
  const different = match?.agents.filter((a) => a.status === "different") ?? [];
  different.forEach((a) =>
    blockers.push(`${nameOf(a.agentId)}: لا يطابق الشامل بفرق ${money(a.diff)}. التفصيل في بطاقة المطابقة أدناه.`),
  );
  if (match) {
    warnings.push(...match.warnings);
    if (!match.full) {
      warnings.push(
        `الشامل يغطي من يوم ${match.from} إلى يوم ${match.to} فقط، فبقية أيام ${month.label} لم تُراجع معه.`,
      );
    }
  }

  const checklist = entries.map((e) => {
    const own = unique.filter((r) => r.agentId && sameCode(r.agentId, e.code));
    const known = !template || roster.some((x) => sameCode(x.code, e.code));
    const status = different.some((a) => sameCode(a.agentId, e.code)) ? "different" : !known ? "unknown" : reportWarnings(own).length ? "check" : "ok";
    const range = own.map((r) => r.range).filter(Boolean).join(" + ");
    return { code: e.code, name: e.name, total: e.total, range, status };
  });

  unique.forEach((r) => {
    if (r.agentId && !checklist.some((c) => sameCode(c.code, r.agentId))) {
      checklist.push({ code: r.agentId, name: nameOf(r.agentId), total: null, status: "blocked" });
    }
  });

  const missing = roster.filter((e) => !checklist.some((c) => sameCode(c.code, e.code)));
  missing.forEach((e) => checklist.push({ code: e.code, name: e.name, total: null, status: "missing" }));

  if (missing.length) warnings.push(`لم يصل تقرير: ${missing.map((e) => e.name).join("، ")}.`);
  match?.agents
    .filter((a) => a.status === "missing" && a.agency && !sameCode(a.agentId, managerSign))
    .filter((a) => !missing.some((e) => sameCode(e.code, a.agentId)))
    .forEach((a) =>
      warnings.push(`الساين ${a.agentId} له ${money(a.agency)} في الشامل، ولا يوجد تقرير له بين الملفات.`),
    );
  const unknown = checklist.filter((c) => c.status === "unknown");
  if (unknown.length) {
    warnings.push(`أكواد غير موجودة في الملف السنوي ولن تُكتب فيه: ${unknown.map((c) => c.code).join("، ")}.`);
  }
  if (template && month) {
    const years = templateYears(template, templateFile);
    if (years.length && !years.includes(month.year)) {
      warnings.push(`الملف السنوي يبدو لسنة ${years.join("، ")} والتقارير لسنة ${month.year}.`);
    }
  }

  return {
    month,
    blockers,
    warnings,
    checklist,
    entries,
    agents: unique,
    report,
    total,
    match,
  };
}

/* ---------- الأرشيف: { "2026-08": record } ---------- */

export function toRecord(review, supervisor, closedAt = new Date().toISOString()) {
  const { key, year, index, label } = review.month;
  return {
    key,
    year,
    index,
    label,
    closedAt,
    supervisor,
    total: review.total,
    cash: review.report.totals.cash,
    check: review.report.totals.check,
    agents: review.entries.map(({ code, name, total }) => ({ code, name, total })),
  };
}

function cleanRecord(key, r) {
  const m = key.match(/^(20\d{2})-(0[1-9]|1[0-2])$/);
  if (!m || !Number.isFinite(r?.total) || !Array.isArray(r.agents)) return null;
  const agents = r.agents.filter((a) => typeof a?.code === "string" && Number.isFinite(a.total));
  if (agents.length !== r.agents.length) return null;
  const year = Number(m[1]);
  const index = Number(m[2]) - 1;
  return {
    key,
    year,
    index,
    label: `${MONTHS_AR[index]} ${year}`,
    closedAt: Number.isNaN(Date.parse(r.closedAt)) ? "" : r.closedAt,
    supervisor: String(r.supervisor ?? ""),
    total: r.total,
    cash: toNumber(r.cash),
    check: toNumber(r.check),
    agents: agents.map((a) => ({ code: a.code, name: String(a.name ?? a.code), total: a.total })),
  };
}

export function parseArchive(raw) {
  const data = parseJson(raw);
  if (!data || typeof data !== "object") return {};
  return Object.fromEntries(
    Object.entries(data)
      .map(([key, r]) => [key, cleanRecord(key, r)])
      .filter(([, r]) => r),
  );
}

const BACKUP_KIND = "berniq-month-archive";

/** ملف الأرشيف وحده، كما كان يُنزَّل قبل النسخة الاحتياطية الشاملة (features/backup). */
export function readBackup(raw) {
  const data = parseJson(raw);
  if (data?.kind !== BACKUP_KIND) throw new Error("هذا ليس ملف نسخة احتياطية من التطبيق.");
  const months = parseArchive(JSON.stringify(data.months ?? {}));
  if (!Object.keys(months).length) throw new Error("النسخة الاحتياطية لا تحتوي على أي شهر صالح.");
  return months;
}

/** عند وجود الشهر في الجهتين يبقى الإقفال الأحدث. */
export function mergeArchives(current, incoming) {
  const merged = { ...current };
  Object.entries(incoming).forEach(([key, r]) => {
    if (!merged[key] || r.closedAt > merged[key].closedAt) merged[key] = r;
  });
  return merged;
}

/** حالة شهر مقفل مع الشامل المحفوظ. تُحسب عند العرض، فتتغيّر إن رُفع شامل أحدث. */
export function recordStatus(record, stored) {
  const ym = record.year * 100 + record.index + 1;
  if (!stored[ym]) return "none";
  return compareStored(stored[ym], ym, record.agents.map((a) => ({ ...a, days: null }))).status;
}

/**
 * ما يختلف بين شهر مقفل والسجل السنوي: [{ code, name, closed, annual }].
 * الموظف الذي لا قيمة له في السجل لا يُعدّ اختلافًا: «التقرير السنوي» يعرض إضافته.
 */
export function ledgerGaps(record, ledger) {
  const year = ledger.years[record.year];
  if (!year) return [];
  const closed = new Map(record.agents.map((a) => [codeKey(a.code), a]));
  const codes = new Set([...closed.keys(), ...Object.keys(year.cells)]);
  return [...codes].flatMap((id) => {
    const annual = cellTotal(year.cells[id]?.[record.index]);
    const own = closed.get(id);
    const total = own?.total ?? 0;
    if (annual === null || Math.abs(annual - total) < 0.01) return [];
    const code = own?.code ?? year.people.find((p) => codeKey(p.code) === id)?.code ?? id;
    return [{ code, name: own && own.name !== own.code ? own.name : knownName(ledger, code), closed: total, annual }];
  });
}

export const archiveList = (archive) =>
  Object.values(archive).sort((a, b) => b.key.localeCompare(a.key));

/* ---------- المقارنة ---------- */

function fromTemplate(template, index, year) {
  if (!template || index < 0) return null;
  const agents = template.employees.map((e) => ({
    code: e.code,
    name: e.name,
    total: toNumber(template.aoa[e.row]?.[template.monthCols[index]]),
  }));
  const total = round2(agents.reduce((s, a) => s + a.total, 0));
  return total ? { label: `${MONTHS_AR[index]} ${year}`, total, agents } : null;
}

/** شهر لم يُقفل لكن تقاريره محفوظة. open: قد تنقصه تقارير، فيُذكر ذلك عند عرضه. */
function fromReports(stored, year, index) {
  const { entries, problems } = buildEntries(monthReports(stored, year * 100 + index + 1));
  if (!entries.length || problems.length) return null;
  return {
    label: `${MONTHS_AR[index]} ${year}`,
    total: round2(entries.reduce((s, e) => s + e.total, 0)),
    agents: entries.map((e) => ({ ...e, name: e.code })),
    open: true,
  };
}

const beforeMonth = ({ year, index }) => (index === 0 ? { year: year - 1, index: 11 } : { year, index: index - 1 });

export const change = (now, before) => (before > 0 ? (now - before) / before : null);

/**
 * يقارن الشهر بالسابق وبنفس الشهر من السنة الماضية.
 * المصدر بالترتيب: الشهر المقفل، ثم الملف السنوي المرفوع، ثم التقارير المحفوظة (stored).
 */
export function compareMonth({ review, archive, template, stored = [] }) {
  const { year, index } = review.month;
  const prev = beforeMonth(review.month);
  const previous =
    archive[monthKey(prev.year, prev.index)] ??
    fromTemplate(template, index - 1, year) ??
    fromReports(stored, prev.year, prev.index);
  const lastYear = archive[monthKey(year - 1, index)] ?? fromReports(stored, year - 1, index);

  const people = new Map();
  const add = (list, field) =>
    list?.forEach((a) => {
      const id = codeKey(a.code);
      const row = people.get(id) ?? { code: a.code, name: a.name, now: 0, previous: 0, lastYear: 0 };
      row[field] = a.total;
      people.set(id, row);
    });
  add(review.entries, "now");
  add(previous?.agents, "previous");
  add(lastYear?.agents, "lastYear");

  return {
    previous: previous && { label: previous.label, total: previous.total, open: previous.open },
    lastYear: lastYear && { label: lastYear.label, total: lastYear.total, open: lastYear.open },
    rows: [...people.values()]
      .filter((r) => r.now || r.previous || r.lastYear)
      .sort((a, b) => b.now - a.now),
  };
}

/* ---------- تفاصيل الشهر: كل يوم وكل موظف ---------- */

/**
 * people: نصيب كل موظف من الشهر، ومعه مجموعه في الشهر السابق.
 * days: كل أيام الشهر. by مبيعات كل موظف في اليوم { [codeKey]: 100 }، وprevious اليوم نفسه من
 *   الشهر السابق من التقارير المحفوظة، أو null إن لم تكن محفوظة أو لم يوجد اليوم فيه.
 * previousDays: مجموع أيام الشهر السابق المحفوظة، أو null. يخالف إجماليه إن نقصت تقاريره.
 */
export function monthDetail({ review, comparison, stored = [] }) {
  const { agents, month, report } = review;
  const sum = (list, pick) => round2(list.reduce((s, x) => s + pick(x), 0));

  const people = comparison.rows.map((row) => {
    const own = agents.filter((a) => sameCode(a.agentId, row.code));
    return {
      ...row,
      id: codeKey(row.code),
      cash: sum(own, (a) => a.net.cash),
      check: sum(own, (a) => a.net.check),
      refunded: sum(own, refundedOf),
    };
  });

  const prev = beforeMonth(month);
  const old = monthReports(stored, prev.year * 100 + prev.index + 1);
  // تقارير متداخلة للموظف نفسه: جمع أيامها يكرّر المبيعات، فلا تُعرض.
  const usable = old.length > 0 && !buildEntries(old).problems.length;
  const before = usable ? aggregateAgents(old) : null;
  const beforeOn = new Map(before?.rows.map((r) => [r.key % 100, r.total]));

  const days = report.rows.map((row) => ({
    ...row,
    day: row.key % 100,
    weekday: WEEKDAYS_AR[new Date(month.year, month.index, row.key % 100).getDay()],
    by: Object.fromEntries(
      people.map((p) => [
        p.id,
        sum(
          agents.filter((a) => sameCode(a.agentId, p.code)).flatMap((a) => a.days.filter((d) => d.key === row.key)),
          (d) => d.total,
        ),
      ]),
    ),
    previous: beforeOn.get(row.key % 100) ?? null,
  }));

  return { people, days, previousDays: before && before.totals.total };
}
