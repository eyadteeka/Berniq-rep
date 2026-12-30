import { extractLinesFromFile } from "./pdfText";
import { isAgencyReport } from "./agencyReport";
import { toNumber, parseDayKey, round2, money, daysInMonth, pad2, MONTHS_AR } from "./format";

/* ------------------------------------------------------------------ *
 * 1) Videcom — "Sales Report by Agent + FOP"                          *
 *    سطر معاملة: DateOfIssue Time RLOC FltNo Route Status Curr Comm   *
 *                NetFare [FOP]                                        *
 *    سطر مجموع : 01/01/1900 Total MMM 0 6085.95                       *
 *    ملاحظة    : عمود FOP لا يظهر في كل التصديرات — نتعامل مع غيابه.  *
 * ------------------------------------------------------------------ */

/** طريقة الدفع لكل رمز. MMR مسترجع يُنسب إلى طريقة دفع حجزه، وQXQ وMXM لهما قاعدة في settleBooking. */
const METHOD = { MMM: "cash", QQQ: "check" };
const PAIRED = { MXM: "cash", QXQ: "check" };
const KNOWN_CODES = ["MMM", "MMR", "QQQ", "MXM", "QXQ"];

const isCode = (token) => /^[A-Z]{3}$/.test(token);
const isAmount = (token) => /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(String(token));
const byTime = (a, b) => a.day.key - b.day.key || a.time.localeCompare(b.time);
const sumBy = (list, pick) => round2(list.reduce((s, x) => s + pick(x), 0));

/** يأخذ من القائمة أول بيع مفتوح بالمبلغ نفسه، ويحذفه منها حتى لا يُستعمل مرتين. */
function takeSale(open, amount) {
  const at = open.indexOf(amount);
  if (at > -1) open.splice(at, 1);
  return at > -1;
}

/**
 * يحدد خانة كل معاملة في حجز واحد (RLOC) بترتيب الوقت: Map(معاملة → { method, refund }).
 * ما لا يُعرف أصله لا يدخل الخريطة، ولا يُخمَّن.
 *
 * MMR: يُخصم من الطريقة التي دُفع بها الحجز. ما يكفي رصيده وحده لتغطية المسترجع هو طريقة
 *   الدفع الأصلية، وإن كفى الاثنان نأخذ البيعة التي تطابق المبلغ. وإن كان في اليوم أسطر
 *   MMR موجبة (تبديل تذكرة) فالمعتبر صافي اليوم.
 * QXQ وMXM: كل موجب يقابله سالب بالرمز والمبلغ نفسيهما. وسالب QXQ الذي يقابله بيع QQQ
 *   بالمبلغ نفسه ترجيع يُخصم من الصك.
 */
function settleBooking(rows) {
  const settled = new Map();
  const balance = { cash: 0, check: 0 };
  const open = { MMM: [], QQQ: [], MXM: [], QXQ: [] };
  const waiting = { MXM: [], QXQ: [] };

  const refund = (list) => {
    const net = sumBy(list, (r) => r.amount);
    const paid = (m) => balance[m] > 0;
    let methods = ["cash", "check"].filter((m) => paid(m) && balance[m] >= -net);
    if (methods.length > 1) {
      const code = { cash: "MMM", check: "QQQ" };
      methods = methods.filter((m) => open[code[m]].includes(-net));
    }
    if (methods.length !== 1) return;
    const [method] = methods;
    balance[method] = round2(balance[method] + net);
    list.forEach((r) => settled.set(r, { method, refund: true }));
  };

  rows.forEach((row, i) => {
    const { fop, amount } = row;
    if (METHOD[fop]) {
      const method = METHOD[fop];
      settled.set(row, { method, refund: false });
      balance[method] = round2(balance[method] + amount);
      if (amount > 0) open[fop].push(amount);
      else takeSale(open[fop], -amount);
      return;
    }

    if (PAIRED[fop]) {
      if (!amount) return;
      if (amount > 0) {
        open[fop].push(amount);
        waiting[fop].push(row);
        return;
      }
      if (takeSale(open[fop], -amount)) {
        const sale = waiting[fop].splice(waiting[fop].findIndex((r) => r.amount === -amount), 1)[0];
        [sale, row].forEach((r) => settled.set(r, { method: PAIRED[fop], refund: false }));
      } else if (fop === "QXQ" && takeSale(open.QQQ, -amount)) {
        balance.check = round2(balance.check + amount);
        settled.set(row, { method: "check", refund: true });
      }
      return;
    }

    if (fop !== "MMR" || !amount) return;
    const sameDay = rows.filter((r) => r.fop === "MMR" && r.day.key === row.day.key);
    if (!sameDay.some((r) => r.amount > 0)) refund([row]);
    else if (!rows.slice(i + 1).some((r) => sameDay.includes(r))) refund(sameDay);
  });

  return settled;
}

const groupByBooking = (txns) => {
  const groups = new Map();
  txns.forEach((t) => {
    if (!groups.has(t.rloc)) groups.set(t.rloc, []);
    groups.get(t.rloc).push(t);
  });
  return groups;
};

/** معاملات تحتاج أصلًا ولم يُعثر عليه. الرمز الجديد والغائب لهما تنبيه مستقل. */
const needsOrigin = (t) => Boolean(t.amount) && (t.fop === "MMR" || t.fop in PAIRED);

/**
 * خانة كل معاملة في التقرير. الأصل يُطلب في التقرير نفسه أولًا، ثم في تقارير بقية الموظفين
 * (others) لأن الحجز قد يبيعه موظف ويرجّعه آخر.
 */
function settle(txns, others) {
  const elsewhere = groupByBooking(others);
  const settled = new Map();
  groupByBooking(txns).forEach((rows, rloc) => {
    const own = settleBooking([...rows].sort(byTime));
    own.forEach((value, row) => settled.set(row, value));

    const lost = rows.filter((r) => needsOrigin(r) && !own.has(r));
    if (!lost.length || !elsewhere.has(rloc)) return;
    const all = settleBooking([...rows, ...elsewhere.get(rloc)].sort(byTime));
    lost.forEach((r) => all.has(r) && settled.set(r, all.get(r)));
  });
  return settled;
}

/** يقرأ أسطر التقرير كما هي، قبل نسبة أي مبلغ إلى كاش أو صك. */
export function readAgentFopLines(lines) {
  const idLine = lines.find((l) => /AgentID/i.test(l));
  const agentId = idLine?.match(/AgentID:?\s*(\S+)/i)?.[1] ?? null;

  const rangeLine = lines.find((l) => /Range from/i.test(l));
  const range = rangeLine?.replace(/^.*Range from:\s*/i, "").trim() ?? null;

  const printed = {};
  let grand = null;
  const txns = [];
  let skipped = 0;

  lines.forEach((line) => {
    const t = line.split(/\s+/);

    if (t[0] === "01/01/1900" && t[1] === "Total") {
      const code = String(t[2]).toUpperCase();
      if (isCode(code)) printed[code] = toNumber(t[t.length - 1]);
      else grand = toNumber(t[t.length - 1]);
      return;
    }

    const isTxn =
      /^\d{2}\/\d{2}\/\d{4}$/.test(t[0]) && /^\d{2}:\d{2}:\d{2}$/.test(t[1]);
    if (!isTxn) return;

    // بعض التصديرات تُلحق PayRef و MobAccNo بعد عمود FOP، فلا يصحّ افتراض
    // أن آخر عمود هو FOP. نبحث عن الرمز بموضعه، وNetFare هو الرقم الذي يسبقه.
    // الرمز الذي لا نعرفه يُقبل أيضًا بشرط أن يسبقه مبلغ، حتى لا تخرج قيمته من المجموع.
    // وإن غاب FOP تمامًا فالمبلغ هو آخر رقم في السطر.
    const fopAt = t.findIndex((tok, i) => {
      const code = tok.toUpperCase();
      return (i >= 7 && KNOWN_CODES.includes(code)) || (i >= 8 && isCode(code) && isAmount(t[i - 1]));
    });
    const fop = fopAt > -1 ? t[fopAt].toUpperCase() : null;

    const amountToken = fop ? t[fopAt - 1] : t[t.length - 1];
    // قد يأتي المبلغ بفواصل ألفية (1,234.50). وما لا يُقرأ يُعدّ ولا يُهمل بصمت.
    if (!isAmount(amountToken)) {
      skipped += 1;
      return;
    }

    const day = parseDayKey(t[0]);
    if (!day) return;
    txns.push({ day, time: t[1], rloc: t[2], fop, amount: toNumber(amountToken) });
  });

  return { agentId, range, printed, grand, txns, skipped };
}

/** others: معاملات بقية الموظفين، للبحث عن أصل مسترجع لم يوجد في هذا التقرير. */
export function buildReport({ agentId, range, printed, grand, txns, skipped }, others = []) {
  const settled = settle(txns, others);
  const days = new Map();

  txns.forEach((t) => {
    const { day, fop, amount } = t;
    if (!days.has(day.key)) {
      days.set(day.key, { key: day.key, date: day.display, MMM: 0, MMR: 0, QQQ: 0, cash: 0, check: 0, total: 0 });
    }
    const bucket = days.get(day.key);
    // الرموز كما في التقرير، وcash وcheck صافيان بعد خصم المسترجع في يوم الترجيع نفسه.
    if (fop) bucket[fop] = (bucket[fop] ?? 0) + amount;
    bucket.total += amount;
    const { method, refund } = settled.get(t) ?? {};
    if (method) bucket[method] += amount;
    if (refund && fop !== "MMR") bucket.refund = (bucket.refund ?? 0) + amount;
  });

  const read = (code) => sumBy(txns.filter((t) => t.fop === code), (t) => t.amount);
  const dailyTotal = sumBy(txns, (t) => t.amount);
  const printedCodes = Object.keys(printed);
  const sawTotal = grand !== null || printedCodes.length > 0;
  const totals = {
    MMM: 0,
    MMR: 0,
    QQQ: 0,
    ...printed,
    GRAND: grand ?? (printedCodes.length ? sumBy(Object.values(printed), (v) => v) : dailyTotal),
  };

  // المطبوع أصحّ من جمع الأسطر، وما ليس مطبوعًا يؤخذ من الأسطر.
  const net = (method, code) =>
    round2(
      (printed[code] ?? read(code)) +
        sumBy(txns.filter((t) => t.fop !== code && settled.get(t)?.method === method), (t) => t.amount),
    );

  const codes = [...new Set([...printedCodes, ...txns.map((t) => t.fop).filter(Boolean)])];
  const codeGaps = printedCodes.length
    ? codes
        .map((code) => ({ code, printed: printed[code] ?? 0, read: read(code) }))
        .filter((g) => Math.abs(g.printed - g.read) >= 0.01)
    : [];

  const list = [...days.values()].sort((a, b) => a.key - b.key);
  return {
    agentId,
    range,
    totals,
    /** المجموع المطبوع لكل طريقة بعد خصم المسترجع منها. */
    net: { cash: net("cash", "MMM"), check: net("check", "QQQ") },
    /** مسترجعات وقيم QXQ وMXM لم يُعرف أصلها: في المجموع، وليست في الكاش ولا الصك. */
    unresolvedRefunds: txns
      .filter((t) => needsOrigin(t) && !settled.has(t))
      .map(({ day, rloc, fop, amount }) => ({ key: day.key, date: day.display, rloc, fop, amount, method: null })),
    /** مجموع المعاملات المقروءة — يُقارن بالمجموع المطبوع في التقرير. */
    dailyTotal,
    reportedTotal: sawTotal ? round2(totals.GRAND) : null,
    /** رموز لا يطابق مجموع أسطرها المطبوع لها. */
    codeGaps,
    /** قيمة المعاملات التي بلا رمز دفع. */
    unassigned: unassignedOf(list),
    /** معاملات ظهرت في الملف وتعذّرت قراءة مبلغها. */
    skipped,
    days: list,
  };
}

const dayCodes = (day) => Object.keys(day).filter(isCode);

/** قيمة ما لا رمز له في أيام التقرير. */
export const unassignedOf = (days) =>
  sumBy(days, (d) => Math.abs(round2(d.total - dayCodes(d).reduce((s, code) => s + d[code], 0))));

/** «منه مسترجع»: قيمة MMR ومعها سالب QXQ المخصوم من بيع صك بالمبلغ نفسه. */
export const refundedOf = (report) => sumBy(report.days, (d) => d.MMR + (d.refund ?? 0));

/** رموز في التقرير لا يعرف التطبيق أهي كاش أم صك: [{ code, amount }]. */
function unknownCodes(report) {
  const codes = [...new Set(report.days.flatMap(dayCodes))].filter((c) => !KNOWN_CODES.includes(c));
  return codes.map((code) => ({ code, amount: sumBy(report.days, (d) => d[code] ?? 0) }));
}

export const parseAgentFopLines = (lines) => buildReport(readAgentFopLines(lines));

/** يبني تقارير رفعة واحدة معًا، فيُبحث عن أصل المسترجع عند بقية الموظفين أيضًا. */
export function buildReports(raws) {
  const seen = new Set();
  const unique = raws.filter((raw) => {
    const key = JSON.stringify([raw.agentId, raw.txns]);
    return !seen.has(key) && seen.add(key);
  });
  return raws.map((raw) =>
    buildReport(raw, unique.filter((o) => !sameAgent(o, raw)).flatMap((o) => o.txns)),
  );
}

function readAgentFopFile(file, lines) {
  const raw = readAgentFopLines(lines);
  if (!raw.txns.length && !raw.grand && !Object.values(raw.printed).some(Boolean)) {
    throw new Error(
      `${file.name}: لم يُعثر على معاملات — تأكد أنه تصدير "Sales Report by Agent + FOP".`,
    );
  }
  return raw;
}

/**
 * يقرأ مجموعة ملفات؛ الملف التالف لا يوقف البقية بل يعود في failed.
 * onAgency: يستلم أسطر التقرير الشامل إن وُجد بينها. الأداة التي لا تمرّره لا تستعمل الشامل.
 * txnsOf: معاملات كل تقرير للمطابقة، خارج التقرير نفسه حتى لا تُحفظ في المتصفح.
 */
export async function parseReportFiles(files, onAgency) {
  const raws = [];
  const names = [];
  const failed = [];
  for (const file of files) {
    try {
      const lines = await extractLinesFromFile(file);
      if (isAgencyReport(lines)) {
        if (!onAgency) {
          throw new Error("هذا هو التقرير الشامل. ارفعه مع تقارير الموظفين في «المبيعات اليومية» لمطابقتها به.");
        }
        onAgency(lines);
      } else {
        raws.push(readAgentFopFile(file, lines));
        names.push(file.name);
      }
    } catch (err) {
      failed.push(err.message.includes(file.name) ? err.message : `${file.name}: ${err.message}`);
    }
  }
  const reports = buildReports(raws).map((r, i) => ({ ...r, file: names[i] }));
  return { reports, failed, txnsOf: new Map(reports.map((r, i) => [r, raws[i].txns])) };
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
    r.unresolvedRefunds?.forEach(({ date, rloc, amount, fop = "MMR" }) => {
      const what =
        fop === "MMR"
          ? `مسترجع ${money(Math.abs(amount))} يوم ${date} (حجز ${rloc}) لم تُعرف طريقة دفعه الأصلية من التقارير`
          : `قيمة ${fop} ${money(amount)} يوم ${date} (حجز ${rloc}) لا تقابلها قيمة معاكسة بالمبلغ نفسه للحجز نفسه`;
      out.push(`${who}: ${what}. محسوبة في المجموع، وليست في الكاش ولا الصك.`);
    });
    unknownCodes(r).forEach(({ code, amount }) => {
      out.push(
        `${who}: رمز دفع جديد ${code} بقيمة ${money(amount)}. محسوب في المجموع، وليس في الكاش ولا الصك حتى تُحدَّد خانته.`,
      );
    });
    if (r.reportedTotal !== null && Math.abs(r.reportedTotal - r.dailyTotal) >= 0.01) {
      out.push(
        `${who}: مجموع المعاملات (${money(r.dailyTotal)}) لا يطابق المجموع المطبوع في التقرير (${money(r.reportedTotal)}). المعتمد هو المطبوع.`,
      );
    } else if (r.codeGaps?.length) {
      const detail = r.codeGaps.map((g) => `${g.code} مطبوع ${money(g.printed)} ومجموع أسطره ${money(g.read)}`);
      out.push(`${who}: الإجمالي مطابق، لكن توزيع الرموز مختلف: ${detail.join("، ")}. المعتمد هو المطبوع.`);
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
