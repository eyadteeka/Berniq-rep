import logoUrl from "../assets/sheet-logo.png";
import { downloadBlob, XLSX_TYPE } from "./download";
import { getExcelJs } from "./vendors";
import { addCharts } from "./xlsxCharts";
import { columnName } from "./xlsxPatch";

/**
 * نسخة Excel من الورقة الرسمية (OfficialSheet): الشعار والرؤوس والحدود والألوان نفسها،
 * وصفحة A4 واحدة عند الطباعة. القيم حقيقية (تواريخ وأرقام ومعادلات) لا نصوص.
 */

const BLACK = "FF000000";
const RED = "FFFF0000";
const FONT = "Arial";
const HEADER_ROW = 5;
const LOGO = { width: 150, height: 80 };
const CENTER = { horizontal: "center", vertical: "middle", shrinkToFit: true };

const line = { style: "thin", color: { argb: BLACK } };
const BORDER = { top: line, bottom: line, left: line, right: line };

export const MONEY = "#,##0.00";
export const DATE = "dd/mm/yyyy";
export const PERCENT = "0.0%";

/** تاريخ Excel من مفتاح YYYYMMDD — بتوقيت UTC حتى لا ينزاح يومًا حسب منطقة الجهاز. */
export const excelDate = (key) =>
  new Date(Date.UTC(Math.floor(key / 10000), (Math.floor(key / 100) % 100) - 1, key % 100));

/** موضع الشعار ككسر من الأعمدة: منتصف الورقة، أو بعد العنوان (أول عمودين) إن كان أعرض. */
function logoColumn(widths) {
  const pixels = widths.map((w) => w * 7 + 5);
  const middle = (pixels.reduce((a, b) => a + b, 0) - LOGO.width) / 2;
  let left = Math.max(middle, pixels[0] + pixels[1] + 8);
  const index = pixels.findIndex((w) => {
    if (left < w) return true;
    left -= w;
    return false;
  });
  return index + left / pixels[index];
}

/**
 * sheet: {
 *   name, title, office, supervisor,
 *   columns: [{ header, width, format?, red?, light?, large? }],
 *   rows:   [[قيمة أو { value, red }]],
 *   footer: [قيمة] اختياري,
 *   wide: صفحة بالعرض من اليسار إلى اليمين مع تظليل الرأس والمجموع، كالملف السنوي
 * }
 * ورقة الرسوم بلا جدول: charts بدل rows (شكل الرسم في xlsxCharts.js)، وnotes أسطر تحتها، ولا عناوين أعمدة.
 * الخلية { formula, result } معادلة مع قيمتها المحسوبة. رقم أول صف بيانات: FIRST_ROW.
 */
export const FIRST_ROW = HEADER_ROW + 1;

/** صفوف كل رسم والفاصل بعده، ليملأ رسمان صفحة A4 واحدة. */
const CHART_ROWS = 16;

const chartRow = (index) => HEADER_ROW + index * (CHART_ROWS + 1);

function addSheet(wb, sheet, logo) {
  const { columns, rows = [], footer, charts, notes = [] } = sheet;
  const last = columns.length;
  const ws = wb.addWorksheet(sheet.name, {
    views: [{ rightToLeft: !sheet.wide, showGridLines: false, ...(charts ? {} : { state: "frozen", ySplit: HEADER_ROW }) }],
    pageSetup: {
      paperSize: 9,
      orientation: sheet.wide ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });
  ws.columns = columns.map((c) => ({ width: c.width }));

  [20, 26, 20, 8].forEach((height, i) => {
    ws.getRow(i + 1).height = height;
  });
  const heading = (row, text, size) => {
    ws.mergeCells(row, 1, row, 2);
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = { name: FONT, size, bold: true };
    cell.alignment = { ...CENTER, readingOrder: "rtl" };
  };
  heading(1, sheet.title, 11);
  heading(2, sheet.office, 14);
  if (logo !== undefined) {
    ws.addImage(logo, {
      tl: { col: logoColumn(columns.map((c) => c.width)), row: 0.1 },
      ext: LOGO,
      editAs: "oneCell",
    });
  }

  const put = (r, c, raw, { header = false, total = false } = {}) => {
    const column = columns[c];
    const styled = raw !== null && typeof raw === "object" && "red" in raw;
    const red = styled ? raw.red : column.red;
    const cell = ws.getCell(r, c + 1);
    cell.value = styled ? raw.value : raw;
    cell.font = {
      name: FONT,
      size: column.large && !header ? 12 : 11,
      bold: header || total || !column.light,
      color: { argb: red ? RED : BLACK },
    };
    cell.alignment = CENTER;
    cell.border = BORDER;
    if (sheet.wide && (header || total)) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: header ? "FFDBDBDB" : "FFDEEAF6" } };
    }
    if (column.format && !header) cell.numFmt = column.format;
  };

  if (!charts) columns.forEach((c, i) => put(HEADER_ROW, i, c.header, { header: true }));
  rows.forEach((row, r) => row.forEach((value, c) => put(FIRST_ROW + r, c, value)));
  let end = charts ? chartRow(charts.length) - 1 : HEADER_ROW + rows.length;
  if (footer) {
    end += 1;
    footer.forEach((value, c) => put(end, c, value, { total: true }));
  }
  notes.forEach((text) => {
    end += 1;
    ws.mergeCells(end, 1, end, last);
    const cell = ws.getCell(end, 1);
    cell.value = text;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { ...CENTER, readingOrder: "rtl" };
  });
  for (let r = HEADER_ROW; r <= end; r += 1) ws.getRow(r).height = 19;

  const sign = end + 2;
  ws.mergeCells(sign, Math.min(3, last), sign, last);
  const signature = ws.getCell(sign, Math.min(3, last));
  signature.value = `إعداد مشرف : ${sheet.supervisor}`;
  signature.font = { name: FONT, size: 12, bold: true };
  signature.alignment = { ...CENTER, readingOrder: "rtl" };
  ws.getRow(sign).height = 22;

  ws.pageSetup.printArea = `A1:${columnName(last - 1)}${sign}`;
}

/** logo: صورة PNG بصيغة base64 (اختياري). */
export function buildOfficialWorkbook(sheets, logo) {
  const { Workbook } = getExcelJs();
  const wb = new Workbook();
  wb.creator = sheets[0].supervisor;
  wb.calcProperties.fullCalcOnLoad = true;
  const imageId = logo ? wb.addImage({ base64: logo, extension: "png" }) : undefined;
  sheets.forEach((sheet) => addSheet(wb, sheet, imageId));
  return wb;
}

/** في ملف البناء تكون الصورة data URL جاهزة، وفي وضع التطوير رابطًا يُقرأ أولًا. */
export async function loadLogo() {
  if (logoUrl.startsWith("data:")) return logoUrl;
  const blob = await (await fetch(logoUrl)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("تعذّر تحميل الشعار."));
    reader.readAsDataURL(blob);
  });
}

/** محتوى ملف xlsx كاملًا. الرسوم تُضاف بعد ExcelJS لأنها لا تكتبها. */
export async function officialWorkbookFile(sheets, logo) {
  const data = await buildOfficialWorkbook(sheets, logo).xlsx.writeBuffer();
  return sheets.reduce((file, { charts, columns }, i) => {
    if (!charts?.length) return file;
    const placed = charts.map((chart, n) => ({
      ...chart,
      from: { col: 0, row: chartRow(n) },
      to: { col: columns.length, row: chartRow(n) + CHART_ROWS },
    }));
    return addCharts(file, i + 1, placed);
  }, data);
}

export async function exportOfficialExcel(filename, sheets) {
  const file = await officialWorkbookFile(sheets, await loadLogo());
  downloadBlob(`${filename}.xlsx`, new Blob([file], { type: XLSX_TYPE }));
}
