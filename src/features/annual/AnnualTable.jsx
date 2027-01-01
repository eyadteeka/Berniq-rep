import { useEffect, useRef, useState } from "react";
import { IconTrash } from "../../components/ui/Icons";
import { MONTHS_AR, money, percent } from "../../lib/format";
import { parseAmount } from "./ledger";

const SOURCE = {
  excel: "من ملف Excel",
  manual: "مكتوبة يدويًا",
  archive: "من إقفال الشهر",
  printed: "المجموع المطبوع في التقرير",
  report: "من التقارير",
};

/** خلية تُحفظ عند الخروج منها أو Enter، وتتراجع بـ Escape. ما ليس رقمًا لا يُحفظ ويبقى ظاهرًا بالأحمر. */
function EditableCell({ value, label, title, className = "", parse, onSave, ...rest }) {
  const [draft, setDraft] = useState(null);
  const invalid = draft !== null && parse(draft) === null;

  const commit = () => {
    if (draft === null || invalid) return;
    if (draft !== value) onSave(parse(draft));
    setDraft(null);
  };

  return (
    <input
      className={`b-ledger__input ${className} ${invalid ? "is-invalid" : ""}`}
      aria-label={label}
      aria-invalid={invalid || undefined}
      title={invalid ? "ليس رقمًا، فلم يُحفظ. اكتب رقمًا مثل 1234.50" : title}
      value={draft ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
      {...rest}
    />
  );
}

export default function AnnualTable({ table, waiting, onEdit, onRename, onRemove }) {
  const boxRef = useRef(null);
  const lastMonth = table.rows.reduce((last, r) => Math.max(last, r.months.findLastIndex((v) => v !== null)), -1);

  // السنة أعرض من الشاشة: نفتح على آخر شهر فيه مبيعات، ومعه الإجمالي إن اتسعت له الشاشة.
  useEffect(() => {
    const box = boxRef.current;
    const heads = box.querySelectorAll("thead th");
    const month = heads[lastMonth + 2].getBoundingClientRect();
    const end = heads[heads.length - 1].getBoundingClientRect();
    // عمود الاسم مثبّت فوق الجدول، فيُطرح عرضه مما يتسع للأشهر.
    const fits = month.right - end.left <= box.clientWidth - heads[0].offsetWidth;
    const hidden = box.getBoundingClientRect().left - (fits ? end : month).left;
    if (hidden > 0) box.scrollLeft -= hidden;
  }, [lastMonth]);

  return (
    <div ref={boxRef} className="b-ledger" tabIndex={0} role="region" aria-label="جدول المبيعات السنوي">
      <table>
        <thead>
          <tr>
            <th scope="col">الموظف</th>
            <th scope="col">Sine Code</th>
            {MONTHS_AR.map((m) => (
              <th key={m} scope="col">{m}</th>
            ))}
            <th scope="col">الإجمالي</th>
            <th scope="col">النسبة</th>
            <th scope="col">حذف</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r.code}>
              <th scope="row">
                <EditableCell
                  className="is-name"
                  dir="auto"
                  value={r.name}
                  label={`اسم الموظف ${r.code}`}
                  parse={(text) => text}
                  onSave={(name) => onRename(r.code, name)}
                />
              </th>
              <td className="num">{r.code}</td>
              {r.months.map((value, m) => {
                const cell = r.cells[m];
                const fixed = cell && cell.amount !== null;
                const states = [
                  cell?.amount !== null && cell?.from === "manual" ? "is-manual" : "",
                  waiting(r.code, m) ? "is-waiting" : "",
                ];
                return (
                  <td key={MONTHS_AR[m]}>
                    <EditableCell
                      className={states.join(" ")}
                      dir="ltr"
                      inputMode="decimal"
                      value={value === null ? "" : money(value)}
                      label={`${r.name}، ${MONTHS_AR[m]}`}
                      title={cell ? SOURCE[fixed ? cell.from : "report"] : undefined}
                      parse={parseAmount}
                      onSave={(amount) => onEdit(r.code, m, amount)}
                    />
                  </td>
                );
              })}
              <td className="num is-strong">{money(r.total)}</td>
              <td className="num is-strong">{percent(r.share)}</td>
              <td>
                <button
                  type="button"
                  className="b-ledger__remove"
                  onClick={() => onRemove(r)}
                  aria-label={`حذف صف ${r.name}`}
                >
                  <IconTrash size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>المجموع</th>
            {table.months.map((v, m) => (
              <td key={MONTHS_AR[m]} className="num">{money(v)}</td>
            ))}
            <td className="num">{money(table.total)}</td>
            <td className="num">{percent(table.total ? 1 : 0)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
