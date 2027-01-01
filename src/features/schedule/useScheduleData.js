import { parseJson, useStored } from "../../lib/storage";
import { SHIFTS } from "./scheduleEngine";

export function parseNameList(raw) {
  const list = parseJson(raw);
  return Array.isArray(list)
    ? list.filter((item) => item?.id != null && typeof item.name === "string")
    : [];
}

function useNameList(key) {
  const [items, save] = useStored(key, parseNameList);
  return {
    items,
    add: (name) => save([...items, { id: Date.now(), name: name.trim() }]),
    update: (id, name) =>
      save(items.map((item) => (item.id === id ? { ...item, name: name.trim() } : item))),
    remove: (id) => save(items.filter((item) => item.id !== id)),
  };
}

export function useEmployees() {
  const { items, ...actions } = useNameList("schedule_employees");
  return { employees: items, ...actions };
}

/** مكاتب تأتي مع التطبيق. تُعدَّل وتُحذف كغيرها، ومعرّفاتها محفوظة في sheet_info. */
const DEFAULT_OFFICES = [
  { id: "sales", name: "مكتب مبيعات مطار مصراتة" },
  { id: "airport", name: "مكتب مطار مصراتة" },
  { id: "main", name: "مكتب مبيعات مصراتة الرئيسي" },
];
const isDefault = (id) => DEFAULT_OFFICES.some((o) => o.id === id);

/**
 * القوائم المحفوظة قديمًا فيها المكاتب المضافة فقط، فتُكمَّل بالمكاتب الأساسية.
 * لكل مكتب أسماؤه وحده. ومفاتيح ما قبل الفصل (بلا بادئة) قد تكون لأي منهما، فتُعرض كلها.
 */
export function parseOffices(raw, key = "") {
  const saved = parseNameList(raw);
  const defaults = DEFAULT_OFFICES.filter((d) => {
    if (key.startsWith("main:")) return d.id === "main";
    return d.id !== "main" || !key.startsWith("airport:");
  });
  return [...defaults.filter((d) => !saved.some((o) => o.id === d.id || o.name === d.name)), ...saved];
}

/** المكتب الأساسي المحذوف يبقى معلَّمًا، وإلا عاد مع أول قراءة. */
export function removeOffice(list, id) {
  return isDefault(id)
    ? list.map((o) => (o.id === id ? { ...o, removed: true } : o))
    : list.filter((o) => o.id !== id);
}

/** قيمة المكتب كما تُحفظ في sheet_info. */
export const officeValue = ({ id }) => (isDefault(id) ? id : `office_${id}`);

export function useOffices() {
  const [items, save] = useStored("schedule_offices", parseOffices);
  return {
    offices: items.filter((o) => !o.removed),
    add: (name) => save([...items, { id: Date.now(), name }]),
    update: (id, name) => save(items.map((o) => (o.id === id ? { ...o, name } : o))),
    remove: (id) => save(removeOffice(items, id)),
  };
}

/** آخر جدول وُلِّد: { year, month, units: [{ label, shift }] } — منه تُكمل الدورة. */
export function parseLastRoster(raw) {
  const last = parseJson(raw);
  const valid =
    Number.isInteger(last?.year) &&
    last.month >= 0 &&
    last.month <= 11 &&
    Array.isArray(last.units) &&
    last.units.length >= 3 &&
    last.units.every((u) => typeof u?.label === "string" && Object.hasOwn(SHIFTS, u.shift));
  return valid ? last : null;
}

export const useLastRoster = () => useStored("schedule_last", parseLastRoster);
