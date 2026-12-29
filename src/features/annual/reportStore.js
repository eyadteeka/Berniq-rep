import { coveredMonths, reportKey, sameAgent, unassignedOf } from "../../lib/parsers";
import { round2 } from "../../lib/format";
import { parseJson } from "../../lib/storage";
import { reportRange } from "./reportRange";

/**
 * تقارير Videcom كما قُرئت، محفوظة في المتصفح ليُفتح أي شهر سابق دون رفع ملفاته من جديد.
 * تُحفظ الأرقام المقروءة لا ملف PDF نفسه، لأن مساحة المتصفح لا تسع الملفات.
 */
const ymOf = (key) => Math.floor(key / 100);

export function parseReportStore(raw) {
  const data = parseJson(raw);
  if (!Array.isArray(data)) return [];
  return data.filter(
    (r) =>
      typeof r?.agentId === "string" &&
      Number.isFinite(r.totals?.GRAND) &&
      Number.isFinite(r.net?.cash) &&
      Number.isFinite(r.net?.check) &&
      Array.isArray(r.days) &&
      r.days.length > 0 &&
      r.days.every((d) => [d.key, d.cash, d.check, d.total].every(Number.isFinite)),
  );
}

export function addToStore(store, reports, savedAt = new Date().toISOString()) {
  const known = new Set(store.map(reportKey));
  const fresh = reports.filter((r) => {
    if (!r.agentId || !r.days.length || known.has(reportKey(r))) return false;
    known.add(reportKey(r));
    return true;
  });
  return [...store, ...fresh.map((r) => ({ ...r, savedAt }))];
}

export const removeFromStore = (store, keys) => store.filter((r) => !keys.includes(reportKey(r)));

/** الأشهر التي لها تقارير، الأحدث أولًا: [{ ym: 202612, label }]. */
export const storedMonths = (store) =>
  coveredMonths(store)
    .map(({ year, index, label }) => ({ ym: year * 100 + index + 1, label }))
    .reverse();

/** تقرير أحدث للموظف نفسه يغطي كل أيام هذا التقرير، فجمعهما تكرار. */
const isReplaced = (report, newer) =>
  newer.some((n) => {
    if (!sameAgent(report, n)) return false;
    const [from, to] = reportRange(n);
    return report.days.every((d) => d.key >= from && d.key <= to);
  });

function sliceMonth(report, ym) {
  const days = report.days.filter((d) => ymOf(d.key) === ym);
  if (days.length === report.days.length) return report;
  const sum = (pick) => round2(days.reduce((s, d) => s + pick(d), 0));
  const total = sum((d) => d.total);
  const codes = Object.keys(report.totals).filter((code) => code !== "GRAND");
  return {
    ...report,
    days,
    totals: { ...Object.fromEntries(codes.map((code) => [code, sum((d) => d[code] ?? 0)])), GRAND: total },
    net: { cash: sum((d) => d.cash), check: sum((d) => d.check) },
    unresolvedRefunds: report.unresolvedRefunds?.filter((r) => ymOf(r.key) === ym),
    dailyTotal: total,
    // المجموع المطبوع لكل المدى، فلا يُقارن بشهر واحد منه.
    reportedTotal: null,
    codeGaps: [],
    unassigned: unassignedOf(days),
  };
}

/** تقارير شهر واحد جاهزة لتقرير المبيعات، بلا ما حلّ محله تقرير أحدث. */
export function monthReports(store, ym) {
  return store
    .filter((r, i) => !isReplaced(r, store.slice(i + 1)))
    .filter((r) => r.days.some((d) => ymOf(d.key) === ym))
    .map((r) => sliceMonth(r, ym));
}
