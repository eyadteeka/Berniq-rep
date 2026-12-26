import { useState } from "react";

const STORAGE_EMPLOYEES = "schedule_employees";
const STORAGE_OFFICES = "schedule_offices";

/** يقرأ القائمة المحفوظة ويتجاهل أي محتوى تالف بدل أن تتعطّل الصفحة. */
export function readStoredList(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key));
    return Array.isArray(parsed)
      ? parsed.filter((item) => item?.id != null && typeof item.name === "string")
      : [];
  } catch {
    return [];
  }
}

function useStoredList(key) {
  const [items, setItems] = useState(() => readStoredList(key));

  const save = (next) => {
    setItems(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // التخزين ممتلئ أو محظور: تبقى القائمة صالحة حتى إغلاق الصفحة.
    }
  };

  return {
    items,
    add: (name) => save([...items, { id: Date.now(), name: name.trim() }]),
    update: (id, name) =>
      save(items.map((item) => (item.id === id ? { ...item, name: name.trim() } : item))),
    remove: (id) => save(items.filter((item) => item.id !== id)),
  };
}

export function useEmployees() {
  const { items, ...actions } = useStoredList(STORAGE_EMPLOYEES);
  return { employees: items, ...actions };
}

export function useOffices() {
  const { items, ...actions } = useStoredList(STORAGE_OFFICES);
  return { offices: items, ...actions };
}
