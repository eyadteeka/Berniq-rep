import { useState } from "react";
import { parseJson, readStored, updateStored, useStored } from "../../lib/storage";
import { codeKey, reportKey } from "../../lib/parsers";
import { addAgency, agencyGap, parseAgencyStore } from "./agencyStore";
import { addToStore, parseReportStore, removeFromStore } from "./reportStore";
import { parseLedger, partsFromReports, resolvePart, syncParts, undoSync } from "./ledger";

const KEY = "annual_ledger";
const REPORTS_KEY = "stored_reports";
const AGENCY_KEY = "agency_months";
const MANAGER_KEY = "manager_sign";
const NOT_SAVED = "المتصفح رفض التخزين، فستضيع الأرقام عند إغلاق الصفحة. نزّل ملف Excel الآن.";

/** السجل السنوي المحفوظ في المتصفح. update تأخذ دالة وتعيد false إن تعذّر الحفظ. */
export function useLedger() {
  const [ledger] = useStored(KEY, parseLedger);
  return { ledger, update: (fn) => updateStored(KEY, parseLedger, fn) };
}

/** تقارير Videcom المحفوظة في المتصفح. */
export function useReportStore() {
  const [reports] = useStored(REPORTS_KEY, parseReportStore);
  return { reports, update: (fn) => updateStored(REPORTS_KEY, parseReportStore, fn) };
}

/** أرقام التقرير الشامل المحفوظة. add تعيد رسالة إن لم يُحفظ، أو null. */
export function useAgencyStore() {
  const [agency] = useStored(AGENCY_KEY, parseAgencyStore);
  const update = (fn) => updateStored(AGENCY_KEY, parseAgencyStore, fn);
  const add = (report) => {
    if (report.warnings.length) return "لم تُحفظ أرقام الشامل، لأن فيه ما يحتاج مراجعة.";
    return update((current) => addAgency(current, report)) ? null : "لم تُحفظ أرقام الشامل: مساحة المتصفح ممتلئة أو محظورة.";
  };
  return { agency, update, add };
}

export const parseSign = (raw) => {
  const value = parseJson(raw);
  return typeof value === "string" ? value : "";
};

/** ساين مدير المحطة كما حدّده المستخدم: ليس له تقرير، وفرقه لا يحتاج مراجعة. */
export function useManagerSign() {
  const [sign, setSign] = useStored(MANAGER_KEY, parseSign);
  return { sign, isManager: (code) => Boolean(sign) && codeKey(sign) === codeKey(code), setSign };
}

function mergeResults(a, b) {
  const joined = (pick) => [...pick(a), ...pick(b)];
  return {
    ...b,
    added: joined((r) => r.added),
    same: a.same + b.same,
    conflicts: a.conflicts + b.conflicts,
    strangers: [...new Set(joined((r) => r.strangers))],
    problems: [...new Set(joined((r) => r.problems))],
    storedKeys: joined((r) => r.storedKeys),
    undo: {
      touched: joined((r) => r.undo.touched),
      waiting: joined((r) => r.undo.waiting),
      joined: joined((r) => r.undo.joined),
    },
  };
}

/** يضيف ما يُرفع في أي أداة إلى السجل السنوي، ويحتفظ بنتيجة آخر رفعة للعرض والتراجع. */
export function useLedgerSync() {
  const { ledger, update } = useLedger();
  const store = useReportStore();
  const [result, setResult] = useState(null);

  // held: تقارير خالفت الشامل فلم تُحفظ. base: نتيجة الرفعة نفسها قبل حفظ المعلّق منها، فيشملهما تراجع واحد.
  const addParts = ({ parts, problems = [] }, people, { storedKeys = [], held = [], base = null } = {}) => {
    let outcome;
    const saved = update((current) => {
      outcome = syncParts(current, parts, people);
      return outcome.ledger;
    });
    const next = { ...outcome, storedKeys, held, problems: saved ? problems : [NOT_SAVED, ...problems] };
    setResult(base ? mergeResults(base, next) : next);
  };

  const save = (reports, more) => {
    const before = new Set(store.reports.map(reportKey));
    const { parts, problems } = partsFromReports(reports);
    const saved = store.update((current) => addToStore(current, reports));
    addParts(
      { parts, problems: saved ? problems : ["لم تُحفظ التقارير نفسها: مساحة المتصفح ممتلئة أو محظورة.", ...problems] },
      {},
      { ...more, storedKeys: reports.map(reportKey).filter((key) => !before.has(key)) },
    );
  };

  return {
    ledger,
    result,
    addParts,
    /** التقرير الذي يخالف الشامل المحفوظ لا يُكتب في السجل حتى يوافق المستخدم. */
    addReports: (reports) => {
      // يُقرأ الآن لا من آخر عرض: الشامل قد يكون وصل في الرفعة نفسها.
      const agency = readStored(AGENCY_KEY, parseAgencyStore);
      const checked = reports.map((report) => ({ report, gap: agencyGap(agency, report) }));
      const held = checked.filter(({ gap }) => gap?.diff);
      save(checked.filter(({ gap }) => !gap?.diff).map(({ report }) => report), { held });
    },
    saveHeld: () => save(result.held.map(({ report }) => report), { base: result }),
    resolve: (part, choice) => update((current) => resolvePart(current, part, choice)),
    undo: () => {
      update((current) => undoSync(current, result.undo));
      store.update((current) => removeFromStore(current, result.storedKeys));
      setResult(null);
    },
    clear: () => setResult(null),
  };
}
