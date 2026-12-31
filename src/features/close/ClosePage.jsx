import { useMemo, useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import FileDrop from "../../components/ui/FileDrop";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { Field, Select } from "../../components/ui/Field";
import { IconCheck, IconClose, IconDownload } from "../../components/ui/Icons";
import { parseReportFiles } from "../../lib/parsers";
import { MONTHS_AR, money } from "../../lib/format";
import { useStored } from "../../lib/storage";
import { getTool } from "../../data/tools";
import {
  applyMonthTotals,
  downloadUpdatedTemplate,
  readAnnualTemplate,
} from "../annual/annualEngine";
import LedgerSync from "../annual/LedgerSync";
import { knownName } from "../annual/ledger";
import { monthReports, storedMonths } from "../annual/reportStore";
import { useAgencyStore, useLedgerSync, useManagerSign, useReportStore } from "../annual/useLedger";
import ReconcileCard from "../sales/ReconcileCard";
import SalesSheetCard from "../sales/SalesSheetCard";
import { useSheetInfo } from "../shared/useSheetInfo";
import ArchiveCard from "./ArchiveCard";
import MonthDetails from "./MonthDetails";
import { archiveList, compareMonth, monthDetail, parseArchive, reviewMonth, toRecord } from "./closeEngine";
import "./ClosePage.css";

const tool = getTool("close");

const STATUS = {
  ok: { label: "سليم", tone: "ok" },
  check: { label: "راجع المجموع", tone: "warn" },
  different: { label: "لا يطابق الشامل", tone: "error" },
  unknown: { label: "ليس في الملف السنوي", tone: "warn" },
  missing: { label: "لم يصل", tone: "error" },
  blocked: { label: "تقارير متضاربة", tone: "error" },
};

function Notes({ items }) {
  return (
    <ul className="b-close__list">
      {items.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}

export default function ClosePage() {
  const [reportFiles, setReportFiles] = useState([]);
  const [templateFiles, setTemplateFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [templateError, setTemplateError] = useState(null);
  // checked: مدخلات reviewMonth — نتيجة آخر فحص، تُلغى مع أي تغيير في الملفات.
  const [checked, setChecked] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState(null);

  const [archive, saveArchive] = useStored("month_archive", parseArchive);
  const info = useSheetInfo();

  const sync = useLedgerSync();
  const agencyStore = useAgencyStore();
  const { sign } = useManagerSign();
  const { reports: saved } = useReportStore();
  const savedMonths = storedMonths(saved);
  const [picked, setPicked] = useState(null);
  const savedMonth = savedMonths.find((m) => m.ym === picked) ?? savedMonths[0];

  const reset = () => {
    sync.clear();
    setChecked(null);
    setAccepted(false);
    setMessage(null);
    setTemplateError(null);
  };

  /** read تعيد تقارير الشهر بشكل parseReportFiles، من الملفات أو من المحفوظ. */
  const run = async (read) => {
    setBusy(true);
    reset();

    let template = null;
    if (templateFiles.length) {
      try {
        template = await readAnnualTemplate(templateFiles[0]);
      } catch (err) {
        setTemplateError(err.message);
        setBusy(false);
        return;
      }
    }

    const { reports, failed, agency, txnsOf } = await read();
    if (agency && !reports.length) failed.push("التقرير الشامل وصل وحده. ارفع معه تقارير الموظفين.");
    const unsaved = agency && reports.length ? agencyStore.add(agency) : null;
    setChecked({
      reports,
      failed,
      agency,
      txnsOf,
      stored: agencyStore.agency,
      template,
      templateFile: templateFiles[0]?.name,
      expected: archiveList(archive)[0]?.agents ?? [],
    });
    if (unsaved && !agency.warnings.length) setMessage({ tone: "error", text: unsaved });
    setBusy(false);
    return reports;
  };

  const checkFiles = async () => {
    const reports = await run(() => parseReportFiles(reportFiles));
    if (reports) sync.addReports(reports);
  };

  const openSaved = () => {
    setReportFiles([]);
    run(() => ({ reports: monthReports(saved, savedMonth.ym), failed: [], agency: null, txnsOf: new Map() }));
  };

  // ساين المدير قد يُحدَّد بعد الفحص، فتُعاد المراجعة به دون قراءة الملفات من جديد.
  const review = useMemo(
    () =>
      checked &&
      reviewMonth({ ...checked, managerSign: sign, knownAs: (code) => knownName(sync.ledger, code) }),
    [checked, sign, sync.ledger],
  );
  const template = checked?.template;
  const month = review?.month;
  const blocked = Boolean(review?.blockers.length);
  const needsConsent = Boolean(review?.warnings.length);
  const ready = review && !blocked && (!needsConsent || accepted);
  const closed = month && archive[month.key];

  // التفاصيل تُعرض قبل الاعتماد أيضًا، إلا إن تداخلت تقارير موظف فتكرّرت مبيعات أيامه.
  const details = useMemo(() => {
    if (!review?.month || review.checklist.some((c) => c.status === "blocked")) return null;
    const comparison = compareMonth({ review, archive, template: checked.template, stored: saved });
    return { comparison, detail: monthDetail({ review, comparison, stored: saved }) };
  }, [review, archive, checked, saved]);

  const downloadAnnual = () => {
    try {
      const { updates } = applyMonthTotals({
        template,
        monthIndex: month.index,
        entries: review.entries,
      });
      downloadUpdatedTemplate({
        template,
        updates,
        filename: `ALL_SALES_محدّث_${MONTHS_AR[month.index]}`,
      });
      setMessage(null);
    } catch (err) {
      setMessage({ tone: "error", title: "لم يكتمل التصدير", text: err.message });
    }
  };

  const close = () => {
    const stored = saveArchive({ ...archive, [month.key]: toRecord(review, info.supervisor.trim()) });
    setMessage(
      stored
        ? {
            tone: "ok",
            title: `أُقفل شهر ${month.label}`,
            text: "حُفظت الأرقام في هذا المتصفح. نزّل نسخة احتياطية من أسفل الصفحة.",
          }
        : {
            tone: "error",
            title: "لم يُحفظ الإقفال",
            text: "المتصفح رفض التخزين. نزّل نسخة احتياطية الآن قبل إغلاق الصفحة.",
          },
    );
  };

  return (
    <>
      <PageHeader
        code={tool.code}
        title={tool.name}
        description="ارفع ملفات الشهر مرة واحدة: يفحصها التطبيق، ويعرض مبيعات كل يوم وكل موظف مقارنةً بالشهر السابق، ثم يجهّز ورقة التسليم والملف السنوي ويحفظ أرقام الشهر."
      />

      <Card>
        <CardHead step="1" title="ملفات الشهر" hint="الشهر يُعرف من التقارير نفسها، فلا تحتاج لاختياره. أضف معها التقرير الشامل لمطابقتها به قبل الإقفال." />
        <div className="b-close__files">
          <FileDrop
            label="تقارير Videcom لكل الموظفين، والشامل (PDF)"
            multiple
            files={reportFiles}
            disabled={busy}
            onChange={(list) => {
              setReportFiles(list);
              reset();
            }}
          />
          <FileDrop
            label="الملف السنوي (Excel) — اختياري"
            accept=".xlsx,.xls"
            files={templateFiles}
            disabled={busy}
            onChange={(list) => {
              setTemplateFiles(list);
              reset();
            }}
          />
        </div>

        {templateError && (
          <Alert tone="error" title="الملف السنوي غير مقروء">
            {templateError}
          </Alert>
        )}

        <CardActions>
          <Button icon={IconCheck} loading={busy} disabled={!reportFiles.length} onClick={checkFiles}>
            {busy ? "جارٍ الفحص" : "فحص الملفات"}
          </Button>
        </CardActions>

        {savedMonths.length > 0 && (
          <div className="b-close__saved">
            <Field label="أو افتح شهرًا سبق رفعه">
              {(id) => (
                <Select
                  id={id}
                  value={savedMonth.ym}
                  onChange={(e) => setPicked(Number(e.target.value))}
                  options={savedMonths.map((m) => ({ value: m.ym, label: m.label }))}
                />
              )}
            </Field>
            <Button variant="secondary" disabled={busy} onClick={openSaved}>
              عرض الشهر المحفوظ
            </Button>
          </div>
        )}
      </Card>

      {!review && (
        <EmptyState icon={IconClose} title="لم تُفحص ملفات بعد">
          بعد الفحص تظهر هنا قائمة الموظفين: من وصل تقريره، ومن ينقصه، وأي مجموع لا يطابق، ثم مبيعات كل يوم وكل موظف.
        </EmptyState>
      )}

      {review && (
        <Card>
          <CardHead
            step="2"
            title={month ? `فحص ${month.label}` : "نتيجة الفحص"}
            hint={`${review.agents.length} تقرير مقروء · مبيعات في ${review.report.salesDays} من ${review.report.rows.length} يومًا`}
          />

          {blocked && (
            <Alert tone="error" title="لا يمكن الإقفال قبل معالجة هذه النقاط">
              <Notes items={review.blockers} />
            </Alert>
          )}
          {needsConsent && (
            <Alert tone="warn" title="راجع قبل الاعتماد">
              <Notes items={review.warnings} />
            </Alert>
          )}
          {!blocked && !needsConsent && (
            <Alert tone="ok" title="كل التقارير سليمة ومجاميعها مطابقة" />
          )}

          <div className="b-close__table">
            <DataTable
              columns={[
                { id: "name", header: "الموظف" },
                { id: "code", header: "Sine Code", kind: "raw" },
                { id: "range", header: "مدى التقرير" },
                { id: "status", header: "الحالة", kind: "raw" },
                { id: "total", header: "المبيعات", kind: "raw" },
              ]}
              rows={review.checklist.map((c) => ({
                name: c.name,
                code: <span className="num">{c.code}</span>,
                range: c.range ? <bdi>{c.range}</bdi> : "—",
                status: (
                  <span className={`b-close__pill is-${STATUS[c.status].tone}`}>
                    {STATUS[c.status].label}
                  </span>
                ),
                total: c.total === null ? "—" : <span className="num">{money(c.total)}</span>,
              }))}
              rowKey={(_, i) => i}
              footer={{
                name: "المجموع",
                code: "",
                range: "",
                status: "",
                total: <span className="num">{money(review.total)}</span>,
              }}
            />
          </div>

          {!blocked && needsConsent && (
            <label className="b-close__consent">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              راجعت الملاحظات أعلاه وأريد المتابعة بهذه الأرقام.
            </label>
          )}
        </Card>
      )}

      {review?.match && <ReconcileCard match={review.match} />}

      <LedgerSync sync={sync} />

      {details && <MonthDetails review={review} {...details} approved={ready} step="3" />}

      {ready && (
        <>
          <SalesSheetCard report={review.report} agents={review.agents} step="4" />

          <Card>
            <CardHead
              step="5"
              title="إقفال الشهر"
              hint="الإقفال يحفظ أرقام الشهر في هذا المتصفح، ولا يرفع شيئًا."
            />

            {closed && !message && (
              <Alert tone="info" title={`${month.label} مقفل من قبل`}>
                إجماليه المحفوظ {money(closed.total)}. الإقفال من جديد يستبدله بـ {money(review.total)}.
              </Alert>
            )}

            {!review.match && (
              <Alert tone="info" title="لم يُرفع التقرير الشامل لهذا الشهر">
                يمكنك الإقفال الآن، ويظهر الشهر بعلامة «لم يُراجع مع الشامل» حتى ترفعه في أي أداة.
              </Alert>
            )}

            <CardActions>
              <Button icon={IconClose} onClick={close}>
                {closed ? `تحديث إقفال ${month.label}` : `إقفال ${month.label}`}
              </Button>
              {template && (
                <Button variant="secondary" icon={IconDownload} onClick={downloadAnnual}>
                  تنزيل الملف السنوي المحدّث
                </Button>
              )}
            </CardActions>

            {message && (
              <Alert tone={message.tone} title={message.title}>
                {message.text}
              </Alert>
            )}
          </Card>
        </>
      )}

      <ArchiveCard archive={archive} agency={agencyStore.agency} ledger={sync.ledger} onSave={saveArchive} />
    </>
  );
}
