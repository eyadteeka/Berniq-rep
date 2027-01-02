/** حدود المحور وعلاماته بأرقام مستديرة، وتنزل تحت الصفر إن وُجدت قيمة سالبة. */
export function scale(values) {
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const rough = (max - min || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const top = Math.ceil(max / step) * step || step;
  const bottom = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = top; v >= bottom - step / 2; v -= step) ticks.push(Math.round(v * 100) / 100 + 0);
  return { ticks, at: (v) => ((top - v) / (top - bottom)) * 100 };
}
