import { getXlsx, getJsPdf, getHtml2Canvas } from "./vendors";
import { applyPdfFontStack, ensurePdfFontsReady } from "./pdfFonts";

/** ينشئ مصنّف Excel بعرض RTL وأعمدة مضبوطة ثم ينزّله. */
export function exportSheet({ filename, sheetName, aoa, colWidths, merges }) {
  const XLSX = getXlsx();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  if (colWidths) ws["!cols"] = colWidths.map((wch) => ({ wch }));
  if (merges) ws["!merges"] = merges;

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/**
 * يقسّم صورة طويلة إلى صفحات تنتهي عند حدود الصفوف، فلا يُقصّ سطر بين صفحتين.
 * breaks: مواضع مسموح القطع عندها. إن لم يوجد موضع داخل الصفحة نقطع عند نهايتها.
 */
export function pageSlices(total, pageSize, breaks = []) {
  const slices = [];
  let start = 0;
  while (total - start > 0.5) {
    const limit = start + pageSize;
    let end = total;
    if (limit < total) {
      const fits = breaks.filter((b) => b > start && b <= limit);
      end = fits.length ? Math.max(...fits) : limit;
    }
    slices.push([start, end]);
    start = end;
  }
  return slices;
}

/** عرض ثابت لنسخة التصدير حتى يخرج الملف نفسه من الهاتف والحاسوب. */
const EXPORT_VIEWPORT = 1180;

/**
 * يصوّر عنصر DOM ويحفظه PDF متعدّد الصفحات.
 * العربية تُرسم عبر html2canvas بعد تحميل الخطوط — لا نستخدم jsPDF.text
 * لأنها لا تدعم Arabic shaping.
 */
export async function exportElementToPdf(element, filename) {
  if (!element) throw new Error("لا يوجد محتوى للتصدير.");

  const html2canvas = getHtml2Canvas();
  const JsPDF = getJsPdf();
  await ensurePdfFontsReady();

  // نسب مواضع نهايات الصفوف من ارتفاع العنصر، تُقاس على النسخة المصوَّرة نفسها.
  let rowEnds = [];

  const canvas = await html2canvas(element, {
    scale: 1.5,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    windowWidth: Math.max(window.innerWidth, EXPORT_VIEWPORT),
    onclone: (_doc, clonedEl) => {
      applyPdfFontStack(clonedEl);
      const box = clonedEl.getBoundingClientRect();
      if (!box.height) return;
      rowEnds = [...clonedEl.querySelectorAll("tr")].map(
        (row) => (row.getBoundingClientRect().bottom - box.top) / box.height,
      );
    },
  });

  const pdf = new JsPDF("p", "mm", "a4");
  const margin = 10;
  const imgW = pdf.internal.pageSize.getWidth() - margin * 2;
  const pageH = pdf.internal.pageSize.getHeight() - margin * 2;
  const pxPerMm = canvas.width / imgW;

  const slices = pageSlices(
    canvas.height,
    Math.floor(pageH * pxPerMm),
    rowEnds.map((ratio) => Math.round(ratio * canvas.height)),
  );

  slices.forEach(([start, end], i) => {
    const page = document.createElement("canvas");
    page.width = canvas.width;
    page.height = Math.ceil(end - start);
    const ctx = page.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, page.width, page.height);
    ctx.drawImage(canvas, 0, -start);

    if (i > 0) pdf.addPage();
    pdf.addImage(page.toDataURL("image/png"), "PNG", margin, margin, imgW, page.height / pxPerMm);
  });

  pdf.save(`${filename}.pdf`);
}
