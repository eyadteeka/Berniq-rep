import { useRef, useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import { Field, Select, FieldRow } from "../../components/ui/Field";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import EmptyState from "../../components/ui/EmptyState";
import OfficialSheet from "../../components/ui/OfficialSheet";
import { IconPlus, IconRoster, IconCheck } from "../../components/ui/Icons";
import { exportOfficialExcel } from "../../lib/officialWorkbook";
import { MONTHS_AR, daysInMonth } from "../../lib/format";
import { getTool } from "../../data/tools";
import { useSheetInfo } from "../shared/useSheetInfo";
import SheetInfoFields from "../shared/SheetInfoFields";
import SheetDownloads from "../shared/SheetDownloads";
import UnitRow from "./UnitRow";
import Tabs from "./Tabs";
import EmployeeManager from "./EmployeeManager";
import OfficeManager from "./OfficeManager";
import {
  ROSTER_HEADERS,
  carryUnits,
  generateSchedule,
  makeUnit,
  nextMonth,
  validateUnits,
} from "./scheduleEngine";
import { rosterSheets } from "./rosterWorkbook";
import { officeValue, useEmployees, useLastRoster, useOffices } from "./useScheduleData";
import "./SchedulePage.css";

const tool = getTool("schedule");

const COLUMNS = [
  { id: "weekday", header: ROSTER_HEADERS.weekday, width: "9%", red: (r) => r.isFriday, look: "light" },
  { id: "date", header: ROSTER_HEADERS.date, width: "14%", red: (r) => r.isFriday, look: "large" },
  { id: "morning", header: ROSTER_HEADERS.morning, width: "30%", red: (r) => r.isFriday },
  { id: "evening", header: ROSTER_HEADERS.evening, width: "30%" },
  { id: "off", header: ROSTER_HEADERS.off, width: "17%", red: true },
];

/** أول زيارة: الشهر الحالي ووحدات فارغة. بعدها: الشهر التالي لآخر جدول والدورة مكمّلة. */
function initialSetup(last) {
  if (last) {
    const period = nextMonth(last);
    const units = last.units.map((u) => makeUnit(u.label, u.shift));
    return { period, units: carryUnits(units, last, period), carried: true };
  }
  const now = new Date();
  return {
    period: { year: now.getFullYear(), month: now.getMonth() },
    units: [makeUnit("", "morning"), makeUnit("", "evening"), makeUnit("", "off")],
    carried: false,
  };
}

export default function SchedulePage() {
  const [last, saveLast] = useLastRoster();
  // carried: وضع اليوم الأول محسوب من آخر جدول، فيتحرك مع تغيير الشهر.
  const [setup, setSetup] = useState(() => initialSetup(last));
  const [result, setResult] = useState(null);
  const [errors, setErrors] = useState([]);
  const [activeTab, setActiveTab] = useState("schedule");
  const sheetRef = useRef(null);

  const info = useSheetInfo();
  const { employees, add: addEmployee, update: updateEmployee, remove: removeEmployee } = useEmployees();
  const { offices, add: addOffice, update: updateOffice, remove: removeOffice } = useOffices();

  const confirmRemoveOffice = (office) => {
    const next = offices.find((o) => o.id !== office.id);
    const inUse = info.office === officeValue(office);
    const effect = next
      ? `هو المختار الآن في رأس الورقة، وسيحلّ محله «${next.name}».`
      : "هو المختار الآن في رأس الورقة، ولا مكتب غيره، فستحتاج إلى كتابة الاسم.";
    if (!window.confirm(`حذف «${office.name}» من قائمة المكاتب؟${inUse ? ` ${effect}` : ""}`)) return;
    removeOffice(office.id);
  };

  const { period, units, carried } = setup;
  const { year, month } = period;
  const monthLabel = `${MONTHS_AR[month]} ${year}`;
  const title = `جدول دوام الموظفين لشهر ${monthLabel}`;

  const thisYear = new Date().getFullYear();
  const years = [...new Set([-1, 0, 1, 2, 3].map((d) => thisYear + d).concat(year))].sort();

  // أي تغيير في المدخلات يلغي الجدول المعروض، حتى لا يُصدَّر جدول شهر باسم شهر آخر.
  const changeSetup = (updater) => {
    setSetup(updater);
    setResult(null);
    setErrors([]);
  };

  const changePeriod = (patch) =>
    changeSetup((s) => {
      const next = { ...s.period, ...patch };
      return { ...s, period: next, units: s.carried ? carryUnits(s.units, s.period, next) : s.units };
    });

  const changeUnit = (next) =>
    changeSetup((s) => ({
      ...s,
      carried: s.carried && s.units.find((u) => u.id === next.id)?.shift === next.shift,
      units: s.units.map((u) => (u.id === next.id ? next : u)),
    }));

  const build = () => {
    const found = validateUnits(units);
    setErrors(found);
    if (found.length) {
      setResult(null);
      return;
    }
    setResult(generateSchedule({ year, month, units }));
    saveLast({ year, month, units: units.map(({ label, shift }) => ({ label, shift })) });
    setSetup((s) => ({ ...s, carried: true }));
  };

  const toExcel = () =>
    exportOfficialExcel(
      `جدول_دوام_${MONTHS_AR[month]}_${year}`,
      rosterSheets({
        year,
        month,
        units,
        rows: result.rows,
        office: info.officeName,
        supervisor: info.supervisor.trim(),
      }),
    );

  const scheduleContent = (
    <div className="b-sched__tabs-content">
      <Card>
        <CardHead
          step="1"
          title="بيانات الجدول"
          hint={`تظهر في رأس الورقة وأسفلها. ${daysInMonth(year, month)} يومًا في ${monthLabel}.`}
        />
        <FieldRow>
          <Field label="الشهر">
            {(id) => (
              <Select
                id={id}
                value={month}
                onChange={(e) => changePeriod({ month: Number(e.target.value) })}
                options={MONTHS_AR.map((m, i) => ({ value: i, label: m }))}
              />
            )}
          </Field>
          <Field label="السنة">
            {(id) => (
              <Select
                id={id}
                value={year}
                onChange={(e) => changePeriod({ year: Number(e.target.value) })}
                options={years.map((y) => ({ value: y, label: String(y) }))}
              />
            )}
          </Field>
          <SheetInfoFields info={info} />
        </FieldRow>
      </Card>

      <Card>
        <CardHead
          step="2"
          title="الموظفون"
          hint="الوحدة قد تكون موظفًا واحدًا أو أكثر يتناوبون معًا — افصل الأسماء بـ « / »."
        />

        {last && carried && !result && (
          <div className="b-sched__carry">
            <Alert title={`الدورة محسوبة من جدول ${MONTHS_AR[last.month]} ${last.year}`}>
              وضع اليوم الأول مضبوط تلقائيًا ليكمل آخر جدول. غيّره يدويًا إن تبدّلت الدورة.
            </Alert>
          </div>
        )}

        <div>
          {units.map((unit, i) => (
            <UnitRow
              key={unit.id}
              unit={unit}
              index={i}
              canRemove={units.length > 3}
              employees={employees}
              onChange={changeUnit}
              onRemove={() =>
                changeSetup((s) => ({ ...s, units: s.units.filter((u) => u.id !== unit.id) }))
              }
            />
          ))}
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={IconPlus}
          onClick={() => changeSetup((s) => ({ ...s, units: [...s.units, makeUnit()] }))}
        >
          إضافة وحدة
        </Button>

        {errors.length > 0 && (
          <Alert tone="error" title="راجع الإعداد قبل التوليد">
            <ul className="b-sched__errors">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        )}

        <CardActions>
          <Button icon={IconRoster} onClick={build}>
            توليد الجدول
          </Button>
        </CardActions>
      </Card>

      {!result ? (
        <EmptyState icon={IconRoster} title="لا يوجد جدول بعد">
          عبّئ الوحدات أعلاه ثم اضغط «توليد الجدول» — تظهر الورقة هنا كما ستُطبع.
        </EmptyState>
      ) : (
        <Card>
          <CardHead
            step="3"
            title={`جدول ${monthLabel}`}
            hint="هذه هي الورقة كما ستُسلَّم: صفحة A4 واحدة."
            aside={
              <span className="b-sched__ok">
                <IconCheck size={15} /> {result.total} يومًا
              </span>
            }
          />

          <div className="b-sched__load">
            {result.load.map((u) => (
              <div className="b-sched__loadItem" key={u.id}>
                <span className="b-sched__loadName">{u.label}</span>
                <span className="b-sched__loadValue num">{u.shifts}</span>
                <span className="b-sched__loadUnit">نوبة</span>
              </div>
            ))}
          </div>

          <OfficialSheet
            ref={sheetRef}
            title={title}
            office={info.officeName}
            supervisor={info.supervisor.trim()}
            columns={COLUMNS}
            rows={result.rows}
          />

          <SheetDownloads
            sheetRef={sheetRef}
            filename={`جدول_دوام_${MONTHS_AR[month]}_${year}`}
            info={info}
            toExcel={toExcel}
          />
        </Card>
      )}
    </div>
  );

  return (
    <>
      <PageHeader
        code={tool.code}
        title={tool.name}
        description="الدورة ثلاثية: صباحي ← مسائي ← راحة. حدّد اليوم الأول فقط، والباقي يُحسب."
      />

      <Tabs
        activeTab={activeTab}
        onTabChange={setActiveTab}
        tabs={[
          { id: "schedule", label: "إنشاء جدول", content: scheduleContent },
          {
            id: "employees",
            label: "إدارة الموظفين",
            content: (
              <EmployeeManager
                employees={employees}
                onAdd={addEmployee}
                onUpdate={updateEmployee}
                onRemove={removeEmployee}
              />
            ),
          },
          {
            id: "offices",
            label: "إدارة المكاتب",
            content: (
              <OfficeManager
                offices={offices}
                onAdd={addOffice}
                onUpdate={updateOffice}
                onRemove={confirmRemoveOffice}
              />
            ),
          },
        ]}
      />
    </>
  );
}
