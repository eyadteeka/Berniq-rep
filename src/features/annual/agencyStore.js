import { MONTHS_AR, daysInMonth, round2 } from "../../lib/format";
import { reconcile } from "../../lib/agencyReport";
import { codeKey, coveredMonths } from "../../lib/parsers";
import { parseJson } from "../../lib/storage";
import { cellTotal } from "./ledger";
import { reportRange } from "./reportRange";

/**
 * التقرير الشامل محفوظًا في المتصفح: مجموع كل ساين في كل يوم، بلا أسماء مسافرين ولا حجوزات.
 *
 * store: { "202612": { "1": { "1111aa": 250.5 }, "2": {} } }
 *   اليوم المذكور بلا مبيعات غطّاه الشامل، وغير المذكور لم يصل عنه شيء.
 *   الشامل الأحدث يحلّ محل الأقدم في الأيام التي يغطيها فقط.
 */
export const MATCH_LABELS = {
  matched: "مطابق",
  different: "غير مطابق",
  missing: "بلا تقرير",
  partial: "الشامل ناقص الأيام",
  none: "لم يُراجع مع الشامل",
};

const ymOf = (key) => Math.floor(key / 100);
const sum = (values) => round2(values.reduce((s, v) => s + v, 0));

export function parseAgencyStore(raw) {
  const data = parseJson(raw);
  if (!data || typeof data !== "object") return {};
  const validDay = ([day, codes]) =>
    /^([1-9]|[12]\d|3[01])$/.test(day) &&
    codes && typeof codes === "object" && Object.values(codes).every(Number.isFinite);
  return Object.fromEntries(
    Object.entries(data).filter(
      ([ym, days]) =>
        /^20\d{2}(0[1-9]|1[0-2])$/.test(ym) &&
        days && typeof days === "object" && Object.keys(days).length > 0 && Object.entries(days).every(validDay),
    ),
  );
}

export function addAgency(store, agency) {
  const next = { ...store };
  const fresh = new Set();
  const { from, to } = agency;
  for (let ym = ymOf(from); ym <= ymOf(to); ym += ym % 100 === 12 ? 89 : 1) {
    next[ym] = { ...next[ym] };
    const last = daysInMonth(Math.floor(ym / 100), (ym % 100) - 1);
    for (let day = 1; day <= last; day += 1) {
      const key = ym * 100 + day;
      if (key < from || key > to) continue;
      next[ym][day] = {};
      fresh.add(key);
    }
  }
  agency.txns.forEach((t) => {
    if (!fresh.has(t.key)) return;
    const codes = next[ymOf(t.key)][t.key % 100];
    const code = codeKey(t.agentId);
    codes[code] = round2((codes[code] ?? 0) + t.amount);
  });
  return next;
}

export const removeAgency = (store, ym) =>
  Object.fromEntries(Object.entries(store).filter(([key]) => key !== String(ym)));

/** يطابق تقارير رفعة واحدة بالشامل، حجزًا بحجز، في أشهر هذه التقارير فقط. */
export function matchReports(agency, reports, txnsOf) {
  const months = coveredMonths(reports).map((m) => m.year * 100 + m.index + 1);
  const from = Math.max(agency.from, months[0] * 100 + 1);
  const to = Math.min(agency.to, months.at(-1) * 100 + 31);
  const clipped = { ...agency, from, to, txns: agency.txns.filter((t) => t.key >= from && t.key <= to) };
  return reconcile(
    clipped,
    reports.map((r) => {
      const [first, last] = r.days.length ? reportRange(r) : [from, to];
      const txns = txnsOf.get(r).map((t) => ({ rloc: t.rloc, date: t.day.display, amount: t.amount }));
      return { agentId: r.agentId, total: r.totals.GRAND, from: first, to: last, txns };
    }),
  );
}

/**
 * يقارن شهرًا محفوظًا من الشامل بمجاميع الموظفين.
 * people: [{ code, total, days }] وdays مبيعات كل يوم { "1": 100 }، أو null إن لم يُعرف إلا المجموع.
 * الأيام التي لم يغطّها الشامل لا تدخل في المقارنة. وما لا تفصيل له مع شامل ناقص الأيام حالته partial.
 */
export function compareStored(stored, ym, people) {
  const covered = Object.keys(stored).map(Number).sort((a, b) => a - b);
  const full = covered.length === daysInMonth(Math.floor(ym / 100), (ym % 100) - 1);
  const byCode = new Map();
  Object.values(stored).forEach((codes) =>
    Object.entries(codes).forEach(([code, amount]) => byCode.set(code, round2((byCode.get(code) ?? 0) + amount))),
  );

  const agents = people
    .filter((p) => p.total !== null)
    .map((p) => {
      const agency = byCode.get(codeKey(p.code)) ?? 0;
      byCode.delete(codeKey(p.code));
      const outside = p.days && Object.keys(p.days).some((day) => !covered.includes(Number(day)) && p.days[day]);
      const report = outside ? sum(covered.map((day) => p.days[day] ?? 0)) : p.total;
      const diff = round2(agency - report);
      const status = !diff ? "matched" : !full && !p.days ? "partial" : "different";
      return { agentId: codeKey(p.code).toUpperCase(), agency, report, diff, status };
    })
    .filter((a) => a.agency || a.report);
  byCode.forEach((agency, code) => {
    if (agency) agents.push({ agentId: code.toUpperCase(), agency, report: null, diff: agency, status: "missing" });
  });
  agents.sort((a, b) => b.agency - a.agency);

  const total = sum(agents.map((a) => a.agency));
  const reported = sum(agents.map((a) => a.report ?? 0));
  const has = (status) => agents.some((a) => a.status === status);
  return {
    agents,
    total,
    reported,
    diff: round2(total - reported),
    foreign: [],
    warnings: [],
    full,
    from: covered[0],
    to: covered.at(-1),
    status: ["different", "partial", "matched"].find(has) ?? "missing",
  };
}

/**
 * فرق تقرير موظف عن الشامل المحفوظ في الأيام التي يغطيها الاثنان: { agency, report, diff }.
 * null إن لم يغطِّ الشامل أي يوم من مدة التقرير، فلا حكم عليه.
 */
export function agencyGap(store, report) {
  if (!report.agentId || !report.days.length) return null;
  const [from, to] = reportRange(report);
  const code = codeKey(report.agentId);
  const own = new Map(report.days.map((d) => [d.key, d.total]));
  let covered = 0;
  let days = 0;
  let agency = 0;
  let total = 0;
  for (let ym = ymOf(from); ym <= ymOf(to); ym += ym % 100 === 12 ? 89 : 1) {
    const last = daysInMonth(Math.floor(ym / 100), (ym % 100) - 1);
    for (let day = 1; day <= last; day += 1) {
      const key = ym * 100 + day;
      if (key < from || key > to) continue;
      days += 1;
      const codes = store[ym]?.[day];
      if (!codes) continue;
      covered += 1;
      agency += codes[code] ?? 0;
      total += own.get(key) ?? 0;
    }
  }
  if (!covered) return null;
  // المجموع المطبوع يخص مدة التقرير كلها، فلا يدخل إلا إن غطّاها الشامل كاملة.
  if (covered === days && report.reportedTotal !== null) total = report.reportedTotal;
  return { agency: round2(agency), report: round2(total), diff: round2(agency - total) };
}

/** حالة كل شهر في السنة: [{ ym, label, total, match }]، وmatch فارغة إن لم يُرفع شامله. */
export function yearMatches(store, table, year) {
  return MONTHS_AR.map((name, index) => {
    const ym = year * 100 + index + 1;
    const people = table.rows.map((r) => {
      const cell = r.cells[index];
      return { code: r.code, total: cellTotal(cell), days: cell && cell.amount === null ? cell.days : null };
    });
    const known = people.some((p) => p.total !== null);
    const match = store[ym] ? compareStored(store[ym], ym, people) : null;
    return { ym, label: `${name} ${year}`, total: known ? table.months[index] : null, match };
  }).filter((m) => m.match || m.total !== null);
}
