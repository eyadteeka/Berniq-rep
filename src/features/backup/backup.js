import { parseJson, readStored, writeStored } from "../../lib/storage";
import { parseAgencyStore } from "../annual/agencyStore";
import { parseLedger, readLedgerBackup } from "../annual/ledger";
import { parseReportStore } from "../annual/reportStore";
import { parseSign } from "../annual/useLedger";
import { mergeArchives, parseArchive, readBackup } from "../close/closeEngine";
import { parseLastRoster, parseNameList, parseOffices } from "../schedule/useScheduleData";
import { parseInfo } from "../shared/useSheetInfo";

/**
 * نسخة احتياطية واحدة لكل ما يحفظه التطبيق في المتصفح.
 * أي مفتاح تخزين جديد يُضاف هنا، وإلا ضاع عند نقل البيانات إلى جهاز آخر.
 * scope بادئة مفاتيح المكتب، فكل نسخة لمكتب واحد وتحمل معرّفه في office.
 * size: عدد العناصر، لعرض محتوى النسخة وكشف ما تلف منها.
 */
const keys = (v) => Object.keys(v ?? {}).length;
const items = (v) => (Array.isArray(v) ? v.length : 0);

export const STORES = [
  { key: "month_archive", label: "أشهر مقفلة", parse: parseArchive, size: keys },
  { key: "annual_ledger", label: "سنوات في السجل السنوي", parse: parseLedger, size: (v) => keys(v?.years) },
  { key: "stored_reports", label: "تقارير محفوظة", parse: parseReportStore, size: items },
  { key: "agency_months", label: "أشهر من الشامل", parse: parseAgencyStore, size: keys },
  { key: "schedule_employees", label: "أسماء موظفين", parse: parseNameList, size: items },
  { key: "schedule_offices", parse: parseOffices },
  { key: "schedule_last", parse: parseLastRoster },
  { key: "sheet_info", parse: parseInfo },
  { key: "manager_sign", parse: parseSign },
];

const KIND = "berniq-backup";
const LAST_KEY = "last_backup";
const REMIND_DAYS = 7;

const currentData = (scope) =>
  Object.fromEntries(STORES.map(({ key, parse }) => [key, readStored(scope + key, parse)]));
const emptyData = (scope) => Object.fromEntries(STORES.map(({ key, parse }) => [key, parse(null, scope + key)]));

/** بصمة قصيرة لمعرفة هل تغيّر شيء منذ آخر نسخة، دون حفظ البيانات مرتين. */
function fingerprint(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return `${text.length}:${hash}`;
}

const parseLast = (raw) => {
  const last = parseJson(raw);
  return typeof last?.stamp === "string" && !Number.isNaN(Date.parse(last.at)) ? last : null;
};

/** empty لا بيانات، saved لم يتغيّر شيء منذ آخر نسخة، changed تغيّر حديثًا، due حان وقت نسخة جديدة. */
export function backupStatus(scope = "", now = Date.now()) {
  const text = JSON.stringify(currentData(scope));
  if (text === JSON.stringify(emptyData(scope))) return "empty";
  const last = readStored(scope + LAST_KEY, parseLast);
  if (!last) return "due";
  if (last.stamp === fingerprint(text)) return "saved";
  return now - Date.parse(last.at) >= REMIND_DAYS * 86_400_000 ? "due" : "changed";
}

export const lastBackupAt = (scope = "") => readStored(scope + LAST_KEY, parseLast)?.at ?? "";

const markSaved = (scope, at) =>
  writeStored(scope + LAST_KEY, { at, stamp: fingerprint(JSON.stringify(currentData(scope))) });

export function createBackup(scope = "", office = "", at = new Date().toISOString()) {
  const text = JSON.stringify({ kind: KIND, version: 1, office, savedAt: at, data: currentData(scope) }, null, 2);
  markSaved(scope, at);
  return text;
}

/**
 * يقرأ ملف النسخة دون أن يغيّر شيئًا: { values, savedAt, content, office }.
 * office فارغ في الملفات التي سبقت فصل المكتبين.
 * يقبل أيضًا الملفين القديمين: الأشهر المقفلة وحدها (تُدمج، والأحدث يبقى)، والسجل السنوي وحده.
 */
export function readBackupFile(raw, scope = "") {
  const file = parseJson(raw);
  if (file?.kind === "berniq-month-archive") {
    const incoming = readBackup(raw);
    return describe({ month_archive: mergeArchives(readStored(`${scope}month_archive`, parseArchive), incoming) }, "");
  }
  if (file?.kind === "berniq-annual-ledger") {
    const { ledger, reports, agency } = readLedgerBackup(raw);
    return describe(
      {
        annual_ledger: ledger,
        stored_reports: reports,
        ...(agency && { agency_months: parseAgencyStore(JSON.stringify(agency)) }),
      },
      "",
    );
  }
  if (file?.kind !== KIND || !file.data || typeof file.data !== "object") {
    throw new Error("هذا ليس ملف نسخة احتياطية من التطبيق.");
  }

  const values = {};
  const damaged = [];
  STORES.forEach(({ key, label, parse, size }) => {
    if (!Object.hasOwn(file.data, key)) return;
    values[key] = parse(JSON.stringify(file.data[key]));
    if (size && size(file.data[key]) !== size(values[key])) damaged.push(label);
  });
  if (damaged.length) throw new Error(`النسخة الاحتياطية تالفة في: ${damaged.join("، ")}. لم يتغيّر شيء من بياناتك.`);
  if (!Object.keys(values).length) throw new Error("النسخة الاحتياطية فارغة.");
  const office = typeof file.office === "string" ? file.office : "";
  return { ...describe(values, Number.isNaN(Date.parse(file.savedAt)) ? "" : file.savedAt), office };
}

function describe(values, savedAt) {
  const content = STORES.filter(({ key, size }) => size && size(values[key])).map(
    ({ key, label, size }) => `${label}: ${size(values[key])}`,
  );
  return { values, savedAt, content, office: "" };
}

/** يكتب كل القيم أو لا شيء: إن رفض المتصفح إحداها تعود البيانات كما كانت، ويعيد false. */
export function restoreBackup({ values, savedAt }, scope = "") {
  const before = currentData(scope);
  const names = Object.keys(values);
  // كل المفاتيح تُكتب حتى بعد فشل أحدها، ثم تُعاد كلها، فلا يبقى خليط من نسختين.
  const saved = names.map((key) => writeStored(scope + key, values[key])).every(Boolean);
  if (!saved) {
    names.forEach((key) => writeStored(scope + key, before[key]));
    return false;
  }
  if (savedAt) markSaved(scope, savedAt);
  return true;
}
