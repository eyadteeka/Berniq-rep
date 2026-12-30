import { downloadBlob, XLSX_TYPE } from "../../lib/download";
import { DATE, MONEY, excelDate, loadLogo } from "../../lib/officialWorkbook";
import { getExcelJs } from "../../lib/vendors";
import { percent } from "../../lib/format";
import { change, formDay, showDay } from "./weeklyEngine";

/** ألوان نموذج المكتب. */
const FILL = { navy: "FF1F4E78", sky: "FFBDD7EE", blue: "FF9BC2E6", slate: "FF8497B0", grey: "FFE7E6E6", green: "FFA9D08E" };

export const PEOPLE_COLUMNS = ["الموظف", "من", "إلى", "كاش", "صكوك", "ادفع لي", "وابس", "الإجمالي"];

/** أقسام الورقة أسفل جدول الموظفين، مشتركة بين الشاشة وPDF وExcel. */
export function weekBlocks(report) {
  return {
    counts: [
      ["عدد الرحلات المباعة", report.sold.count],
      ["عدد الرحلات الداخلية", report.domestic.count],
      ["عدد الرحلات الدولية", report.international.count],
    ],
    values: [
      ["إجمالي الإيرادات", report.sold.value],
      ["قيمة التذاكر الداخلية", report.domestic.value],
      ["قيمة التذاكر الدولية", report.international.value],
      ["عمليات الترجيع", report.refunds.count],
      ["إجمالي قيمة الترجيع", report.refunds.value],
    ],
  };
}

export const weekFilename = ({ from, to }) =>
  `التقرير_الأسبوعي_${[from, to].map((key) => showDay(key).replaceAll("/", "-")).join("_إلى_")}`;

export const showChange = (current, previous) => {
  const ratio = change(current, previous);
  return ratio === null ? "—" : percent(ratio);
};

const line = { style: "thin", color: { argb: "FF000000" } };
const BORDER = { top: line, bottom: line, left: line, right: line };
const HEAD = 5;

/** previous: مجموع الأسبوع الماضي أو null. المجاميع والنسبة معادلات حيّة. */
export function buildWeeklyWorkbook({ report, previous, office, supervisor }, logo) {
  const { Workbook } = getExcelJs();
  const wb = new Workbook();
  wb.creator = supervisor;
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.addWorksheet("التقرير الأسبوعي", {
    views: [{ rightToLeft: true, showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });
  ws.columns = [28, 14, 14, 14, 12, 12, 14, 16].map((width) => ({ width }));

  const put = (row, col, value, { fill, format, white, size = 11, border = true } = {}) => {
    const cell = ws.getCell(row, col);
    cell.value = value;
    cell.font = { name: "Arial", size, bold: true, color: { argb: white ? "FFFFFFFF" : "FF000000" } };
    cell.alignment = { horizontal: "center", vertical: "middle", shrinkToFit: true };
    if (border) cell.border = BORDER;
    if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    if (format) cell.numFmt = format;
  };
  const wide = (row, from, to, value, options) => {
    for (let col = from; col <= to; col += 1) put(row, col, col === from ? value : null, options);
    ws.mergeCells(row, from, row, to);
  };

  const plain = { border: false };
  wide(1, 1, 3, "التقرير الأسبوعي للمبيعات", { ...plain, size: 12 });
  wide(2, 1, 3, office, { ...plain, size: 14 });
  put(3, 1, "التاريخ", plain);
  put(3, 2, excelDate(report.issued), { ...plain, format: DATE });
  [22, 26, 20, 10].forEach((height, i) => {
    ws.getRow(i + 1).height = height;
  });
  if (logo) {
    ws.addImage(wb.addImage({ base64: logo, extension: "png" }), {
      tl: { col: 5.2, row: 0.1 },
      ext: { width: 150, height: 80 },
      editAs: "oneCell",
    });
  }

  PEOPLE_COLUMNS.forEach((header, i) => put(HEAD, i + 1, header, { fill: FILL.navy, white: true }));
  const first = HEAD + 1;
  report.people.forEach((p, i) => {
    const row = first + i;
    put(row, 1, p.name);
    put(row, 2, formDay(report.from), { fill: FILL.sky });
    put(row, 3, formDay(report.to), { fill: FILL.sky });
    [p.cash, 0, 0, p.check].forEach((value, c) => put(row, 4 + c, value, { format: MONEY }));
    // إن بقي في الإجمالي ما لا تُعرف طريقة دفعه فمجموع الأعمدة ينقصه، فيُكتب الرقم نفسه.
    const adds = Math.abs(p.total - p.cash - p.check) < 0.005;
    const total = adds ? { formula: `SUM(D${row}:G${row})`, result: p.total } : p.total;
    put(row, 8, total, { fill: FILL.blue, format: MONEY });
  });
  const end = first + report.people.length;
  const { cash, check, total } = report.totals;
  wide(end, 1, 3, "المجموع", { fill: FILL.navy, white: true });
  [cash, 0, 0, check, total].forEach((result, i) => {
    const col = "DEFGH"[i];
    put(end, 4 + i, { formula: `SUM(${col}${first}:${col}${end - 1})`, result }, { fill: FILL.navy, white: true, format: MONEY });
  });

  const { counts, values } = weekBlocks(report);
  let row = end + 2;
  wide(row, 1, 3, "أداء المبيعات", { fill: FILL.grey, size: 13 });
  put(row + 1, 1, "الفترة", { fill: FILL.slate });
  put(row + 1, 2, excelDate(report.from), { fill: FILL.slate, format: DATE });
  put(row + 1, 3, excelDate(report.to), { fill: FILL.slate, format: DATE });
  row += 2;
  const list = (header, rows) => {
    [["البيان", header], ...rows].forEach(([label, value], i) => {
      const fill = i ? undefined : FILL.grey;
      put(row, 1, label, { fill });
      wide(row, 2, 3, value, { fill, format: i && !Number.isInteger(value) ? MONEY : undefined });
      row += 1;
    });
  };
  list("العدد", counts);

  row += 1;
  wide(row, 1, 3, "تفاصيل الإيرادات", { fill: FILL.grey, size: 13 });
  row += 1;
  list("القيمة", values);
  [5, 4, 3, 1].forEach((back) => {
    ws.getCell(row - back, 2).numFmt = MONEY;
  });

  row += 1;
  wide(row, 1, 4, "مقارنة مع الأسبوع الماضي", { fill: FILL.grey, size: 13 });
  ["البيان", "الأسبوع الماضي", "هذا الأسبوع", "التغير"].forEach((header, i) => put(row + 1, i + 1, header, { fill: FILL.slate }));
  row += 2;
  put(row, 1, "الإيرادات");
  put(row, 2, previous ?? "—", { format: MONEY });
  put(row, 3, { formula: `H${end}`, result: total }, { format: MONEY });
  const ratio = change(total, previous);
  put(row, 4, ratio === null ? "—" : { formula: `(C${row}-B${row})/B${row}`, result: ratio }, { fill: FILL.green, format: "0.00%" });

  for (let r = HEAD; r <= row; r += 1) ws.getRow(r).height = 20;
  wide(row + 3, 4, 8, `إعداد / ${supervisor}`, { ...plain, size: 13 });
  wide(row + 4, 4, 8, `مشرف ${office}`, { ...plain, size: 13 });
  ws.pageSetup.printArea = `A1:H${row + 4}`;
  return wb;
}

export async function exportWeeklyExcel(data) {
  const wb = buildWeeklyWorkbook(data, await loadLogo());
  downloadBlob(`${weekFilename(data.report)}.xlsx`, new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_TYPE }));
}

