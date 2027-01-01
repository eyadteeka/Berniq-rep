import { codeKey } from "./parsers";
import { money, parseDayKey, round2, toNumber } from "./format";

/* ------------------------------------------------------------------ *
 * Videcom — "Agency Sales & Commission Report" (التقرير الشامل)        *
 *    كل تذكرة ثلاثة أسطر: «215 تاريخ البيع»، ثم سطر البيانات،          *
 *    ثم «رقم التذكرة ووقت البيع».                                      *
 *    سطر البيانات: الاسم RLOC Route (Class) Flt# FlightDate Status    *
 *                  أرقام… NetFare W/Tax AgentID                       *
 *    عند حافة الصفحة قد تنطبع الأسطر الثلاثة على ارتفاع واحد، فيأتي     *
 *    التاريخ أو رقم التذكرة بين (Class) وFlt#.                          *
 *    اسم المسافر لا يُقرأ ولا يُحفظ.                                     *
 * ------------------------------------------------------------------ */

// رمز الشركة في Flt# فيه حرف دائمًا، وبه يُفرَّق عن «215 تاريخ البيع» المنطبع على السطر نفسه.
const ROW =
  /\b([A-Z0-9]{6}) ([A-Z]{3}-[A-Z]{3}) \(\w*\)((?: [\d/:]+)*) (?:[A-Z][A-Z0-9]|\d[A-Z])\d+ \d{2}\/\d{2}\/\d{4} (.+)$/;
const ISSUED = /(?:^| )(\d{2}\/\d{2}\/\d{4})(?= |$)/;
const TICKET = /(?:^| )(\d{10})\/\d+\b/;
const isAmount = (token) => /^-?[\d,]*\.?\d+$/.test(token);
const sum = (list, pick) => round2(list.reduce((s, x) => s + pick(x), 0));

/** تاريخ مثل 01-Dec-2026 إلى مفتاح 20261201. */
function headerDay(line, label) {
  const m = line?.match(new RegExp(`${label}:?\\s*(\\d{1,2})-([A-Za-z]{3})-(\\d{4})`, "i"));
  if (!m) return null;
  const month = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()) / 3 + 1;
  return Number(m[3]) * 10000 + month * 100 + Number(m[1]);
}

export const isAgencyReport = (lines) => lines.slice(0, 15).some((l) => /Agency Sales\s*&\s*Commission/i.test(l));

export function readAgencyReport(lines) {
  const header = lines.find((l) => /Start Date/i.test(l));
  if (!lines.some((l) => /Face-Value.*Net Fare/i.test(l))) {
    throw new Error(
      "التقرير الشامل مقصوص: عمودا Net Fare وAgent ID لا يظهران. اطبعه بالعرض مع تصغير المقاس حتى يظهر آخر عمود.",
    );
  }

  const txns = [];
  const printed = {};
  let currency = null;
  let day = null;
  let skipped = 0;

  lines.forEach((line) => {
    const cur = line.match(/^Currency ([A-Z]{3})\b/);
    if (cur) [, currency] = cur;

    const issued = line.match(/^\d{3} (\d{2}\/\d{2}\/\d{4})$/);
    if (issued) day = parseDayKey(issued[1]);

    const totals = line.match(/^TOTALS for ([A-Z]{3}) (.+)$/);
    if (totals) printed[totals[1]] = toNumber(totals[2].split(" ").at(-2));

    const row = line.match(ROW);
    if (!row) {
      const ticket = line.match(TICKET);
      if (ticket && txns.length) txns.at(-1).ticket ??= ticket[1];
      // سطر يشبه سطر بيانات ولم يُفهم يُعدّ ولا يُهمل بصمت.
      if (/ [A-Z]{3}-[A-Z]{3} /.test(line)) skipped += 1;
      return;
    }
    const merged = row[3].match(ISSUED);
    if (merged) day = parseDayKey(merged[1]);
    // بعد الحالة أرقام متتابعة آخرها NetFare ثم W/Tax، ويليها رمز الموظف.
    const [status, ...cells] = row[4].split(" ");
    const at = cells.findIndex((c) => !isAmount(c));
    if (at < 2 || !currency || !day) {
      skipped += 1;
      return;
    }
    txns.push({
      rloc: row[1],
      route: row[2],
      status,
      ticket: row[3].match(TICKET)?.[1] ?? null,
      key: day.key,
      date: day.display,
      currency,
      amount: toNumber(cells[at - 2]),
      agentId: cells[at],
    });
    // لكل تذكرة تاريخها، فإن لم يُقرأ تُعدّ مع ما لم يُقرأ بدل أن تأخذ تاريخ التي قبلها.
    day = null;
  });

  if (!txns.length) throw new Error("لم يُعثر على مبيعات في التقرير الشامل.");
  // إن لم تُقرأ المدة من العنوان فهي ما بين أول بيع وآخره.
  const keys = txns.map((t) => t.key);
  return {
    from: headerDay(header, "Start Date") ?? Math.min(...keys),
    to: headerDay(header, "End Date") ?? Math.max(...keys),
    txns,
    printed,
    skipped,
    warnings: agencyWarnings({ txns, printed, skipped }),
  };
}

/** ما يمنع الوثوق بالشامل: أسطر لم تُقرأ، أو مجموع لا يطابق المطبوع أسفله. */
function agencyWarnings({ txns, printed, skipped }) {
  const out = [];
  const total = sum(txns, (t) => t.amount);
  const expected = sum(Object.values(printed), (v) => v);
  if (skipped) out.push(`${skipped} سطر في الشامل تعذّرت قراءته ولم يُحسب.`);
  if (!Object.keys(printed).length) {
    out.push("لم يُعثر على المجموع المطبوع أسفل الشامل. ربما الملف ناقص الصفحات.");
  } else if (Math.abs(expected - total) >= 0.01) {
    out.push(`مجموع أسطر الشامل (${money(total)}) لا يطابق مجموعه المطبوع (${money(expected)}).`);
  }
  return out;
}

/** الحجوزات التي لا تتساوى قيمها بين الطرفين، بعد حذف كل قيمتين متطابقتين. */
function bookingGaps(agencyRows, reportRows) {
  const left = [...reportRows];
  const gaps = new Map();
  const add = (row, side) => {
    if (!row.amount) return;
    const gap = gaps.get(row.rloc) ?? { rloc: row.rloc, date: row.date, agency: 0, report: 0 };
    gap[side] = round2(gap[side] + row.amount);
    gaps.set(row.rloc, gap);
  };
  agencyRows.forEach((row) => {
    const at = left.findIndex((r) => r.rloc === row.rloc && Math.abs(r.amount - row.amount) < 0.005);
    if (at > -1) left.splice(at, 1);
    else add(row, "agency");
  });
  left.forEach((row) => add(row, "report"));
  return [...gaps.values()];
}

/**
 * يقارن الشامل بتقارير الموظفين. العملات الأخرى تُجمع مع الدينار بالقيمة التي أدرجها النظام.
 * reports: [{ agentId, total, from, to, txns: [{ rloc, date, amount }] }]
 */
export function reconcile(agency, reports) {
  const groups = new Map();
  const group = (agentId) => {
    const key = codeKey(agentId);
    if (!groups.has(key)) groups.set(key, { agentId: String(agentId ?? "غير معروف").toUpperCase(), rows: [], reports: [] });
    return groups.get(key);
  };
  agency.txns.forEach((t) => group(t.agentId).rows.push(t));
  reports.forEach((r) => group(r.agentId).reports.push(r));

  const agents = [...groups.values()].map(({ agentId, rows, reports: own }) => {
    const total = sum(rows, (t) => t.amount);
    const base = { agentId, agency: total, count: rows.length };
    if (!own.length) {
      const bookings = bookingGaps(rows, []).filter((b) => b.agency);
      return { ...base, status: "missing", report: null, diff: total, gaps: bookings };
    }
    const report = sum(own, (r) => r.total);
    const diff = round2(total - report);
    const gaps = bookingGaps(rows, own.flatMap((r) => r.txns));
    const samePeriod =
      Math.min(...own.map((r) => r.from)) === agency.from && Math.max(...own.map((r) => r.to)) === agency.to;
    return { ...base, status: diff || gaps.length ? "different" : "matched", report, diff, gaps, samePeriod };
  });

  const total = sum(agents, (a) => a.agency);
  const reported = sum(agents, (a) => a.report ?? 0);
  const foreign = [...new Set(agency.txns.map((t) => t.currency))]
    .filter((c) => c !== "LYD")
    .map((currency) => ({ currency, amount: sum(agency.txns.filter((t) => t.currency === currency), (t) => t.amount) }))
    .filter((f) => f.amount);

  return {
    agents: agents.sort((a, b) => b.agency - a.agency),
    total,
    reported,
    diff: round2(total - reported),
    foreign,
    warnings: agency.warnings,
  };
}
