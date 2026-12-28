import { useState } from "react";
import { updateStored, useStored } from "../../lib/storage";
import { parseLedger, partsFromReports, resolvePart, syncParts, undoSync } from "./ledger";

const KEY = "annual_ledger";
const NOT_SAVED = "المتصفح رفض التخزين، فستضيع الأرقام عند إغلاق الصفحة. نزّل ملف Excel الآن.";

/** السجل السنوي المحفوظ في المتصفح. update تأخذ دالة وتعيد false إن تعذّر الحفظ. */
export function useLedger() {
  const [ledger] = useStored(KEY, parseLedger);
  return { ledger, update: (fn) => updateStored(KEY, parseLedger, fn) };
}

/** يضيف ما يُرفع في أي أداة إلى السجل السنوي، ويحتفظ بنتيجة آخر رفعة للعرض والتراجع. */
export function useLedgerSync() {
  const { ledger, update } = useLedger();
  const [result, setResult] = useState(null);

  const addParts = ({ parts, problems = [] }, people) => {
    let outcome;
    const saved = update((current) => {
      outcome = syncParts(current, parts, people);
      return outcome.ledger;
    });
    setResult({ ...outcome, problems: saved ? problems : [NOT_SAVED, ...problems] });
  };

  return {
    ledger,
    result,
    addParts,
    addReports: (reports) => addParts(partsFromReports(reports)),
    resolve: (part, choice) => update((current) => resolvePart(current, part, choice)),
    undo: () => {
      update((current) => undoSync(current, result.undo));
      setResult(null);
    },
    clear: () => setResult(null),
  };
}
