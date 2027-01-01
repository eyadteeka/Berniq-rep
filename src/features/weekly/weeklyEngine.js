import { findAirport } from "../../data/airports";
import { reconcile } from "../../lib/agencyReport";
import { excelDate } from "../../lib/officialWorkbook";
import { codeKey, reportsOverlap, sameAgent } from "../../lib/parsers";
import { MONTH_KEYS, money, pad2, round2 } from "../../lib/format";
import { reportRange } from "../annual/reportRange";

/**
 * التقرير الأسبوعي: الأسبوع من الخميس إلى الأربعاء، وتاريخ الورقة الخميس الذي بعده.
 *   جدول الموظفين من تقارير الموظفين (صافي بعد الترجيع)، والصك في عمود «وابس» بقرار صاحب المشروع.
 *   العدد والقيمة والترجيع من عمود Status في التقرير الشامل، لكل الساينات.
 */
const DAYS = 7;
const THURSDAY = 4;
const HOME = "LY";
const REFUND = ["VOID", "REFUND"];

const sum = (list, pick) => round2(list.reduce((s, x) => s + pick(x), 0));

/** ينقل مفتاح YYYYMMDD عددًا من الأيام. */
export function shiftDay(key, days) {
  const date = excelDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

const weekDays = (from) => Array.from({ length: DAYS }, (_, i) => shiftDay(from, i));

export const showDay = (key) => `${pad2(key % 100)}/${pad2(Math.floor(key / 100) % 100)}/${Math.floor(key / 10000)}`;

/** كما في نموذج المكتب: «3 DEC26». */
export const formDay = (key) =>
  `${key % 100} ${MONTH_KEYS[(Math.floor(key / 100) % 100) - 1]}${pad2(Math.floor(key / 10000) % 100)}`;

/** الأسابيع التي تغطيها المدة كاملة، الأحدث أولًا: [{ from, to }]. */
export function fullWeeks(from, to) {
  const weeks = [];
  let start = shiftDay(from, (THURSDAY - excelDate(from).getUTCDay() + DAYS) % DAYS);
  for (; shiftDay(start, DAYS - 1) <= to; start = shiftDay(start, DAYS)) {
    weeks.unshift({ from: start, to: shiftDay(start, DAYS - 1) });
  }
  return weeks;
}

/**
 * أعداد وقيم الأسبوع من أسطر الشامل.
 * كل سطر ETKT رحلة واحدة، فتذكرة الذهاب والعودة رحلتان. والتذكرة التي فيها مطار واحد خارج ليبيا
 * دولية بكل رحلاتها، فيتطابق العدد مع القيمة. ما لا يُعرف مطاره لا يُنسب إلى الداخلي ولا الدولي.
 */
export function weekTickets(txns) {
  const sold = txns.filter((t) => t.status === "ETKT");
  const refunds = txns.filter((t) => REFUND.includes(t.status));

  const tickets = new Map();
  sold.forEach((t) => {
    const id = t.ticket ?? t;
    tickets.set(id, [...(tickets.get(id) ?? []), t]);
  });

  const groups = { domestic: [], international: [], unknown: [] };
  tickets.forEach((rows) => {
    const places = rows.flatMap((r) => r.route.split("-")).map(findAirport);
    const abroad = places.some((p) => p && p.country !== HOME);
    groups[abroad ? "international" : places.includes(null) ? "unknown" : "domestic"].push(...rows);
  });

  const total = (rows) => ({ count: rows.length, value: sum(rows, (t) => t.amount) });
  const codes = [...new Set(sold.flatMap((t) => t.route.split("-")))].sort();
  return {
    sold: total(sold),
    domestic: total(groups.domestic),
    international: total(groups.international),
    unknown: total(groups.unknown),
    refunds: { count: refunds.length, value: round2(-sum(refunds, (t) => t.amount)) },
    airports: codes.map((code) => ({
      code,
      ...findAirport(code),
      flights: sold.filter((t) => t.route.split("-").includes(code)).length,
    })),
    warnings: ticketWarnings(txns, sold, refunds),
  };
}

function ticketWarnings(txns, sold, refunds) {
  const out = [];
  const unknown = [...new Set(txns.flatMap((t) => t.route.split("-")))].filter((code) => !findAirport(code));
  if (unknown.length) {
    out.push(`رموز ليست في مرجع المطارات: ${unknown.join("، ")}. إن لم يُعرف نوع التذكرة فهي في الإجمالي، وليست في الداخلي ولا الدولي.`);
  }
  const loose = sold.filter((t) => !t.ticket).length;
  if (loose) out.push(`${loose} رحلة في الشامل بلا رقم تذكرة مقروء، فصُنّفت كل واحدة حسب خط سيرها وحده.`);
  const odd = txns.filter((t) => (t.amount < 0) !== refunds.includes(t) && t.amount);
  if (odd.length) {
    out.push(
      `قيم سالبة ليست بحالة VOID أو REFUND، أو ترجيع بقيمة موجبة: ${odd.map((t) => `${t.rloc} ${t.status} ${money(t.amount)}`).join("، ")}.`,
    );
  }
  return out;
}

/** صف لكل ساين له تقرير، بصافي أيام الأسبوع فقط. */
function weekPeople(reports, inWeek, names) {
  const people = new Map();
  reports.forEach((r) => {
    const key = codeKey(r.agentId);
    const row = people.get(key) ?? { key, name: names[key] || (r.agentId ?? r.file), cash: 0, check: 0, total: 0 };
    r.days.filter((d) => inWeek(d.key)).forEach((d) => {
      ["cash", "check", "total"].forEach((id) => {
        row[id] = round2(row[id] + d[id]);
      });
    });
    people.set(key, row);
  });
  return [...people.values()].sort((a, b) => b.total - a.total);
}

/** names: { codeKey: اسم الموظف } — الساين بلا اسم يظهر برمزه. */
export function buildWeek({ agency, reports, txnsOf, week, names = {} }) {
  const { from, to } = week;
  const inWeek = (key) => key >= from && key <= to;
  const txns = agency.txns.filter((t) => inWeek(t.key));
  const people = weekPeople(reports, inWeek, names);
  const tickets = weekTickets(txns);

  const own = reports.map((r) => {
    const [first, last] = r.days.length ? reportRange(r) : [from, to];
    return {
      agentId: r.agentId,
      total: sum(r.days.filter((d) => inWeek(d.key)), (d) => d.total),
      from: Math.max(first, from),
      to: Math.min(last, to),
      txns: txnsOf.get(r).filter((t) => inWeek(t.day.key)).map((t) => ({ rloc: t.rloc, date: t.day.display, amount: t.amount })),
    };
  });

  const warnings = [...tickets.warnings];
  own.forEach((r, i) => {
    if (r.from !== from || r.to !== to) warnings.push(`${reports[i].file ?? r.agentId}: التقرير لا يغطي الأسبوع كله.`);
  });
  people.forEach((p) => {
    const rest = round2(p.total - p.cash - p.check);
    if (rest) warnings.push(`${p.name}: ${money(rest)} في الإجمالي لا تُعرف طريقة دفعها، فليست في الكاش ولا «وابس».`);
  });

  return {
    ...week,
    issued: shiftDay(to, 1),
    people,
    totals: Object.fromEntries(["cash", "check", "total"].map((id) => [id, sum(people, (p) => p[id])])),
    ...tickets,
    warnings,
    match: reconcile({ ...agency, from, to, txns }, own),
  };
}

/**
 * هل تُسلَّم ورقة الأسبوع؟ بقواعد «إقفال الشهر» نفسها:
 * blockers: موظف يخالف الشامل، أو ملفان يكرّران أيامه، فلا تنزيل. warnings: تحتاج إقرارًا.
 */
export function reviewWeek({ report, reports, managerSign = "" }) {
  const { match, from, to } = report;
  const blockers = match.agents
    .filter((a) => a.status === "different")
    .map((a) =>
      a.diff
        ? `${a.agentId}: لا يطابق الشامل بفرق ${money(a.diff)}. التفصيل في بطاقة المطابقة أدناه.`
        : `${a.agentId}: مجموعه يطابق الشامل، لكن عملياته مختلفة. التفصيل في بطاقة المطابقة أدناه.`,
    );
  const inWeek = reports.map((r) => ({ ...r, days: r.days.filter((d) => d.key >= from && d.key <= to) }));
  inWeek.forEach((a, i) =>
    inWeek.slice(i + 1).forEach((b) => {
      if (sameAgent(a, b) && reportsOverlap(a, b)) {
        blockers.push(`${a.agentId}: الملفان ${a.file} و${b.file} يغطيان أيامًا مشتركة، فمبيعاتها محسوبة مرتين. أبقِ واحدًا منهما.`);
      }
    }),
  );
  const missing = match.agents.filter(
    (a) => a.status === "missing" && a.agency && codeKey(a.agentId) !== codeKey(managerSign),
  );
  return {
    blockers,
    warnings: [
      ...match.warnings,
      ...missing.map((a) => `الساين ${a.agentId} له ${money(a.agency)} في الشامل، ولا يوجد تقرير له بين الملفات.`),
    ],
  };
}

/**
 * الأسبوع الماضي من الشامل المحفوظ: { total, strangers }، أو null إن لم يغطِّ أيامه كلها.
 * ساين المدير خارجه لأنه ليس في جدول الموظفين. strangers ساينات داخلة في المجموع
 * وليس لها تقرير هذا الأسبوع، فقد يكون أحدها ساين مدير لم يُحدَّد بعد.
 */
export function previousWeek(store, from, people, isManager) {
  const days = weekDays(shiftDay(from, -DAYS)).map((key) => store[Math.floor(key / 100)]?.[key % 100]);
  if (days.includes(undefined)) return null;
  const sales = days.flatMap((codes) => Object.entries(codes)).filter(([code, amount]) => amount && !isManager(code));
  const known = new Set(people.map((p) => p.key));
  return {
    total: sum(sales, ([, amount]) => amount),
    strangers: [...new Set(sales.map(([code]) => code))].filter((code) => !known.has(code)).map((code) => code.toUpperCase()),
  };
}

/** نسبة التغيّر، أو null إن لم يُعرف الأسبوع الماضي أو كان صفرًا. */
export const change = (current, previous) => (previous ? (current - previous) / previous : null);
