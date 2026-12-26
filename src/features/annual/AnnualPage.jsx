import { useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import { Field, Select } from "../../components/ui/Field";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import FileDrop from "../../components/ui/FileDrop";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { IconLedger, IconDownload } from "../../components/ui/Icons";
import { parseAgentFopFile, reportWarnings } from "../../lib/parsers";
import {
  readAnnualTemplate,
  applyMonthTotals,
  buildEntries,
  downloadUpdatedTemplate,
} from "./annualEngine";
import { MONTHS_AR, percent, money } from "../../lib/format";
import { getTool } from "../../data/tools";
import "./AnnualPage.css";

const tool = getTool("annual");

export default function AnnualPage() {
  const [templateFiles, setTemplateFiles] = useState([]);
  const [template, setTemplate] = useState(null);
  const [templateError, setTemplateError] = useState(null);

  const [month, setMonth] = useState(new Date().getMonth());
  const [reportFiles, setReportFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [problems, setProblems] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [exportError, setExportError] = useState(null);

  // أي تغيير في المدخلات يلغي المعاينة، حتى لا يُنزَّل ملف شهر باسم شهر آخر.
  const reset = () => {
    setOutcome(null);
    setProblems([]);
    setWarnings([]);
    setExportError(null);
  };

  const loadTemplate = async (list) => {
    setTemplateFiles(list);
    setTemplate(null);
    setTemplateError(null);
    reset();
    if (!list.length) return;
    try {
      setTemplate(await readAnnualTemplate(list[0]));
    } catch (err) {
      setTemplateError(err.message);
    }
  };

  const run = async () => {
    setBusy(true);
    reset();

    const parsed = [];
    const failed = [];

    for (const file of reportFiles) {
      try {
        parsed.push(await parseAgentFopFile(file));
      } catch (err) {
        failed.push(err.message);
      }
    }

    const { entries, problems: rejected, notes } = buildEntries(parsed);
    const wrongMonth = parsed
      .filter((r) => r.days.some((d) => Math.floor(d.key / 100) % 100 !== month + 1))
      .map((r) => `${r.file}: فيه مبيعات خارج شهر ${MONTHS_AR[month]} (المدى: ${r.range ?? "غير معروف"}).`);

    if (entries.length) {
      setOutcome(applyMonthTotals({ template, monthIndex: month, entries }));
    }
    setProblems([...failed, ...rejected]);
    setWarnings([...wrongMonth, ...notes, ...reportWarnings(parsed)]);
    setBusy(false);
  };

  const download = () => {
    setExportError(null);
    try {
      downloadUpdatedTemplate({
        template,
        updates: outcome.updates,
        filename: `ALL_SALES_محدّث_${MONTHS_AR[month]}`,
      });
    } catch (err) {
      setExportError(err.message);
    }
  };

  return (
    <>
      <PageHeader
        code={tool.code}
        title={tool.name}
        description="يُقرأ Sine Code من كل تقرير Videcom ويُطابق بصفوف القالب — لا إدخال يدوي للأكواد."
      />

      <Card>
        <CardHead step="1" title="قالب التتبّع السنوي" hint="ملف Excel يحتوي Sine Code وأعمدة الأشهر JAN…DEC." />
        <FileDrop
          label="ملف التتبّع (xlsx)"
          accept=".xlsx,.xls"
          files={templateFiles}
          onChange={loadTemplate}
          disabled={busy}
        />
        {templateError && <Alert tone="error" title="القالب غير مقروء">{templateError}</Alert>}
        {template && (
          <Alert tone="ok" title={`تم التعرّف على ${template.employees.length} موظفًا`}>
            {template.employees.map((e) => e.name).join(" · ")}
          </Alert>
        )}
        {template?.missingCode.length > 0 && (
          <Alert tone="warn" title="صفوف بلا Sine Code لن تدخل في الحساب">
            {template.missingCode.join(" · ")}
          </Alert>
        )}
      </Card>

      <Card>
        <CardHead step="2" title="الشهر وتقارير الموظفين" hint="يُكتب إجمالي كل موظف في عمود الشهر المختار فقط، وتبقى بقية الأشهر كما هي." />
        <div className="b-annual__grid">
          <Field label="الشهر المستهدف">
            {(id) => (
              <Select
                id={id}
                value={month}
                disabled={!template || busy}
                onChange={(e) => {
                  setMonth(Number(e.target.value));
                  reset();
                }}
                options={MONTHS_AR.map((m, i) => ({ value: i, label: m }))}
              />
            )}
          </Field>
        </div>

        <FileDrop
          label="تقارير Videcom (PDF)"
          multiple
          files={reportFiles}
          onChange={(list) => {
            setReportFiles(list);
            reset();
          }}
          disabled={!template || busy}
        />

        <CardActions>
          <Button
            icon={IconLedger}
            loading={busy}
            disabled={!template || !reportFiles.length}
            onClick={run}
          >
            تحديث عمود {MONTHS_AR[month]}
          </Button>
        </CardActions>

        {problems.length > 0 && (
          <Alert tone="error" title="تقارير لم تُحتسب">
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
      </Card>

      {!outcome ? (
        <EmptyState icon={IconLedger} title="القالب لم يُحدَّث بعد">
          ارفع القالب وتقارير الموظفين، ثم اختر الشهر — تظهر المعاينة هنا قبل التنزيل.
        </EmptyState>
      ) : (
        <Card>
          <CardHead
            title={`معاينة بعد تحديث ${MONTHS_AR[month]}`}
            hint={`إجمالي المركز بعد التحديث: ${money(outcome.grand)}`}
          />

          {outcome.unmatched.length > 0 && (
            <Alert tone="warn" title="أكواد لم تُطابق أي صف في القالب">
              {outcome.unmatched.map((u) => `${u.code} (${u.file})`).join(" · ")}
            </Alert>
          )}

          <DataTable
            columns={[
              { id: "name", header: "الموظف" },
              { id: "code", header: "Sine Code", kind: "raw" },
              { id: "month", header: MONTHS_AR[month], kind: "money", strong: true },
              { id: "total", header: "الإجمالي السنوي", kind: "money" },
              { id: "share", header: "النسبة", kind: "raw" },
            ]}
            rows={outcome.preview.map((p) => ({
              name: p.name,
              code: <span className="num">{p.code}</span>,
              month: p.month,
              total: p.total,
              share: <span className="num">{percent(p.share)}</span>,
              __highlight: p.updated,
            }))}
            rowKey={(r, i) => i}
          />

          <p className="b-annual__legend">الصفوف المميّزة بخط ماجنتا هي التي حُدّثت في هذه العملية.</p>

          <CardActions>
            <Button icon={IconDownload} onClick={download}>
              تنزيل القالب المحدّث
            </Button>
          </CardActions>

          {exportError && (
            <Alert tone="error" title="لم يكتمل التصدير">
              {exportError}
            </Alert>
          )}
        </Card>
      )}
    </>
  );
}
