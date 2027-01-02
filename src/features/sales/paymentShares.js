import { money, round2 } from "../../lib/format";
import { PAYMENT_COLUMNS } from "../../lib/parsers";

/** ألوان نموذج المكتب. ثابتة لأنها لورقة مطبوعة، وتُكتب كما هي في Excel. */
const COLORS = { cash: "#5B9BD5", check: "#ED7D31", wps: "#A5A5A5", other: "#FFC000" };

/**
 * نصيب كل طريقة دفع من مجموع الطرق الأربع، كما في كعكة نموذج المكتب.
 * drawable: الكعكة لا ترسم قيمة سالبة، ولا معنى للنسبة حينها. unassigned: ما في المجموع ولم تُعرف طريقته.
 */
export function paymentShares(totals) {
  const sum = round2(PAYMENT_COLUMNS.reduce((s, c) => s + totals[c.id], 0));
  const drawable = sum > 0 && PAYMENT_COLUMNS.every((c) => totals[c.id] >= 0);
  return {
    items: PAYMENT_COLUMNS.map(({ id, label }) => ({
      id,
      label,
      color: COLORS[id],
      value: totals[id],
      share: drawable ? totals[id] / sum : null,
    })),
    drawable,
    unassigned: round2(totals.total - sum),
  };
}

export function paymentNotes({ items, drawable, unassigned }) {
  return [
    !drawable &&
      (items.some((x) => x.value < 0)
        ? "لا تُحسب النسب لأن صافي إحدى طرق الدفع سالب هذا الشهر."
        : "لا تُحسب النسب لأن الشهر بلا مبيعات."),
    unassigned !== 0 &&
      `في المجموع ${unassigned < 0 ? "ترجيع بقيمة " : ""}${money(Math.abs(unassigned))} لم تُعرف طريقة دفعه، ولا يدخل في هذه الصفحة.`,
  ].filter(Boolean);
}
