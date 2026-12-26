import { getXlsx, getJsPdf, getHtml2Canvas } from "./vendors";
import { applyPdfFontStack, ensurePdfFontsReady } from "./pdfFonts";

/** ينشئ مصنّف Excel بعرض RTL وأعمدة مضبوطة ثم ينزّله. */
export function exportSheet({ filename, sheetName, aoa, colWidths, merges, numberFormat }) {
  const XLSX = getXlsx();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (colWidths) ws["!cols"] = colWidths.map((wch) => ({ wch }));
  if (merges) ws["!merges"] = merges;
  if (numberFormat) {
    Object.values(ws).forEach((cell) => {
      if (cell?.t === "n") cell.z = numberFormat;
    });
  }

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/** أكبر مقاس يسع الصورة داخل الصفحة مع حفظ نسبتها، متوسطًا أفقيًا. */
export function fitToPage(width, height, pageW, pageH) {
  const ratio = Math.min(pageW / width, pageH / height);
  const w = width * ratio;
  return { x: (pageW - w) / 2, y: 0, w, h: height * ratio };
}

/** عرض ثابت لنسخة التصدير حتى يخرج الملف نفسه من الهاتف والحاسوب. */
const EXPORT_VIEWPORT = 1180;

/**
 * يصوّر الورقة الرسمية ويحفظها PDF في صفحة A4 واحدة دائمًا.
 * العربية تُرسم عبر html2canvas بعد تحميل الخطوط — لا نستخدم jsPDF.text
 * لأنها لا تدعم Arabic shaping. هوامش الصفحة جزء من الورقة نفسها.
 */
export async function exportElementToPdf(element, filename) {
  if (!element) throw new Error("لا يوجد محتوى للتصدير.");

  const html2canvas = getHtml2Canvas();
  const JsPDF = getJsPdf();
  await ensurePdfFontsReady();

  const canvas = await html2canvas(element, {
    scale: 2.5,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: Math.max(window.innerWidth, EXPORT_VIEWPORT),
    onclone: (_doc, clonedEl) => applyPdfFontStack(clonedEl),
  });

  const pdf = new JsPDF("p", "mm", "a4");
  const { x, y, w, h } = fitToPage(
    canvas.width,
    canvas.height,
    pdf.internal.pageSize.getWidth(),
    pdf.internal.pageSize.getHeight(),
  );
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", x, y, w, h, undefined, "FAST");
  pdf.save(`${filename}.pdf`);
}

export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
