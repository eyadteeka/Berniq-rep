import { useState } from "react";
import { parseJson, storedKeys, useStored } from "../lib/storage";
import airport from "../assets/office-airport.webp";
import main from "../assets/office-main.webp";

/** مكتبا العمل. لكل منهما بياناته المحفوظة وحده. غير قائمة «المكتب» في رأس الورقة، فتلك أسماء تُطبع. */
export const BRANCHES = [
  { id: "airport", name: "مكتب المطار", photo: airport },
  { id: "main", name: "المكتب الرئيسي", photo: main },
];

/** مفاتيح ما قبل الفصل. ما وُجد منها يبقى مكانه ويُقرأ لمكتب واحد يحدده المستخدم. */
const OLD_KEYS = [
  "annual_ledger", "stored_reports", "agency_months", "manager_sign", "month_archive",
  "sheet_info", "schedule_employees", "schedule_offices", "schedule_last",
];

const byId = (id) => BRANCHES.find((b) => b.id === id) ?? null;
const parseOwner = (raw) => byId(parseJson(raw))?.id ?? null;

// المكتب المختار لهذه النافذة وحدها: يبقى مع التحديث، ويُسأل عنه عند كل فتح جديد.
const SESSION_KEY = "current_branch";
const readSession = () => {
  try {
    return byId(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
};

const hasNew = () => storedKeys().some((key) => BRANCHES.some((b) => key.startsWith(`${b.id}:`)));

export function useBranch() {
  const [branch, setBranch] = useState(readSession);
  const [owner, setOwner] = useStored("old_data_branch", parseOwner);
  const hasOld = storedKeys().some((key) => OLD_KEYS.includes(key));

  return {
    branch,
    owner,
    choose: (id) => {
      setBranch(byId(id));
      try {
        sessionStorage.setItem(SESSION_KEY, id);
      } catch {
        // بلا تخزين يبقى الاختيار حتى إغلاق الصفحة.
      }
    },
    /** بيانات قديمة لم يُحدَّد مكتبها بعد. */
    needsOwner: hasOld && !owner,
    /** تصحيح الجواب آمن فقط قبل أن يُحفظ شيء للمكتب الآخر. */
    canChangeOwner: hasOld && Boolean(owner) && !hasNew(),
    setOwner: (id) => (!owner || !hasNew()) && setOwner(id),
    ready: Boolean(branch) && !(hasOld && !owner),
    scopeOf: (id) => (id === owner ? "" : `${id}:`),
  };
}
