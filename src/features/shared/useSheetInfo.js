import { parseJson, useStored } from "../../lib/storage";
import { useOffices } from "../schedule/useScheduleData";

const BUILTIN = [
  { value: "sales", label: "مكتب مبيعات مطار مصراتة" },
  { value: "airport", label: "مكتب مطار مصراتة" },
];

const text = (v) => (typeof v === "string" ? v : "");

function parseInfo(raw) {
  const saved = parseJson(raw) ?? {};
  return {
    office: text(saved.office) || "sales",
    customOffice: text(saved.customOffice),
    supervisor: text(saved.supervisor),
  };
}

/** بيانات رأس الورقة وتوقيعها: تُكتب مرة واحدة وتُستخدم في كل التقارير. */
export function useSheetInfo() {
  const [info, save] = useStored("sheet_info", parseInfo);
  const { offices } = useOffices();

  const options = [
    ...BUILTIN,
    ...offices.map((o) => ({ value: `office_${o.id}`, label: o.name })),
    { value: "custom", label: "اسم آخر…" },
  ];
  // إن حُذف المكتب المختار نعود إلى الافتراضي بدل عنوان فارغ.
  const selected = options.find((o) => o.value === info.office) ?? options[0];

  return {
    options,
    office: selected.value,
    customOffice: info.customOffice,
    officeName: selected.value === "custom" ? info.customOffice.trim() : selected.label,
    supervisor: info.supervisor,
    update: (patch) => save({ ...info, ...patch }),
  };
}
