import logo from "../../assets/sheet-logo.png";
import { ArabicText } from "./Bidi";
import "./OfficialSheet.css";

/** إطار الورقة الرسمية: الرأس بالشعار، ثم المحتوى، ثم اسم المشرف. كل إطار صفحة A4 في PDF. */
export function SheetPage({ ref, title, office, supervisor, wide, label = title, children }) {
  return (
    <div className="b-sheet__frame" tabIndex={0} role="region" aria-label={`معاينة: ${label}`}>
      <div ref={ref} className={`b-sheet${wide ? " is-wide" : ""}`} lang="ar" dir="rtl">
        <header className="b-sheet__head">
          <div className="b-sheet__titles">
            <p className="b-sheet__title">{title}</p>
            <p className="b-sheet__office">{office}</p>
          </div>
          <img className="b-sheet__logo" src={logo} alt="برنيق للطيران" />
          <span />
        </header>
        {children}
        <p className="b-sheet__sign">إعداد مشرف : {supervisor || "................"}</p>
      </div>
    </div>
  );
}

/**
 * الورقة الرسمية المسلَّمة للإدارة، مطابقة لنموذج المكتب:
 * العنوان والمكتب يمينًا، الشعار وسطًا، جدول بحدود سوداء، ثم اسم المشرف.
 * ما يظهر هنا هو نفسه ما يخرج في PDF (صفحة A4 واحدة).
 *
 * columns: [{ id, header, width, red?, look?, ltr? }]
 *   red: قيمة أو دالة (row) => boolean — look: "light" خط عادي، "large" خط أكبر
 *   ltr: عمود أرقام، فتظهر إشارة السالب قبل الرقم لا بعده
 * wide: صفحة بالعرض وجدول من اليسار إلى اليمين، كالملف السنوي.
 */
export default function OfficialSheet({ ref, title, office, supervisor, columns, rows, footer, wide }) {
  const isRed = (col, row) => (typeof col.red === "function" ? col.red(row) : Boolean(col.red));

  return (
    <SheetPage ref={ref} title={title} office={office} supervisor={supervisor} wide={wide}>
      <table className="b-sheet__table" dir={wide ? "ltr" : undefined}>
        <colgroup>
          {columns.map((c) => (
            <col key={c.id} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.id} scope="col" className={c.red === true ? "is-red" : undefined}>
                <ArabicText>{c.header}</ArabicText>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td key={c.id} className={`${isRed(c, row) ? "is-red" : ""} ${c.look ? `is-${c.look}` : ""} ${c.ltr ? "is-ltr" : ""}`}>
                  {row[c.id]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && (
          <tfoot>
            <tr>
              {columns.map((c) => (
                <td key={c.id} className={c.ltr ? "is-ltr" : undefined}>
                  {footer[c.id]}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </SheetPage>
  );
}
