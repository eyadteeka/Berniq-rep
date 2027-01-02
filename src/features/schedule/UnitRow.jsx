import { useState, useRef, useEffect } from "react";
import { Field, TextInput, Select } from "../../components/ui/Field";
import { IconTrash } from "../../components/ui/Icons";
import { SHIFT_LIST } from "./scheduleEngine";
import "./UnitRow.css";

const SHIFT_OPTIONS = SHIFT_LIST.map((s) => ({
  value: s.id,
  label: `${s.label} — ${s.time}`,
}));

const LABEL_SEPARATOR = " / ";
const splitLabel = (label) =>
  label
    .split(/\s*\/\s*/)
    .map((name) => name.trim())
    .filter(Boolean);

export default function UnitRow({ unit, index, canRemove, onChange, onRemove, employees = [] }) {
  const [isOpen, setIsOpen] = useState(false);
  // نص الحقل أثناء الكتابة؛ null يعني أن المعروض هو unit.label نفسه.
  const [draft, setDraft] = useState(null);
  const containerRef = useRef(null);
  const unitLabel = unit.label ?? "";
  const selectedEmployeeNames = splitLabel(unitLabel);
  // ما بعد آخر « / » هو نص البحث، وما قبله أسماء مكتملة.
  const searchValue = draft === null ? "" : draft.split("/").pop().trim();
  const normalizedSearchValue = selectedEmployeeNames.includes(searchValue)
    ? ""
    : searchValue.toLocaleLowerCase();
  const filteredEmployees = employees.filter(
    (employee) =>
      !selectedEmployeeNames.includes(employee.name) &&
      (!normalizedSearchValue || employee.name.toLocaleLowerCase().includes(normalizedSearchValue)),
  );

  useEffect(() => {
    // إغلاق القائمة عند النقر خارجها
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const setNames = (names) => {
    const label = [...new Set(names)].join(LABEL_SEPARATOR);
    if (label !== unitLabel) onChange({ ...unit, label });
  };

  const commitDraft = () => {
    if (draft === null) return;
    setNames(splitLabel(draft));
    setDraft(null);
  };

  const handleSelectEmployee = (employeeName) => {
    const typed = splitLabel(draft ?? unitLabel);
    // نص البحث غير المكتمل يُستبدل بالاسم المختار، أما الاسم المكتمل فيبقى.
    if (normalizedSearchValue && !employees.some((e) => e.name === searchValue)) typed.pop();
    setNames([...typed, employeeName]);
    setDraft(null);
    setIsOpen(true);
  };

  const handleInputChange = (e) => {
    setDraft(e.target.value);
    setIsOpen(true);
  };

  const handleInputKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitDraft();
      setIsOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIsOpen(true);
    } else if (e.key === "Escape") {
      setDraft(null);
      setIsOpen(false);
    }
  };

  const handleInputBlur = () => {
    commitDraft();
    setIsOpen(false);
  };

  return (
    <div className="b-unit">
      <span className="b-unit__seat">{index + 1}</span>

      <Field label="الموظف أو الوحدة المتناوبة">
        {(id) => (
          <div className="b-unit__combobox-wrapper" ref={containerRef}>
            <div className="b-unit__combobox-input-wrapper">
              <TextInput
                id={id}
                value={draft ?? unitLabel}
                onChange={handleInputChange}
                onFocus={() => {
                  if (employees.length > 0) setIsOpen(true);
                }}
                onBlur={handleInputBlur}
                onKeyDown={handleInputKeyDown}
                placeholder="ابحث عن موظف..."
              />
              {employees.length > 0 && (
                <button
                  className="b-unit__combobox-toggle"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setIsOpen(!isOpen)}
                  type="button"
                  title="فتح قائمة الموظفين"
                >
                  <svg className="b-unit__arrow" viewBox="0 0 12 8" aria-hidden="true">
                    <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              )}
            </div>

            {isOpen && employees.length > 0 && (
              <div className="b-unit__combobox-dropdown">
                {filteredEmployees.length > 0 ? (
                  <ul className="b-unit__combobox-list">
                    {filteredEmployees.map((emp) => (
                      <li key={emp.id}>
                        <button
                          type="button"
                          className="b-unit__combobox-option"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectEmployee(emp.name)}
                        >
                          {emp.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="b-unit__combobox-empty">
                    لا توجد نتائج مطابقة
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Field>

      <Field label="وضعه في اليوم الأول">
        {(id) => (
          <Select
            id={id}
            value={unit.shift}
            options={SHIFT_OPTIONS}
            onChange={(e) => onChange({ ...unit, shift: e.target.value })}
          />
        )}
      </Field>

      <button
        type="button"
        className="b-iconBtn b-unit__remove"
        onClick={onRemove}
        disabled={!canRemove}
        aria-label={`حذف ${unit.label || `الوحدة ${index + 1}`}`}
        title={canRemove ? "حذف الوحدة" : "الدورة تحتاج ٣ وحدات على الأقل"}
      >
        <IconTrash size={17} />
      </button>
    </div>
  );
}
