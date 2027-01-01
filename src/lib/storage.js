import { useSyncExternalStore } from "react";

/**
 * قيم محفوظة في المتصفح ومشتركة بين الصفحات المفتوحة.
 * كل مفتاح له دالة parse تحوّل النص المخزَّن (أو null) إلى قيمة صالحة دائمًا.
 */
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
  if (!cache.has(key)) cache.set(key, parse(readRaw(key)));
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

export function useStored(key, parse) {
  const value = useSyncExternalStore(subscribe, () => readStored(key, parse));
  return [value, (next) => writeStored(key, next)];
}

/** قيمة محسوبة من عدة مفاتيح، تُعاد مع كل تغيير في المحفوظ. compute تعيد نصًا أو رقمًا. */
export const useStoredSnapshot = (compute) => useSyncExternalStore(subscribe, compute);

/** تعديل على آخر قيمة محفوظة، للعمليات التي تنتظر قراءة ملفات قبل الحفظ. */
export const updateStored = (key, parse, fn) => writeStored(key, fn(readStored(key, parse)));

/** JSON.parse لا يرمي خطأ: المحتوى التالف يُعامل كأنه غير موجود. */
export function parseJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
