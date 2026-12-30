import { useRef, useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import { Field, FieldRow, Select, TextInput } from "../../components/ui/Field";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import FileDrop from "../../components/ui/FileDrop";
import EmptyState from "../../components/ui/EmptyState";
import OfficialSheet from "../../components/ui/OfficialSheet";
import { IconDownload, IconLedger, IconUpload } from "../../components/ui/Icons";
import { codeKey, parseReportFiles, reportKey, reportWarnings } from "../../lib/parsers";
import { downloadBlob } from "../../lib/download";
import { useStored } from "../../lib/storage";
import { getTool } from "../../data/tools";
import { parseArchive } from "../close/closeEngine";
import SheetDownloads from "../shared/SheetDownloads";
import SheetInfoFields from "../shared/SheetInfoFields";
import { useSheetInfo } from "../shared/useSheetInfo";
import AnnualTable from "./AnnualTable";
import LedgerSync from "./LedgerSync";
import { readAnnualTemplate } from "./annualEngine";
import {
  ANNUAL_COLUMNS,
  annualFilename,
  annualSheet,
  annualTitle,
  exportAnnualExcel,
} from "./annualSheet";
import {
  addPerson,
  editCell,
  partsFromArchive,
  partsFromTemplate,
  readLedgerBackup,
  removePerson,
  renamePerson,
  templateYear,
  toLedgerBackup,
  yearTable,
} from "./ledger";
import { parseAgencyStore, removeAgency, yearMatches } from "./agencyStore";
import StoredReports from "./StoredReports";
import { removeFromStore } from "./reportStore";
import YearMatch from "./YearMatch";
import { useAgencyStore, useLedger, useLedgerSync, useReportStore } from "./useLedger";
import "./AnnualPage.css";

const tool = getTool("annual");
const THIS_YEAR = new Date().getFullYear();

function AddPerson({ onAdd, taken }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const exists = taken.has(codeKey(code));

  return (
    <form
      className="b-annual__person"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd({ code: code.trim(), name: name.trim() });
        setCode("");
        setName("");
      }}
    >
      <Field label="Sine Code" error={exists ? "هذا الكود موجود في الجدول" : null}>
        {(id) => (
          <TextInput id={id} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} />
        )}
      </Field>
      <Field label="اسم الموظف">
        {(id) => <TextInput id={id} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Button type="submit" variant="secondary" disabled={!codeKey(code) || exists}>
        إضافة موظف
      </Button>
    </form>
  );
}

export default function AnnualPage() {
  const { ledger, update } = useLedger();
  const sync = useLedgerSync();
  const store = useReportStore();
  const agencyStore = useAgencyStore();
  const [archive] = useStored("month_archive", parseArchive);
  const info = useSheetInfo();
  const sheetRef = useRef(null);
  const restoreRef = useRef(null);

  const [year, setYear] = useState(THIS_YEAR);
  const [reportFiles, setReportFiles] = useState([]);
  const [excelFiles, setExcelFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [message, setMessage] = useState(null);

  const years = [...new Set([THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, year, ...Object.keys(ledger.years).map(Number)])]
    .sort((a, b) => b - a);
  const table = yearTable(ledger, year);
  const sheet = annualSheet(table);
  const nameOf = (code) => table.rows.find((r) => codeKey(r.code) === codeKey(code))?.name;
  const closedMonths = partsFromArchive(archive, ledger);
  const pendingHere = ledger.pending.filter((p) => p.year === year);

  const reset = () => {
    setProblems([]);
    setWarnings([]);
    setMessage(null);
    sync.clear();
  };

  const edit = (fn) => {
    const saved = update(fn);
    setMessage(
      saved
        ? null
        : { tone: "error", text: "المتصفح رفض التخزين، فستضيع التعديلات عند إغلاق الصفحة. نزّل ملف Excel الآن." },
    );
  };

  const readReports = async () => {
    setBusy(true);
    reset();
    const { reports, failed, agency } = await parseReportFiles(reportFiles);
    const unsaved = agency && agencyStore.add(agency);
    setProblems(failed);
    setWarnings([...reportWarnings(reports), ...(agency?.warnings ?? []), ...(unsaved ? [unsaved] : [])]);
    if (reports.length) sync.addReports(reports);
    const keys = reports.length ? reports.flatMap((r) => r.days.map((d) => d.key)) : agency ? [agency.to] : [];
    const latest = Math.max(...keys.map((key) => Math.floor(key / 10000)));
    if (Number.isFinite(latest)) setYear(latest);
    setReportFiles([]);
    setBusy(false);
  };

  const readExcel = async () => {
    setBusy(true);
    reset();
    try {
      const template = await readAnnualTemplate(excelFiles[0]);
      const target = templateYear(template) ?? year;
      const { people, ...parts } = partsFromTemplate(template, target, excelFiles[0].name);
      sync.addParts(parts, { [target]: people });
      setYear(target);
      setExcelFiles([]);
    } catch (err) {
      setProblems([err.message]);
    }
    setBusy(false);
  };

  const remove = (row) => {
    if (!window.confirm(`حذف ${row.name} وكل مبيعاته من سنة ${year}؟ لا يمكن التراجع إلا من نسخة احتياطية.`)) return;
    edit((l) => removePerson(l, year, row.code));
  };

  const removeReport = (report) => {
    if (!window.confirm(`حذف التقرير ${report.file}؟ قيمه تبقى في الجدول السنوي.`)) return;
    store.update((current) => removeFromStore(current, [reportKey(report)]));
  };

  const removeMonthAgency = (ym, label) => {
    if (!window.confirm(`حذف أرقام الشامل لشهر ${label}؟ الجدول نفسه لا يتغيّر، ويمكنك رفع الشامل من جديد.`)) return;
    agencyStore.update((current) => removeAgency(current, ym));
  };

  const restore = async (e) => {
    const [file] = e.target.files;
    e.target.value = "";
    if (!file) return;
    try {
      const { ledger: backup, reports, agency } = readLedgerBackup(await file.text());
      const hasData = Object.keys(ledger.years).length > 0 || store.reports.length > 0;
      if (hasData && !window.confirm("النسخة الاحتياطية ستحلّ محل السجل السنوي والتقارير المحفوظة الآن كلها. متابعة؟")) return;
      reset();
      const stored = store.update(() => reports);
      // النسخ القديمة بلا أرقام الشامل، فيبقى المحفوظ منها كما هو.
      if (agency) agencyStore.update(() => parseAgencyStore(JSON.stringify(agency)));
      edit(() => backup);
      if (!stored) setMessage({ tone: "error", text: "استُرجع الجدول، ولم تُحفظ التقارير: مساحة المتصفح ممتلئة أو محظورة." });
    } catch (err) {
      setMessage({ tone: "error", text: err.message });
    }
  };

  return (
    <>
      <PageHeader
        code={tool.code}
        title={tool.name}
        description="مبيعات كل موظف في كل شهر ونسبته من المجموع. تُجمع تلقائيًا من كل تقرير ترفعه هنا أو في «إقفال الشهر» أو «التقرير الأسبوعي»."
      />

      <Card>
        <CardHead
          step="1"
          title="إضافة المبيعات"
          hint="ارفع تقرير يوم أو شهر أو عدة أشهر، ومعه التقرير الشامل إن أردت المطابقة. الموظف والتاريخ يُعرفان من التقرير نفسه."
        />
        <div className="b-annual__files">
          <div>
            <FileDrop
              label="تقارير Videcom (PDF)"
              multiple
              files={reportFiles}
              onChange={setReportFiles}
              disabled={busy}
            />
            <CardActions>
              <Button icon={IconLedger} loading={busy} disabled={!reportFiles.length} onClick={readReports}>
                إضافة إلى السجل
              </Button>
            </CardActions>
          </div>
          <div>
            <FileDrop
              label="ملف سنوي سابق أو معدّل (Excel) — اختياري"
              accept=".xlsx,.xls"
              files={excelFiles}
              onChange={setExcelFiles}
              disabled={busy}
            />
            <CardActions>
              <Button
                variant="secondary"
                icon={IconUpload}
                loading={busy}
                disabled={!excelFiles.length}
                onClick={readExcel}
              >
                استيراد إلى سنة {year}
              </Button>
            </CardActions>
            <p className="b-annual__legend">إن كانت السنة مكتوبة فوق الجدول في الملف، تُستعمل بدل المختارة.</p>
          </div>
        </div>

        {problems.length > 0 && (
          <Alert tone="error" title="ملفات لم تُقرأ">
            <ul className="b-annual__list">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Alert>
        )}
        {warnings.length > 0 && (
          <Alert tone="warn" title="راجع قبل الاعتماد">
            <ul className="b-annual__list">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Alert>
        )}
        {closedMonths.length > 0 && (
          <Alert tone="info" title="أشهر أقفلتها من قبل وليست في السجل السنوي">
            {[...new Set(closedMonths.map((p) => p.file))].join("، ")}
            <br />
            <Button variant="secondary" size="sm" onClick={() => sync.addParts({ parts: closedMonths })}>
              أضفها إلى السجل
            </Button>
          </Alert>
        )}
      </Card>

      <LedgerSync sync={sync} />

      <Card>
        <CardHead
          step="2"
          title={`جدول ${year}`}
          hint="اضغط على أي خلية لتعديلها، ثم Enter. مسح الخلية يعيدها إلى مجموع التقارير إن وُجدت."
          aside={
            <Field label="السنة">
              {(id) => (
                <Select
                  id={id}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  options={years.map((y) => ({ value: y, label: y }))}
                />
              )}
            </Field>
          }
        />

        {table.rows.length ? (
          <>
            <AnnualTable
              table={table}
              waiting={(code, month) =>
                pendingHere.some((p) => p.month === month && codeKey(p.code) === codeKey(code))
              }
              onEdit={(code, month, amount) => edit((l) => editCell(l, { year, code, month }, amount))}
              onRename={(code, name) => edit((l) => renamePerson(l, year, code, name))}
              onRemove={remove}
            />
            <p className="b-annual__legend">
              <i className="b-annual__key is-manual" /> مكتوبة يدويًا{" "}
              <i className="b-annual__key is-waiting" /> فيها تضارب ينتظر قرارك
            </p>
          </>
        ) : (
          <EmptyState icon={IconLedger} title={`لا توجد مبيعات محفوظة لسنة ${year}`}>
            ارفع تقارير الموظفين أو استورد الملف السنوي الحالي، أو أضف موظفًا واكتب القيم بيدك.
          </EmptyState>
        )}

        <AddPerson
          taken={new Set(table.rows.map((r) => codeKey(r.code)))}
          onAdd={(person) => edit((l) => addPerson(l, year, person))}
        />

        <CardActions>
          <Button
            variant="secondary"
            size="sm"
            icon={IconDownload}
            disabled={!Object.keys(ledger.years).length}
            onClick={() =>
              downloadBlob(
                "السجل_السنوي_نسخة_احتياطية.json",
                new Blob([toLedgerBackup(ledger, store.reports, agencyStore.agency)], { type: "application/json" }),
              )
            }
          >
            نسخة احتياطية
          </Button>
          <Button variant="secondary" size="sm" icon={IconUpload} onClick={() => restoreRef.current.click()}>
            استرجاع نسخة
          </Button>
          <input ref={restoreRef} type="file" accept=".json,application/json" hidden onChange={restore} />
        </CardActions>
        <p className="b-annual__legend">
          السجل محفوظ في هذا المتصفح على هذا الجهاز فقط، ومسح بيانات المتصفح يحذفه.
        </p>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
      </Card>

      <YearMatch
        year={year}
        months={yearMatches(agencyStore.agency, table, year)}
        nameOf={nameOf}
        onRemove={removeMonthAgency}
      />

      {table.rows.length > 0 && (
        <Card>
          <CardHead
            step="3"
            title="التقرير السنوي للتسليم"
            hint="صفحة A4 واحدة بالعرض. ملف Excel قابل للتعديل، وإجمالياته ونسبه معادلات تتغيّر مع القيم."
          />
          {pendingHere.length > 0 && (
            <Alert tone="warn" title={`في سنة ${year} قيم متضاربة لم تُحسم: ${pendingHere.length}`}>
              الورقة تعرض القيمة المحفوظة قبل التضارب. احسمها أعلاه قبل التسليم.
            </Alert>
          )}
          <div className="b-annual__info">
            <FieldRow>
              <SheetInfoFields info={info} />
            </FieldRow>
          </div>
          <OfficialSheet
            ref={sheetRef}
            wide
            title={annualTitle(year)}
            office={info.officeName}
            supervisor={info.supervisor.trim()}
            columns={ANNUAL_COLUMNS}
            rows={sheet.rows}
            footer={sheet.footer}
          />
          <SheetDownloads
            sheetRef={sheetRef}
            filename={annualFilename(year)}
            info={info}
            landscape
            toExcel={() =>
              exportAnnualExcel({
                table,
                year,
                office: info.officeName,
                supervisor: info.supervisor.trim(),
              })
            }
          />
        </Card>
      )}

      <StoredReports
        reports={store.reports}
        year={year}
        nameOf={nameOf}
        onRemove={removeReport}
      />
    </>
  );
}
