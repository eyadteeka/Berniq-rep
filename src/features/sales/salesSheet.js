import {
  DATE,
  FIRST_ROW,
  MONEY,
  PERCENT,
  excelDate,
  exportOfficialExcel,
} from "../../lib/officialWorkbook";
import { money, round2 } from "../../lib/format";
import { paymentShares, paymentNotes } from "./paymentShares";
import { PAYMENT_COLUMNS, coveredMonths } from "../../lib/parsers";

export const SALES_COLUMNS = [
  { id: "date", header: "التاريخ", width: "17%" },
  ...PAYMENT_COLUMNS.map((c) => ({ id: c.id, header: c.label, width: "16%", ltr: true })),
  { id: "total", header: "المجموع", width: "19%", ltr: true },
];

const SALES = "المبيعات الفعلية";
export const SHARES_TITLE = "توضيح بالنسب المئوية";

const asText = (row) =>
  Object.fromEntries(
    SALES_COLUMNS.map(({ id }) => [id, typeof row[id] === "number" ? money(row[id]) : row[id]]),
  );

/** كل ما تحتاجه الورقة الرسمية من تقارير الشهر المجمّعة. */
export function salesSheet(report, agents) {
  const months = coveredMonths(agents);
  const period = [...new Set([months[0]?.label, months.at(-1)?.label])].filter(Boolean).join(" – ");
  return {
    period,
    title: `تقرير المبيعات الفعلية لشهر ${period}`,
    chartTitle: `المبيعات الفعلية - ${period}`,
    filename: `تقرير_المبيعات_${period.replace(/\s+/g, "_")}`,
    rows: report.rows.map((r) => ({ id: r.key, ...asText(r) })),
    footer: asText({ date: "المجموع", ...report.totals }),
  };
}

const sumOf = (list, pick) => round2(list.reduce((s, x) => s + pick(x), 0));

/** ثلاث أوراق: المبيعات اليومية ثم الرسم البياني كما في PDF، ثم نصيب كل موظف. المجاميع معادلات حيّة. */
export function salesSheets({ report, agents, sheet, office, supervisor }) {
  const common = { office, supervisor };
  const total = (col, count, result) => ({
    formula: `SUM(${col}${FIRST_ROW}:${col}${FIRST_ROW + count - 1})`,
    result,
  });
  const ids = SALES_COLUMNS.slice(1).map((c) => c.id);

  // من المعاملات نفسها لا من المجموع المطبوع، حتى يتطابق إجمالي الورقتين.
  const people = agents.map((a) => ({
    code: a.agentId ?? a.file,
    days: a.days.length,
    cash: sumOf(a.days, (d) => d.cash),
    check: sumOf(a.days, (d) => d.check),
    total: sumOf(a.days, (d) => d.total),
  }));
  const grand = sumOf(people, (p) => p.total);
  const end = FIRST_ROW + people.length;

  const shares = paymentShares(report.totals);
  const methods = shares.items.map((x, i) => {
    const col = `'${SALES}'!$${"BCDE"[i]}$`;
    return {
      name: x.label,
      value: x.value,
      color: x.color,
      nameRef: `${col}${FIRST_ROW - 1}`,
      valueRef: `${col}${FIRST_ROW + report.rows.length}`,
    };
  });

  return [
    {
      ...common,
      name: SALES,
      title: sheet.title,
      columns: SALES_COLUMNS.map((c, i) => ({
        header: c.header,
        width: i === 0 ? 17 : 16,
        format: i === 0 ? DATE : MONEY,
      })),
      rows: report.rows.map((r) => [excelDate(r.key), ...ids.map((id) => round2(r[id]))]),
      footer: [
        "المجموع",
        ...ids.map((id, i) => total("BCDEF"[i], report.rows.length, round2(report.totals[id]))),
      ],
    },
    {
      ...common,
      name: "الرسم البياني",
      title: sheet.title,
      columns: SALES_COLUMNS.map((_, i) => ({ width: i === 0 ? 17 : 16 })),
      charts: [
        { type: "columns", title: sheet.chartTitle, items: methods },
        shares.drawable && { type: "donut", title: SHARES_TITLE, items: methods },
      ].filter(Boolean),
      notes: paymentNotes(shares),
    },
    {
      ...common,
      name: "حسب الموظف",
      title: `مبيعات الموظفين لشهر ${sheet.period}`,
      columns: [
        { header: "Sine Code", width: 18 },
        { header: "أيام بمبيعات", width: 15 },
        { header: "كاش", width: 17, format: MONEY },
        { header: "صك", width: 17, format: MONEY },
        { header: "الإجمالي", width: 18, format: MONEY },
        { header: "النسبة", width: 12, format: PERCENT },
      ],
      rows: people.map((p, i) => [
        p.code,
        p.days,
        p.cash,
        p.check,
        p.total,
        {
          formula: `IF($E$${end}=0,0,E${FIRST_ROW + i}/$E$${end})`,
          result: grand ? p.total / grand : 0,
        },
      ]),
      footer: [
        "المجموع",
        "",
        total("C", people.length, sumOf(people, (p) => p.cash)),
        total("D", people.length, sumOf(people, (p) => p.check)),
        total("E", people.length, grand),
        total("F", people.length, grand ? 1 : 0),
      ],
    },
  ];
}

export const exportSalesExcel = (data) =>
  exportOfficialExcel(data.sheet.filename, salesSheets(data));
