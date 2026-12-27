import { WEEKDAYS_AR, formatDate, daysInMonth } from "../../lib/format";

export const SHIFTS = {
  morning: { id: "morning", label: "صباحي", time: "8:00ص - 3:00م", offset: 0 },
  evening: { id: "evening", label: "مسائي", time: "3:00م - 9:00م", offset: 1 },
  off: { id: "off", label: "راحة", time: "OFF", offset: 2 },
};

export const SHIFT_LIST = Object.values(SHIFTS);

/** رؤوس الأعمدة كما في نموذج المكتب المعتمد. */
export const ROSTER_HEADERS = {
  weekday: "اليوم",
  date: "التاريخ",
  morning: SHIFTS.morning.time,
  evening: SHIFTS.evening.time,
  off: SHIFTS.off.time,
};

let unitSeq = 0;
const newId = () =>
  typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : `u${(unitSeq += 1)}-${Date.now()}`;

export function makeUnit(label = "", shift = "off") {
  return { id: newId(), label, shift };
}

export const splitNames = (label) => label.split("/").map((n) => n.trim()).filter(Boolean);

/** أسماء مركّبة لا يصحّ أخذ كلمتها الأولى وحدها: «عبد السلام»، «أبو بكر». */
const COMPOUND = new Set(["عبد", "أبو", "ابو", "بن", "أم", "ام"]);

/**
 * عمود الراحة في النموذج ضيّق: الوحدة المشتركة تُكتب بالأسماء الأولى
 * («أيمن / مؤيد») والموظف المنفرد باسمه الكامل.
 */
export function shortLabel(label) {
  const names = splitNames(label);
  if (names.length < 2) return names[0] ?? "";
  return names
    .map((name) => {
      const words = name.split(/\s+/);
      return words.slice(0, COMPOUND.has(words[0]) ? 2 : 1).join(" ");
    })
    .join(" / ");
}

/**
 * تحقّق من صحة الإعداد قبل التوليد.
 * الدورة ثلاثية، فلا تُغطّى كل النوبات طوال الشهر إلا إن بدأت
 * وحدة واحدة على الأقل من كل وضع: صباحي ومسائي وراحة.
 */
export function validateUnits(units) {
  const errors = [];
  if (units.length < 3) errors.push("الدورة الثلاثية تحتاج ٣ وحدات على الأقل.");
  if (units.some((u) => !u.label.trim())) errors.push("هناك وحدة بدون اسم.");

  const seen = new Set();
  const repeated = new Set();
  units
    .flatMap((u) => [...new Set(splitNames(u.label))])
    .forEach((name) => (seen.has(name) ? repeated.add(name) : seen.add(name)));
  if (repeated.size) {
    errors.push(`الاسم مكرّر في أكثر من وحدة: ${[...repeated].join("، ")}.`);
  }

  SHIFT_LIST.forEach((shift) => {
    if (!units.some((u) => u.shift === shift.id)) {
      errors.push(`اليوم الأول يحتاج وحدة واحدة على الأقل وضعها «${shift.label}».`);
    }
  });

  return errors;
}

const shiftAt = (shift, dayIndex) =>
  SHIFT_LIST[(((dayIndex + SHIFTS[shift].offset) % 3) + 3) % 3].id;

/** ينقل وضع اليوم الأول من شهر إلى آخر كأن الدورة لم تنقطع بينهما. */
export function carryUnits(units, from, to) {
  const days = Math.round(
    (Date.UTC(to.year, to.month, 1) - Date.UTC(from.year, from.month, 1)) / 86_400_000,
  );
  return units.map((u) => ({ ...u, shift: shiftAt(u.shift, days) }));
}

export function nextMonth({ year, month }) {
  return month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 };
}

export function generateSchedule({ year, month, units }) {
  const total = daysInMonth(year, month);

  // نعدّ النوبات أثناء التوزيع لا بالبحث في النص: «أحمد» جزء من «أحمد علي».
  const shiftCount = new Map(units.map((u) => [u.id, 0]));

  const rows = Array.from({ length: total }, (_, i) => {
    const date = new Date(year, month, 1 + i);
    // المكتب مغلق صباح الجمعة: صاحب وردية الصباح مرتاح، والعمل مساءً فقط.
    const isFriday = date.getDay() === 5;

    const slots = { morning: [], evening: [], off: [] };
    units.forEach((unit) => {
      const key = shiftAt(unit.shift, i);
      slots[key].push(key === "off" ? shortLabel(unit.label) : unit.label.trim());
      const works = key === "evening" || (key === "morning" && !isFriday);
      if (works) shiftCount.set(unit.id, shiftCount.get(unit.id) + 1);
    });

    return {
      id: formatDate(date),
      weekday: WEEKDAYS_AR[date.getDay()],
      date: formatDate(date),
      isFriday,
      morning: slots.morning.join(" / "),
      evening: slots.evening.join(" / "),
      off: slots.off.join(" / "),
    };
  });

  const load = units.map((unit) => {
    const shifts = shiftCount.get(unit.id);
    return { id: unit.id, label: unit.label.trim(), shifts, offDays: total - shifts };
  });

  return { rows, load, total };
}
