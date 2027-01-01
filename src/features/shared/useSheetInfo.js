import { parseJson, useStored } from "../../lib/storage";
import { officeValue, useOffices } from "../schedule/useScheduleData";

const text = (v) => (typeof v === "string" ? v : "");

export function parseInfo(raw) {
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
    ...offices.map((o) => ({ value: officeValue(o), label: o.name })),
    { value: "custom", label: "اسم آخر…" },
  ];
  // إن حُذف المكتب المختار نعود إلى أول مكتب في القائمة بدل عنوان فارغ.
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
