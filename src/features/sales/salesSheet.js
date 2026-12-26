import { exportSheet } from "../../lib/exporters";
import { money } from "../../lib/format";
import { PAYMENT_COLUMNS, coveredMonths } from "../../lib/parsers";

export const SALES_COLUMNS = [
  { id: "date", header: "التاريخ", width: "17%" },
  ...PAYMENT_COLUMNS.map((c) => ({ id: c.id, header: c.label, width: "16%" })),
  { id: "total", header: "المجموع", width: "19%" },
];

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
    filename: `تقرير_المبيعات_${period.replace(/\s+/g, "_")}`,
    rows: report.rows.map((r) => ({ id: r.key, ...asText(r) })),
    footer: asText({ date: "المجموع", ...report.totals }),
  };
}

export function exportSalesExcel({ report, sheet, office, supervisor }) {
  const line = (row) => SALES_COLUMNS.map(({ id }) => row[id]);
  exportSheet({
    filename: sheet.filename,
    sheetName: "المبيعات الفعلية",
    colWidths: [14, 14, 14, 14, 14, 16],
    merges: [0, 1].map((r) => ({ s: { r, c: 0 }, e: { r, c: 5 } })),
    numberFormat: "#,##0.00",
    aoa: [
      [sheet.title],
      [office],
      [],
      SALES_COLUMNS.map((c) => c.header),
      ...report.rows.map(line),
      line({ date: "المجموع", ...report.totals }),
      [],
      [null, null, `إعداد مشرف : ${supervisor}`],
    ],
  });
}
