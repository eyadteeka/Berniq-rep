import { useStored } from "../lib/storage";
import airport from "../assets/office-airport.webp";
import main from "../assets/office-main.webp";

/** مكتبا العمل في الشاشة الرئيسية. غير قائمة «المكتب» في رأس الورقة، فتلك أسماء تُطبع فقط. */
export const BRANCHES = [
  { id: "airport", name: "مكتب المطار", photo: airport },
  { id: "main", name: "المكتب الرئيسي", photo: main },
];

const isBranch = (id) => BRANCHES.some((b) => b.id === id);

/** القيمة نص JSON مثل "airport"، وأي قيمة أخرى تعني أن المكتب لم يُختر بعد. */
export const parseBranch = (raw) => {
  const id = raw?.replaceAll('"', "");
  return isBranch(id) ? id : null;
};

/** المكتب المختار يحدد أين يعمل المستخدم فقط، ولا يفصل البيانات المحفوظة. */
export function useBranch() {
  const [id, choose] = useStored("current_branch", parseBranch);
  return { branch: BRANCHES.find((b) => b.id === id) ?? null, choose };
}
