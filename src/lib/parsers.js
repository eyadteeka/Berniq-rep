import { extractLinesFromFile } from "./pdfText";
import { toNumber, parseDayKey, round2, money, daysInMonth, pad2, MONTHS_AR } from "./format";

/* ------------------------------------------------------------------ *
 * 1) Videcom — "Sales Report by Agent + FOP"                          *
 *    سطر معاملة: DateOfIssue Time RLOC FltNo Route Status Curr Comm   *
 *                NetFare [FOP]                                        *
 *    سطر مجموع : 01/01/1900 Total MMM 0 6085.95                       *
 *    ملاحظة    : عمود FOP لا يظهر في كل التصديرات — نتعامل مع غيابه.  *
 * ------------------------------------------------------------------ */

const FOP_CODES = ["MMM", "MMR", "QQQ"];

export const FOP_LABEL = {
  MMM: "كاش",
  QQQ: "مصرفي / صك",
  MMR: "مسترجع",
};

/**
 * المسترجع (MMR) لا يذكر طريقة الدفع، والقاعدة أنه يُخصم من الطريقة التي دُفع بها الحجز.
 * نتتبّع رصيد كل حجز (RLOC) بترتيب الوقت: ما يكفي رصيده وحده لتغطية المسترجع هو
 * طريقة الدفع الأصلية، وإن كفى الاثنان نأخذ البيعة التي تطابق المبلغ.
 * ما لا يُعرف أصله تبقى طريقته null ولا يُخمَّن.
 */
function resolveRefunds(txns) {
  const bookings = new Map();
  const refunds = [];

  [...txns]
    .sort((a, b) => a.day.key - b.day.key || a.time.localeCompare(b.time))
    .forEach(({ day, rloc, fop, amount }) => {
      if (!fop) return;
      if (!bookings.has(rloc)) bookings.set(rloc, { MMM: 0, QQQ: 0, sales: [] });
      const booking = bookings.get(rloc);

      if (fop !== "MMR") {
        booking[fop] = round2(booking[fop] + amount);
        booking.sales.push({ fop, amount });
        return;
      }
      if (!amount) return;

      let methods = amount < 0 ? ["MMM", "QQQ"].filter((m) => booking[m] >= -amount) : [];
      if (methods.length > 1) {
        methods = methods.filter((m) => booking.sales.some((s) => s.fop === m && s.amount === -amount));
      }
      const method = methods.length === 1 ? methods[0] : null;
      if (method) booking[method] = round2(booking[method] + amount);
      refunds.push({ key: day.key, date: day.display, rloc, amount, method });
    });

  return refunds;
}

export function parseAgentFopLines(lines) {
  const idLine = lines.find((l) => /AgentID/i.test(l));
  const agentId = idLine?.match(/AgentID:?\s*(\S+)/i)?.[1] ?? null;

  const rangeLine = lines.find((l) => /Range from/i.test(l));
  const range = rangeLine?.replace(/^.*Range from:\s*/i, "").trim() ?? null;

  const totals = { MMM: 0, MMR: 0, QQQ: 0, GRAND: 0 };
  const days = new Map();
  const txns = [];
  let hasPerRowFop = false;
  let sawGrand = false;
  let sawFopTotal = false;
  let skipped = 0;

  lines.forEach((line) => {
    const t = line.split(/\s+/);

    if (t[0] === "01/01/1900" && t[1] === "Total") {
      if (FOP_CODES.includes(t[2])) {
        totals[t[2]] = toNumber(t[t.length - 1]);
        sawFopTotal = true;
      } else {
        totals.GRAND = toNumber(t[t.length - 1]);
        sawGrand = true;
      }
      return;
    }

    const isTxn =
      /^\d{2}\/\d{2}\/\d{4}$/.test(t[0]) && /^\d{2}:\d{2}:\d{2}$/.test(t[1]);
    if (!isTxn) return;

    // بعض التصديرات تُلحق PayRef و MobAccNo بعد عمود FOP، فلا يصحّ افتراض
    // أن آخر عمود هو FOP. نبحث عن الرمز بموضعه، وNetFare هو الرقم الذي يسبقه.
    // وإن غاب FOP تمامًا فالمبلغ هو آخر رقم في السطر.
    const fopAt = t.findIndex((tok, i) => i >= 7 && FOP_CODES.includes(String(tok).toUpperCase()));
    const fop = fopAt > -1 ? String(t[fopAt]).toUpperCase() : null;
    if (fop) hasPerRowFop = true;

    const amountToken = fop ? t[fopAt - 1] : t[t.length - 1];
    // قد يأتي المبلغ بفواصل ألفية (1,234.50). وما لا يُقرأ يُعدّ ولا يُهمل بصمت.
    if (!/^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(String(amountToken))) {
      skipped += 1;
      return;
    }

    const amount = toNumber(amountToken);
    const day = parseDayKey(t[0]);
    if (!day) return;

    if (!days.has(day.key)) {
      days.set(day.key, { key: day.key, date: day.display, MMM: 0, MMR: 0, QQQ: 0, cash: 0, check: 0, total: 0 });
    }
    const bucket = days.get(day.key);
    if (fop) bucket[fop] += amount;
    bucket.total += amount;
    txns.push({ day, time: t[1], rloc: t[2], fop, amount });
  });

  // cash وcheck صافيان بعد خصم المسترجع في يوم الترجيع نفسه، وMMM وQQQ وMMR كما في التقرير.
  days.forEach((d) => {
    d.cash = d.MMM;
    d.check = d.QQQ;
  });
  const refunds = resolveRefunds(txns);
  refunds.forEach(({ key, method, amount }) => {
    if (method) days.get(key)[method === "MMM" ? "cash" : "check"] += amount;
  });
  const refunded = (method) =>
    refunds.reduce((s, r) => (r.method === method ? s + r.amount : s), 0);

  const dailyTotal = round2([...days.values()].reduce((s, d) => s + d.total, 0));
  const unassigned = round2(
    [...days.values()].reduce((s, d) => s + Math.abs(d.total - d.MMM - d.MMR - d.QQQ), 0),
  );

  if (!sawGrand) {
    totals.GRAND = sawFopTotal ? totals.MMM + totals.MMR + totals.QQQ : dailyTotal;
  }

  return {
    agentId,
    range,
    totals,
    /** المجموع المطبوع لكل طريقة بعد خصم المسترجع منها. */
    net: { cash: round2(totals.MMM + refunded("MMM")), check: round2(totals.QQQ + refunded("QQQ")) },
    /** مسترجعات لم تُعرف طريقة دفعها الأصلية: في المجموع، وليست في الكاش ولا الصك. */
    unresolvedRefunds: refunds.filter((r) => !r.method),
    hasPerRowFop,
    /** مجموع المعاملات المقروءة — يُقارن بالمجموع المطبوع في التقرير. */
    dailyTotal,
    reportedTotal: sawGrand || sawFopTotal ? round2(totals.GRAND) : null,
    /** قيمة المعاملات التي بلا طريقة دفع معروفة. */
    unassigned,
    /** معاملات ظهرت في الملف وتعذّرت قراءة مبلغها. */
    skipped,
    days: [...days.values()].sort((a, b) => a.key - b.key),
  };
}

export async function parseAgentFopFile(file) {
  const lines = await extractLinesFromFile(file);
  const result = parseAgentFopLines(lines);
  if (!result.days.length && !result.totals.GRAND) {
    throw new Error(
      `${file.name}: لم يُعثر على معاملات — تأكد أنه تصدير "Sales Report by Agent + FOP".`,
    );
  }
  return { ...result, file: file.name };
}

/** يقرأ مجموعة ملفات؛ الملف التالف لا يوقف البقية بل يعود في failed. */
export async function parseReportFiles(files) {
  const reports = [];
  const failed = [];
  for (const file of files) {
    try {
      reports.push(await parseAgentFopFile(file));
    } catch (err) {
      failed.push(err.message.includes(file.name) ? err.message : `${file.name}: ${err.message}`);
    }
  }
  return { reports, failed };
}

/** هوية التقرير من محتواه لا من اسم ملفه. */
export const reportKey = (r) => JSON.stringify([r.agentId, r.range, r.totals, r.days]);

/** يستبعد النسخ المتطابقة من التقرير نفسه حتى لا تُحسب مرتين. */
export function dropDuplicateReports(reports) {
  const seen = new Set();
  const unique = [];
  const duplicates = [];
  reports.forEach((r) => {
    const key = reportKey(r);
    if (seen.has(key)) duplicates.push(r);
    else {
      seen.add(key);
      unique.push(r);
    }
  });
  return { unique, duplicates };
}

/** هل يحمل تقريران للموظف نفسه أيامًا مشتركة؟ جمعهما قد يكرّر المبيعات. */
export function reportsOverlap(a, b) {
  const keys = new Set(a.days.map((d) => d.key));
  return b.days.some((d) => keys.has(d.key));
}

/**
 * مفتاح مطابقة الموظف: Videcom يكتب AgentID مثل «1234ab»، والملف السنوي يكتبه «1234AB/GS».
 * اللاحقة بعد الشرطة رمز الصلاحية لا جزء من هوية الموظف.
 */
export const codeKey = (code) =>
  String(code ?? "").trim().toLowerCase().replace(/\s*\/\s*[a-z]{2}$/, "");

export const sameAgent = (a, b) =>
  Boolean(a.agentId && b.agentId) && codeKey(a.agentId) === codeKey(b.agentId);

/** ملاحظات على سلامة أرقام كل ملف: فرق عن المجموع المطبوع أو أسطر لم تُقرأ. */
export function reportWarnings(reports) {
  return reports.flatMap((r) => {
    const who = r.file ?? r.agentId ?? "ملف غير معروف";
    const out = [];
    if (r.skipped > 0) out.push(`${who}: ${r.skipped} معاملة تعذّرت قراءة مبلغها ولم تُحسب.`);
    r.unresolvedRefunds?.forEach(({ date, rloc, amount }) => {
      out.push(
        `${who}: مسترجع ${money(Math.abs(amount))} يوم ${date} (حجز ${rloc}) لم تُعرف طريقة دفعه الأصلية من التقرير. محسوب في المجموع، وغير مخصوم من الكاش ولا الصك.`,
      );
    });
    if (r.reportedTotal !== null && Math.abs(r.reportedTotal - r.dailyTotal) >= 0.01) {
      out.push(
        `${who}: مجموع المعاملات (${money(r.dailyTotal)}) لا يطابق المجموع المطبوع في التقرير (${money(r.reportedTotal)}).`,
      );
    }
    return out;
  });
}

/** الأشهر التي تغطيها التقارير بالترتيب: [{ index, year, label }]. */
export function coveredMonths(reports) {
  const months = new Map();
  reports.forEach((r) =>
    r.days.forEach((d) => {
      const ym = Math.floor(d.key / 100);
      const index = (ym % 100) - 1;
      months.set(ym, { index, year: Math.floor(ym / 100), label: `${MONTHS_AR[index]} ${Math.floor(ym / 100)}` });
    }),
  );
  return [...months.entries()].sort((a, b) => a[0] - b[0]).map(([, m]) => m);
}

export const PAYMENT_COLUMNS = [
  { id: "cash", label: "كاش", token: "--pay-cash" },
  { id: "check", label: "صك", token: "--pay-check" },
  { id: "wps", label: "وابس", token: "--pay-wps" },
  { id: "other", label: "ادفعلي", token: "--pay-other" },
];

/* ------------------------------------------------------------------ *
 * 3) بناء تقرير المبيعات الفعلية من ملفات الموظفين (Videcom)          *
 *    يجمع القيم اليومية لكل الموظفين في جدول واحد بصيغة القالب.       *
 *    الجدول يحوي كل أيام الشهر، واليوم الخالي من المبيعات يظهر بصفر.  *
 * ------------------------------------------------------------------ */

const emptyDay = (key, date) => ({ key, date, cash: 0, check: 0, wps: 0, other: 0, total: 0 });

export function aggregateAgents(agentResults) {
  const days = new Map();
  coveredMonths(agentResults).forEach(({ year, index }) => {
    for (let day = 1; day <= daysInMonth(year, index); day += 1) {
      const key = year * 10000 + (index + 1) * 100 + day;
      days.set(key, emptyDay(key, `${pad2(day)}/${pad2(index + 1)}/${year}`));
    }
  });

  const salesDays = new Set();
  agentResults.forEach((agent) => {
    agent.days.forEach((d) => {
      salesDays.add(d.key);
      if (!days.has(d.key)) days.set(d.key, emptyDay(d.key, d.date));
      const row = days.get(d.key);
      row.cash += d.cash;
      row.check += d.check;
      row.total += d.total;
    });
  });

  const rows = [...days.values()]
    .sort((a, b) => a.key - b.key)
    .map((r) => ({
      ...r,
      cash: round2(r.cash),
      check: round2(r.check),
      total: round2(r.total),
    }));
  const totals = rows.reduce(
    (acc, r) => ({
      cash: round2(acc.cash + r.cash),
      check: round2(acc.check + r.check),
      wps: round2(acc.wps + r.wps),
      other: round2(acc.other + r.other),
      total: round2(acc.total + r.total),
    }),
    { cash: 0, check: 0, wps: 0, other: 0, total: 0 },
  );

  // التقرير الخالي من عمود FOP يدخل في المجموع اليومي لكنه لا يُنسب إلى
  // كاش أو مصرفي، فنُبلّغ عنه صراحةً بدل ترك فرق صامت في الأعمدة.
  const missingFop = agentResults
    .filter((a) => a.unassigned >= 0.01)
    .map((a) => a.agentId ?? "غير معروف");

  return {
    rows,
    /** عدد الأيام التي فيها معاملات؛ الصفوف تشمل كل أيام الشهر. */
    salesDays: salesDays.size,
    totals,
    missingFop,
    resolvedPaymentSplit: missingFop.length === 0,
  };
}
