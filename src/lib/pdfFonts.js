/** خطوط عربية مطلوبة لتصدير PDF — يجب تحميلها قبل html2canvas */
export const PDF_ARABIC_FAMILIES = ["Tajawal", "Noto Sans Arabic", "Zain"];

const PDF_FONT_WEIGHTS = [400, 500, 700, 800];

/**
 * ينتظر اكتمال تحميل خطوط PDF العربية قبل التقاط DOM.
 * بدون هذا الانتظار، html2canvas قد يرسم fallback بدون Arabic shaping.
 */
export async function ensurePdfFontsReady() {
  if (typeof document === "undefined" || !document.fonts?.load) return;

  await document.fonts.ready;

  await Promise.all(
    PDF_ARABIC_FAMILIES.flatMap((family) =>
      PDF_FONT_WEIGHTS.map((weight) =>
        document.fonts.load(`${weight} 16px "${family}"`).catch(() => {}),
      ),
    ),
  );

  // إطاران لإعادة التخطيط بعد تطبيق الخطوط
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

/** Arial هو خط نموذج المكتب؛ وما بعده بديل للأجهزة التي لا تحمله كالهواتف. */
export const PDF_FONT_STACK = 'Arial, "Noto Sans Arabic", "Tajawal", sans-serif';

/** يطبّق عائلة خط عربية صريحة على نسخة التصدير */
export function applyPdfFontStack(element) {
  if (!element) return;
  element.style.fontFamily = PDF_FONT_STACK;
  element.querySelectorAll("*").forEach((node) => {
    node.style.fontFamily = PDF_FONT_STACK;
  });
}
