import { createContext, useContext, useSyncExternalStore } from "react";

/**
 * قيم محفوظة في المتصفح ومشتركة بين الصفحات المفتوحة.
 * كل مفتاح له دالة parse تحوّل النص المخزَّن (أو null) إلى قيمة صالحة دائمًا، ويصلها المفتاح ببادئته.
 */

/**
 * بادئة مفاتيح المكتب الذي تعمل فيه الصفحة، مثل "main:". والفارغة هي مفاتيح ما قبل فصل المكتبين.
 * تأتي من موضع الصفحة لا من المكتب المختار الآن، فما بدأ رفعه في مكتب يُحفظ فيه ولو بُدّل المكتب قبل انتهائه.
 */
export const StoreScope = createContext("");

const cache = new Map();
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

function readRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readStored(key, parse) {
  if (!cache.has(key)) cache.set(key, parse(readRaw(key), key));
  return cache.get(key);
}

/** يعيد false إن تعذّر الحفظ (تخزين ممتلئ أو محظور)، وتبقى القيمة حتى إغلاق الصفحة. */
export function writeStored(key, value) {
  cache.set(key, value);
  let saved = true;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    saved = false;
  }
  notify();
  return saved;
}

function subscribe(fn) {
  // تبويب آخر غيّر القيمة: نقرأها من جديد حتى لا نكتب فوقها بنسخة قديمة.
  const onStorage = (e) => {
    if (e.key === null) cache.clear();
    else cache.delete(e.key);
    fn();
  };
  listeners.add(fn);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** [القيمة، حفظ، تعديل]. التعديل على آخر قيمة محفوظة، للعمليات التي تنتظر قراءة ملفات قبل الحفظ. */
export function useStored(name, parse) {
  const key = useContext(StoreScope) + name;
  const value = useSyncExternalStore(subscribe, () => readStored(key, parse));
  return [value, (next) => writeStored(key, next), (fn) => writeStored(key, fn(readStored(key, parse)))];
}

/** أسماء كل المفاتيح المحفوظة. */
export function storedKeys() {
  try {
    return Object.keys(localStorage);
  } catch {
    return [];
  }
}

/** قيمة محسوبة من عدة مفاتيح، تُعاد مع كل تغيير في المحفوظ. compute تعيد نصًا أو رقمًا. */
export const useStoredSnapshot = (compute) => useSyncExternalStore(subscribe, compute);

/** JSON.parse لا يرمي خطأ: المحتوى التالف يُعامل كأنه غير موجود. */
export function parseJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
