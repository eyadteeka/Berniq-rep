import { useState } from "react";
import { Card, CardHead } from "../../components/ui/Card";
import Alert from "../../components/ui/Alert";
import DataTable from "../../components/ui/DataTable";
import StatStrip from "../../components/ui/StatStrip";
import { CompareBars, CompareColumns, ShareDonut } from "../../components/ui/Charts";
import { money } from "../../lib/format";
import { change } from "./closeEngine";

function Change({ now, before }) {
  const value = change(now, before);
  if (value === null) return "—";
  const tone = value > 0 ? "up" : value < 0 ? "down" : "flat";
  return (
    <span className={`num b-close__change is-${tone}`}>
      {value > 0 ? "+" : ""}
      {(value * 100).toFixed(1)}%
    </span>
  );
}

const Since = (props) => (
  <>
    التغيّر منه إلى الشهر الحالي: <Change {...props} />
  </>
);

const amount = (value) => (value === null ? "—" : <span className="num">{money(value)}</span>);

function Choice({ label, value, options, onChange }) {
  return (
    <div className="b-close__choice" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function DayPanel({ day, people, previous }) {
  const sellers = people.filter((p) => day.by[p.id]);
  return (
    <div className="b-close__day">
      <div className="b-close__dayHead">
        <strong>
          {day.weekday} <bdi className="num">{day.date}</bdi>
        </strong>
        <span className="b-close__dayTotal num">{money(day.total)}</span>
      </div>
      <dl>
        <div>
          <dt>كاش</dt>
          <dd className="num">{money(day.cash)}</dd>
        </div>
        <div>
          <dt>صك</dt>
          <dd className="num">{money(day.check)}</dd>
        </div>
        {previous && (
          <div>
            <dt>
              يوم {day.day} من {previous.label}
            </dt>
            <dd>{amount(day.previous)}</dd>
          </div>
        )}
      </dl>
      <h3>مبيعات كل موظف في هذا اليوم</h3>
      {sellers.length ? (
        <dl>
          {sellers.map((p) => (
            <div key={p.id}>
              <dt>{p.name}</dt>
              <dd className="num">{money(day.by[p.id])}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="b-close__note">لا توجد مبيعات في هذا اليوم.</p>
      )}
    </div>
  );
}

function ByDay({ detail, month, previous }) {
  const { days, people, previousDays } = detail;
  const best = days.reduce((a, b) => (b.total > a.total ? b : a));
  const [picked, setPicked] = useState(best.key);
  const [hover, setHover] = useState(null);
  const day = days.find((d) => d.key === (hover ?? picked)) ?? best;
  const hasBefore = previous && previousDays !== null;
  const sellers = people.filter((p) => p.now);

  return (
    <>
      <div className="b-close__days">
        <CompareColumns
          title={`مبيعات كل يوم في ${month.label}`}
          now={month.label}
          before={hasBefore && previous.label}
          items={days.map((d) => ({
            id: d.key,
            tick: d.day,
            label: `${d.weekday} ${d.date}`,
            value: d.total,
            before: d.previous,
          }))}
          picked={picked}
          onPick={setPicked}
          onHover={setHover}
        />
        <DayPanel day={day} people={people} previous={hasBefore && previous} />
      </div>

      {previous && !hasBefore && (
        <p className="b-close__note">
          إجمالي {previous.label} معروف، لكن أيامه غير محفوظة. ارفع تقاريره مرة واحدة هنا لتظهر المقارنة يومًا بيوم.
        </p>
      )}
      {hasBefore && Math.abs(previousDays - previous.total) >= 0.01 && (
        <Alert tone="warn" title={`أيام ${previous.label} لا تساوي إجماليه`}>
          مجموع أيامه من التقارير المحفوظة {money(previousDays)}، وإجماليه {money(previous.total)}. قد يكون تقرير
          موظف غير محفوظ، فالمقارنة اليومية تقريبية.
        </Alert>
      )}

      <details className="b-close__details">
        <summary>جدول كل الأيام حسب الموظف</summary>
        <DataTable
          columns={[
            { id: "date", header: "التاريخ", cellBidi: "ltr" },
            { id: "weekday", header: "اليوم" },
            ...sellers.map((p) => ({ id: p.id, header: p.name, kind: "money" })),
            { id: "total", header: "المجموع", kind: "money", strong: true },
            ...(hasBefore ? [{ id: "previous", header: previous.label, kind: "raw" }] : []),
          ]}
          rows={days.map((d) => ({ ...d.by, ...d, previous: amount(d.previous) }))}
          rowKey={(d) => d.key}
          footer={{
            date: "المجموع",
            weekday: "",
            ...Object.fromEntries(sellers.map((p) => [p.id, days.reduce((s, d) => s + d.by[p.id], 0)])),
            total: days.reduce((s, d) => s + d.total, 0),
            previous: amount(previousDays),
          }}
        />
      </details>
    </>
  );
}

function ByPerson({ detail, month, previous, lastYear }) {
  const [shape, setShape] = useState("donut");
  const { people } = detail;
  const sellers = people.filter((p) => p.now);
  const negative = sellers.filter((p) => p.now < 0);
  const compared = [
    ["previous", previous],
    ["lastYear", lastYear],
  ].filter(([, m]) => m);
  const sum = (id) => people.reduce((s, p) => s + p[id], 0);

  return (
    <>
      <Choice
        label="شكل الرسم"
        value={shape}
        onChange={setShape}
        options={[
          { id: "donut", label: "كعكة: نصيب كل موظف" },
          { id: "bars", label: "أعمدة: مقارنة بالشهر السابق" },
        ]}
      />
      {shape === "bars" ? (
        <CompareBars
          title={`مبيعات كل موظف في ${month.label}`}
          now={month.label}
          before={previous?.label}
          items={people.filter((p) => p.now || p.previous).map((p) => ({ id: p.id, name: p.name, value: p.now, before: p.previous }))}
        />
      ) : negative.length || !sellers.length ? (
        <Alert tone="info" title="لا يمكن رسم الكعكة لهذا الشهر">
          {negative.length
            ? `صافي ${negative.map((p) => p.name).join("، ")} سالب، والكعكة لا تعرض قيمة سالبة. اختر الأعمدة أو راجع الجدول أدناه.`
            : "لا توجد مبيعات موجبة."}
        </Alert>
      ) : (
        <ShareDonut
          title={`نصيب كل موظف من مبيعات ${month.label}`}
          center="الإجمالي"
          items={sellers.map((p) => ({ id: p.id, name: p.name, value: p.now }))}
        />
      )}

      <div className="b-close__table">
        <DataTable
          columns={[
            { id: "name", header: "الموظف" },
            { id: "cash", header: "كاش", kind: "money" },
            { id: "check", header: "صك", kind: "money" },
            { id: "refunded", header: "منه مسترجع", kind: "money" },
            { id: "now", header: month.label, kind: "money", strong: true },
            ...compared.flatMap(([id, m]) => [
              { id, header: m.label, kind: "money" },
              { id: `${id}Change`, header: "التغيّر", kind: "raw" },
            ]),
          ]}
          rows={people.map((p) => ({
            ...p,
            previousChange: <Change now={p.now} before={p.previous} />,
            lastYearChange: <Change now={p.now} before={p.lastYear} />,
          }))}
          rowKey={(p) => p.id}
          footer={{
            name: "المجموع",
            ...Object.fromEntries(["cash", "check", "refunded", "now"].map((id) => [id, sum(id)])),
            previous: previous?.total,
            previousChange: previous && <Change now={sum("now")} before={previous.total} />,
            lastYear: lastYear?.total,
            lastYearChange: lastYear && <Change now={sum("now")} before={lastYear.total} />,
          }}
        />
      </div>
    </>
  );
}

/** مبيعات الشهر بعد فحصه: كل يوم أو كل موظف، مقارنةً بالشهر السابق. */
export default function MonthDetails({ review, comparison, detail, approved, step }) {
  const [view, setView] = useState("days");
  const { month, total, report } = review;
  const { previous, lastYear } = comparison;
  const months = [previous, lastYear].filter(Boolean);
  const open = months.filter((m) => m.open);

  return (
    <Card>
      <CardHead
        step={step}
        title={`مبيعات ${month.label}`}
        hint={`مبيعات في ${report.salesDays} من ${report.rows.length} يومًا، مقارنةً بالشهر السابق.`}
      />

      {!approved && (
        <div className="b-close__pending">
          <Alert tone="info" title="أرقام للاطلاع فقط">
            لم تُعتمد بعد. عالج نقاط الفحص أعلاه أو أقرّ بها، فتظهر ورقة التسليم وزر الإقفال.
          </Alert>
        </div>
      )}

      <StatStrip
        items={[
          { id: "now", label: `إجمالي ${month.label}`, value: total },
          { id: "cash", label: "كاش", value: report.totals.cash },
          { id: "check", label: "صك", value: report.totals.check },
          ...months.map((m) => ({
            id: m.label,
            label: m.label,
            value: m.total,
            hint: <Since now={total} before={m.total} />,
          })),
        ]}
      />
      {!months.length && (
        <p className="b-close__note">
          لا يوجد شهر سابق للمقارنة بعد. تظهر المقارنة إن كان الشهر السابق مقفلًا أو تقاريره محفوظة، أو بإضافة
          الملف السنوي أعلاه.
        </p>
      )}
      {open.length > 0 && (
        <p className="b-close__note">
          {open.map((m) => m.label).join(" و")}: من التقارير المحفوظة، ولم يُقفل بعد، فقد ينقصه تقرير موظف.
        </p>
      )}

      <div className="b-close__view">
        <Choice
          label="طريقة العرض"
          value={view}
          onChange={setView}
          options={[
            { id: "days", label: "حسب اليوم" },
            { id: "people", label: "حسب الموظف" },
          ]}
        />
      </div>

      {view === "days" ? (
        <ByDay key={month.key} detail={detail} month={month} previous={previous} />
      ) : (
        <ByPerson detail={detail} month={month} previous={previous} lastYear={lastYear} />
      )}
    </Card>
  );
}
