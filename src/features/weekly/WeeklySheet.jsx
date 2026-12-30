import logo from "../../assets/sheet-logo.png";
import { money } from "../../lib/format";
import { formDay, showDay } from "./weeklyEngine";
import { PEOPLE_COLUMNS, showChange, weekBlocks } from "./weeklySheet";
import "../../components/ui/OfficialSheet.css";
import "./WeeklySheet.css";

const List = ({ title, period, header, rows, counted = [] }) => (
  <table className="b-week__table b-week__list">
    <thead>
      <tr><th colSpan="3" className="is-title">{title}</th></tr>
      {period && (
        <tr className="is-slate">
          <th>الفترة</th>
          {period.map((day) => <th key={day}>{day}</th>)}
        </tr>
      )}
      <tr className="is-grey"><th>البيان</th><th colSpan="2">{header}</th></tr>
    </thead>
    <tbody>
      {rows.map(([label, value]) => (
        <tr key={label}>
          <td>{label}</td>
          <td colSpan="2" className="is-ltr">{counted === true || counted.includes(label) ? value : money(value)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** ورقة التقرير الأسبوعي بنموذج المكتب: صفحة A4 واحدة، وهي نفسها ما يخرج في PDF. */
export default function WeeklySheet({ ref, report, previous, office, supervisor }) {
  const { counts, values } = weekBlocks(report);
  const { cash, check, total } = report.totals;

  return (
    <div className="b-sheet__frame" tabIndex={0} role="region" aria-label="معاينة: التقرير الأسبوعي">
      <div ref={ref} className="b-sheet b-week" lang="ar" dir="rtl">
        <header className="b-sheet__head">
          <div className="b-sheet__titles">
            <p className="b-sheet__title">التقرير الأسبوعي للمبيعات</p>
            <p className="b-sheet__office">{office}</p>
          </div>
          <img className="b-sheet__logo" src={logo} alt="برنيق للطيران" />
          <p className="b-week__date">التاريخ: <span dir="ltr">{showDay(report.issued)}</span></p>
        </header>

        <table className="b-week__table">
          <colgroup>
            {["22%", "10%", "10%", "12%", "10%", "10%", "13%", "13%"].map((width, i) => <col key={i} style={{ width }} />)}
          </colgroup>
          <thead>
            <tr className="is-navy">{PEOPLE_COLUMNS.map((c) => <th key={c}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {report.people.map((p) => (
              <tr key={p.key}>
                <td><bdi>{p.name}</bdi></td>
                <td className="is-sky is-ltr">{formDay(report.from)}</td>
                <td className="is-sky is-ltr">{formDay(report.to)}</td>
                {[p.cash, 0, 0, p.check].map((v, i) => <td key={i} className="is-ltr">{money(v)}</td>)}
                <td className="is-blue is-ltr">{money(p.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="is-navy">
              <td colSpan="3">المجموع</td>
              {[cash, 0, 0, check, total].map((v, i) => <td key={i} className="is-ltr">{money(v)}</td>)}
            </tr>
          </tfoot>
        </table>

        <List title="أداء المبيعات" period={[showDay(report.from), showDay(report.to)]} header="العدد" rows={counts} counted />
        <List title="تفاصيل الإيرادات" header="القيمة" rows={values} counted={["عمليات الترجيع"]} />

        <table className="b-week__table b-week__compare">
          <thead>
            <tr><th colSpan="4" className="is-title">مقارنة مع الأسبوع الماضي</th></tr>
            <tr className="is-slate"><th>البيان</th><th>الأسبوع الماضي</th><th>هذا الأسبوع</th><th>التغير</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>الإيرادات</td>
              <td className="is-ltr">{previous === null ? "—" : money(previous)}</td>
              <td className="is-ltr">{money(total)}</td>
              <td className="is-green is-ltr">{showChange(total, previous)}</td>
            </tr>
          </tbody>
        </table>

        <div className="b-week__sign">
          <p>إعداد / {supervisor || "................"}</p>
          <p>مشرف {office}</p>
        </div>
      </div>
    </div>
  );
}
