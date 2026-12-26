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

export function useOffices() {
  const { items, ...actions } = useNameList("schedule_offices");
  return { offices: items, ...actions };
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
