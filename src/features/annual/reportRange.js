const RANGE_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function rangeSide(text) {
  const numeric = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/);
  const named = text.match(/^(\d{1,2})[\s-]*([a-z]{3})[a-z]*[\s-]*(\d{4}|\d{2})?$/i);
  const [, day, monthText, yearText] = numeric ?? named ?? [];
  const month = numeric ? Number(monthText) : RANGE_MONTHS.indexOf(monthText?.toLowerCase()) + 1;
  if (!month || month > 12) return null;
  const year = yearText ? Number(yearText) + (yearText.length === 2 ? 2000 : 0) : null;
  return { monthDay: month * 100 + Number(day), year };
}

/**
 * مدى التقرير [من، إلى] بمفاتيح YYYYMMDD. Videcom يكتبه كما طُلب: «1dec to 27dec» بلا سنة،
 * فتؤخذ السنة من المعاملات. المدى غير المفهوم يُختصر إلى ما بين أول معاملة وآخرها.
 */
export function reportRange(report) {
  const first = report.days[0].key;
  const last = report.days.at(-1).key;
  const sides = String(report.range ?? "").split(/\s+to\s+/i).map((s) => rangeSide(s.trim()));
  if (sides.length !== 2 || sides.includes(null)) return [first, last];
  const yearOf = (key) => Math.floor(key / 10000);
  let from = (sides[0].year ?? yearOf(first)) * 10000 + sides[0].monthDay;
  let to = (sides[1].year ?? yearOf(last)) * 10000 + sides[1].monthDay;
  if (sides[0].year === null && from > first) from -= 10000;
  if (sides[1].year === null && to < last) to += 10000;
  return from <= first && to >= last ? [from, to] : [first, last];
}
