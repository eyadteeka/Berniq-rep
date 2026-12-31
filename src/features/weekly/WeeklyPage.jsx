import { useRef, useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardActions, CardHead } from "../../components/ui/Card";
import Alert from "../../components/ui/Alert";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { Field, FieldRow, Select, TextInput } from "../../components/ui/Field";
import FileDrop from "../../components/ui/FileDrop";
import { IconChart, IconWeek } from "../../components/ui/Icons";
import { getTool } from "../../data/tools";
import { money, toNumber } from "../../lib/format";
import { codeKey, dropDuplicateReports, parseReportFiles, reportWarnings } from "../../lib/parsers";
import LedgerSync from "../annual/LedgerSync";
import { useAgencyStore, useLedgerSync, useManagerSign } from "../annual/useLedger";
import ReconcileCard from "../sales/ReconcileCard";
import "../sales/sales.css";
import SheetDownloads from "../shared/SheetDownloads";
import SheetInfoFields from "../shared/SheetInfoFields";
import { useSheetInfo } from "../shared/useSheetInfo";
import WeeklySheet from "./WeeklySheet";
import { buildWeek, fullWeeks, previousWeek, reviewWeek, showDay } from "./weeklyEngine";
import { exportWeeklyExcel, weekFilename } from "./weeklySheet";

const tool = getTool("weekly");
const countries = new Intl.DisplayNames(["ar"], { type: "region" });
const isAmount = (text) => /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text.trim());

/** أسماء الموظفين كما كُتبت في السجل السنوي، الأحدث يغلب. */
function namesFrom(ledger) {
  const people = Object.keys(ledger.years).sort().flatMap((year) => ledger.years[year].people);
  return Object.fromEntries(people.filter((p) => p.name).map((p) => [codeKey(p.code), p.name]));
}

/** ملاحظات تقارير الموظفين التي تخص الأسبوع المختار. */
function fileWarnings({ reports, duplicates }, week) {
  const out = duplicates.map((d) => `${d.file}: نسخة مكرّرة من تقرير آخر، فلم تُحسب.`);
  const own = reports.map((r) => ({
    ...r,
    unresolvedRefunds: r.unresolvedRefunds.filter((u) => u.key >= week.from && u.key <= week.to),
  }));
  return [...out, ...reportWarnings(own)];
}

const List = ({ items }) => (
  <ul className="b-sales__list">
    {items.map((item) => <li key={item}>{item}</li>)}
  </ul>
);

export default function WeeklyPage() {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState([]);
  const [data, setData] = useState(null);
  const sync = useLedgerSync();
  const agencyStore = useAgencyStore();

  const reset = () => {
    sync.clear();
    setProblems([]);
    setData(null);
  };

  const run = async () => {
    setBusy(true);
    reset();
    const { reports, failed, agency, txnsOf } = await parseReportFiles(files);
    const { unique, duplicates } = dropDuplicateReports(reports);
    const weeks = agency ? fullWeeks(agency.from, agency.to) : [];

    if (!agency) failed.push("ارفع التقرير الشامل أيضًا: منه عدد الرحلات والإيرادات والترجيع.");
    else if (!weeks.length) {
      failed.push(`التقرير الشامل من ${showDay(agency.from)} إلى ${showDay(agency.to)}، ولا يغطي أسبوعًا كاملًا من الخميس إلى الأربعاء.`);
    }
    if (!unique.length) failed.push("ارفع تقارير الموظفين أيضًا: منها جدول الكاش و«وابس».");

    if (agency) {
      const unsaved = agencyStore.add(agency);
      if (unsaved) failed.push(unsaved);
    }
    if (unique.length) sync.addReports(unique);
    if (weeks.length && unique.length) setData({ agency, reports: unique, duplicates, txnsOf, weeks });
    setProblems(failed);
    setBusy(false);
  };

  return (
    <>
      <PageHeader
        code={tool.code}
        title={tool.name}
        description="ارفع تقارير الموظفين مع التقرير الشامل، واختر الأسبوع. يجوز أن تغطي الملفات الشهر كله، فيُؤخذ منها الأسبوع المختار فقط."
      />

      <Card>
        <CardHead
          step="1"
          title="تقارير الأسبوع"
          hint="تقرير Sales Report by Agent + FOP لكل موظف، ومعها التقرير الشامل (Agency Sales & Commission Report)."
        />
        <FileDrop
          label="تقارير Videcom ‏(PDF)"
          multiple
          files={files}
          onChange={(list) => {
            setFiles(list);
            reset();
          }}
          disabled={busy}
        />
        <CardActions>
          <Button icon={IconWeek} loading={busy} disabled={!files.length} onClick={run}>
            {busy ? "جارٍ القراءة" : "إعداد التقرير"}
          </Button>
        </CardActions>
        {problems.length > 0 && (
          <Alert tone="error" title="راجع الملفات">
            <List items={problems} />
          </Alert>
        )}
      </Card>

      <LedgerSync sync={sync} />

      {data ? (
        <WeekReport data={data} ledger={sync.ledger} store={agencyStore.agency} />
      ) : (
        <EmptyState icon={IconChart} title="لم يُجهَّز أي أسبوع بعد">
          ارفع الملفات أعلاه لتظهر ورقة الأسبوع هنا.
        </EmptyState>
      )}
    </>
  );
}

function WeekReport({ data, ledger, store }) {
  const info = useSheetInfo();
  const { sign, isManager, setSign } = useManagerSign();
  const sheetRef = useRef(null);
  const [picked, setPicked] = useState(data.weeks[0].from);
  const [typed, setTyped] = useState({});
  // نص الملاحظات التي أُقرّ بها: أي تغيير فيها أو في الأسبوع يطلب إقرارًا جديدًا.
  const [accepted, setAccepted] = useState("");

  const week = data.weeks.find((w) => w.from === picked);
  const report = buildWeek({ ...data, week, names: namesFrom(ledger) });
  const review = reviewWeek({ report, reports: data.reports, managerSign: sign });
  const warnings = [...report.warnings, ...review.warnings, ...fileWarnings(data, week)];
  const noted = JSON.stringify([week.from, warnings]);
  const blocked = review.blockers.length > 0;
  const ready = !blocked && (!warnings.length || accepted === noted);

  // ما يكتبه المستخدم يعلو على المحفوظ، ومسحه يعيد المحفوظ.
  const saved = previousWeek(store, week.from, report.people, isManager);
  const stored = saved?.total ?? null;
  const text = typed[week.from] ?? "";
  const wrong = text.trim() !== "" && !isAmount(text);
  const previous = text.trim() === "" || wrong ? stored : toNumber(text);

  const office = info.officeName;
  const supervisor = info.supervisor.trim();

  return (
    <>
      {blocked && (
        <Alert tone="error" title="لا تُنزَّل ورقة هذا الأسبوع قبل معالجة هذه النقاط">
          <List items={review.blockers} />
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert tone="warn" title="راجع قبل الاعتماد">
          <List items={warnings} />
        </Alert>
      )}

      <ReconcileCard match={report.match} />

      <Card>
        <CardHead step="2" title="ورقة الأسبوع للتسليم" hint={ready ? "هذه هي الورقة كما ستُسلَّم: صفحة A4 واحدة." : "معاينة للاطلاع فقط. يظهر زر التنزيل بعد معالجة الملاحظات أعلاه."} />
        <div className="b-sales__info">
          <FieldRow>
            <Field label="الأسبوع">
              {(id) => (
                <Select
                  id={id}
                  value={week.from}
                  onChange={(e) => setPicked(Number(e.target.value))}
                  options={data.weeks.map((w) => ({ value: w.from, label: `${showDay(w.from)} إلى ${showDay(w.to)}` }))}
                />
              )}
            </Field>
            <Field
              label="مجموع الأسبوع الماضي"
              error={wrong ? "اكتب رقمًا مثل 1,234.50" : undefined}
              hint={stored === null ? "الشامل المحفوظ لا يغطيه، فاكتبه من تقرير الأسبوع الماضي." : "محسوب من الشامل المحفوظ، بلا ساين المدير."}
            >
              {(id) => (
                <TextInput
                  id={id}
                  dir="ltr"
                  inputMode="decimal"
                  value={text}
                  placeholder={stored === null ? "" : money(stored)}
                  onChange={(e) => setTyped({ ...typed, [week.from]: e.target.value })}
                />
              )}
            </Field>
            <SheetInfoFields info={info} />
          </FieldRow>
        </div>
        {saved?.strangers.length > 0 && previous === stored && (
          <Alert tone="warn" title="راجع مجموع الأسبوع الماضي">
            يشمل ساينات ليس لها تقرير هذا الأسبوع. إن كان أحدها ساين مدير المحطة فحدّده ليخرج من المجموع، أو اكتب الرقم بنفسك.
            <div className="b-sales__sign">
              {saved.strangers.map((code) => (
                <Button key={code} variant="secondary" size="sm" onClick={() => setSign(code)}>
                  <bdi>{code}</bdi> ساين مدير المحطة
                </Button>
              ))}
            </div>
          </Alert>
        )}
        {previous === null && (
          <Alert tone="warn" title="المقارنة ناقصة">
            مجموع الأسبوع الماضي غير معروف، فتظهر المقارنة في الورقة بعلامة «—» حتى تكتبه.
          </Alert>
        )}
        <WeeklySheet ref={sheetRef} report={report} previous={previous} office={office} supervisor={supervisor} />
        {!blocked && warnings.length > 0 && (
          <label className="b-sales__consent">
            <input
              type="checkbox"
              checked={accepted === noted}
              onChange={(e) => setAccepted(e.target.checked ? noted : "")}
            />
            راجعت الملاحظات أعلاه وأريد تسليم الورقة بهذه الأرقام.
          </label>
        )}
        {ready && (
          <SheetDownloads
            sheetRef={sheetRef}
            filename={weekFilename(report)}
            info={info}
            toExcel={() => exportWeeklyExcel({ report, previous, office, supervisor })}
          />
        )}
      </Card>

      <Card>
        <CardHead title="المطارات في هذا الأسبوع" hint="من مرجع المطارات في التطبيق. التذكرة التي فيها مطار واحد خارج ليبيا دولية بكل رحلاتها." />
        <DataTable
          columns={[
            { id: "code", header: "الرمز", kind: "raw" },
            { id: "name", header: "المطار" },
            { id: "country", header: "الدولة" },
            { id: "flights", header: "رحلات منه أو إليه" },
          ]}
          rows={report.airports.map((a) => ({
            code: <span className="num">{a.code}</span>,
            name: a.name ? <bdi>{a.name}</bdi> : "غير موجود في المرجع",
            country: a.country ? countries.of(a.country) : "—",
            flights: a.flights,
          }))}
          rowKey={(_, i) => i}
        />
      </Card>
    </>
  );
}
