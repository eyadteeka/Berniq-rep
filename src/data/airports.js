import text from "./airports.txt?raw";

/**
 * مرجع المطارات من OurAirports (ملكية عامة): https://ourairports.com/data/ ، نسخة 30 ديسمبر 2026.
 * كل سطر في airports.txt: رمز IATA، ثم رمز الدولة، ثم الاسم. مثل MRALYMisrata International Airport.
 * فيه المطارات الكبيرة والمتوسطة، وكل ما له رحلات منتظمة، وكل مطارات ليبيا.
 * أُضيف ALY وTIP يدويًا: المطاران مغلقان في المصدر فلا رمز لهما فيه، وVidecom ما زال يكتب ALY للإسكندرية.
 */
const AIRPORTS = new Map(
  text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => [line.slice(0, 3), { country: line.slice(3, 5), name: line.slice(5) }]),
);

/** { country: "LY", name } أو null إن لم يكن الرمز في المرجع. */
export const findAirport = (code) => AIRPORTS.get(code) ?? null;
