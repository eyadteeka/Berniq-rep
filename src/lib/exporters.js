import { getJsPdf, getHtml2Canvas } from "./vendors";
import { applyPdfFontStack, ensurePdfFontsReady } from "./pdfFonts";

/** أكبر مقاس يسع الصورة داخل الصفحة مع حفظ نسبتها، متوسطًا أفقيًا. */
export function fitToPage(width, height, pageW, pageH) {
  const ratio = Math.min(pageW / width, pageH / height);
  const w = width * ratio;
  return { x: (pageW - w) / 2, y: 0, w, h: height * ratio };
}

/** عرض ثابت لنسخة التصدير حتى يخرج الملف نفسه من الهاتف والحاسوب. */
const EXPORT_VIEWPORT = 1180;

/**
 * يصوّر الورقة الرسمية ويحفظها PDF: كل عنصر في صفحة A4 واحدة دائمًا (بالعرض عند landscape).
 * العربية تُرسم عبر html2canvas بعد تحميل الخطوط — لا نستخدم jsPDF.text
 * لأنها لا تدعم Arabic shaping. هوامش الصفحة جزء من الورقة نفسها.
 */
export async function exportSheetsToPdf(elements, filename, { landscape = false } = {}) {
  if (!elements.length || elements.includes(null)) throw new Error("لا يوجد محتوى للتصدير.");

  const html2canvas = getHtml2Canvas();
  const JsPDF = getJsPdf();
  await ensurePdfFontsReady();

  const pdf = new JsPDF(landscape ? "l" : "p", "mm", "a4");
  for (const [i, element] of elements.entries()) {
    const canvas = await html2canvas(element, {
      scale: 2.5,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
      windowWidth: Math.max(window.innerWidth, EXPORT_VIEWPORT),
      onclone: (_doc, clonedEl) => applyPdfFontStack(clonedEl),
    });
    const { x, y, w, h } = fitToPage(
      canvas.width,
      canvas.height,
      pdf.internal.pageSize.getWidth(),
      pdf.internal.pageSize.getHeight(),
    );
    if (i > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", x, y, w, h, undefined, "FAST");
  }
  pdf.save(`${filename}.pdf`);
}
