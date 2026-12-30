import { useMemo, useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import FileDrop from "../../components/ui/FileDrop";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import StatStrip from "../../components/ui/StatStrip";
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
import { useAgencyStore, useLedgerSync, useManagerSign } from "../annual/useLedger";
import ReconcileCard from "../sales/ReconcileCard";
import SalesSheetCard from "../sales/SalesSheetCard";
import { useSheetInfo } from "../shared/useSheetInfo";
import ArchiveCard from "./ArchiveCard";
import { archiveList, change, compareMonth, parseArchive, reviewMonth, toRecord } from "./closeEngine";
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

  const reset = () => {
    sync.clear();
    setChecked(null);
    setAccepted(false);
    setMessage(null);
    setTemplateError(null);
  };

  const run = async () => {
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

    const { reports, failed, agency, txnsOf } = await parseReportFiles(reportFiles);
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
    sync.addReports(reports);
    setBusy(false);
  };

  // ساين المدير قد يُحدَّد بعد الفحص، فتُعاد المراجعة به دون قراءة الملفات من جديد.
  const review = useMemo(
    () => checked && reviewMonth({ ...checked, managerSign: sign }),
    [checked, sign],
  );
  const template = checked?.template;
  const month = review?.month;
  const blocked = Boolean(review?.blockers.length);
  const needsConsent = Boolean(review?.warnings.length);
  const ready = review && !blocked && (!needsConsent || accepted);
  const saved = month && archive[month.key];
  const comparison = ready ? compareMonth({ review, archive, template }) : null;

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
            text: "حُفظت الأرقام في هذا المتصفح. نزّل نسخة احتياطية من الأرشيف أدناه.",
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
        description="ارفع ملفات الشهر مرة واحدة: يفحصها التطبيق، ثم يجهّز تقرير المبيعات والملف السنوي ويحفظ أرقام الشهر للمقارنة."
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
          <Button icon={IconCheck} loading={busy} disabled={!reportFiles.length} onClick={run}>
            {busy ? "جارٍ الفحص" : "فحص الملفات"}
          </Button>
        </CardActions>
      </Card>

      {!review && (
        <EmptyState icon={IconClose} title="لم تُفحص ملفات بعد">
          بعد الفحص تظهر هنا قائمة الموظفين: من وصل تقريره، ومن ينقصه، وأي مجموع لا يطابق.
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
                { id: "status", header: "الحالة", kind: "raw" },
                { id: "total", header: "المبيعات", kind: "raw" },
              ]}
              rows={review.checklist.map((c) => ({
                name: c.name,
                code: <span className="num">{c.code}</span>,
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

      {ready && (
        <>
          <SalesSheetCard report={review.report} agents={review.agents} step="3" />

          <Card>
            <CardHead
              step="4"
              title="المقارنة والإقفال"
              hint="الإقفال يحفظ أرقام الشهر في هذا المتصفح، ولا يرفع شيئًا."
            />

            <StatStrip
              items={[
                { id: "now", label: month.label, value: review.total },
                comparison.previous && {
                  id: "prev",
                  label: comparison.previous.label,
                  value: comparison.previous.total,
                  hint: <Since now={review.total} before={comparison.previous.total} />,
                },
                comparison.lastYear && {
                  id: "year",
                  label: comparison.lastYear.label,
                  value: comparison.lastYear.total,
                  hint: <Since now={review.total} before={comparison.lastYear.total} />,
                },
              ].filter(Boolean)}
            />

            {comparison.previous || comparison.lastYear ? (
              <DataTable
                columns={[
                  { id: "name", header: "الموظف" },
                  { id: "now", header: month.label, kind: "money", strong: true },
                  ...["previous", "lastYear"].flatMap((id) =>
                    comparison[id]
                      ? [
                          { id, header: comparison[id].label, kind: "money" },
                          { id: `${id}Change`, header: "التغيّر", kind: "raw" },
                        ]
                      : [],
                  ),
                ]}
                rows={comparison.rows.map((r) => ({
                  ...r,
                  previousChange: <Change now={r.now} before={r.previous} />,
                  lastYearChange: <Change now={r.now} before={r.lastYear} />,
                }))}
                rowKey={(r) => r.code}
              />
            ) : (
              <p className="b-close__note">
                لا يوجد شهر سابق للمقارنة بعد. تظهر المقارنة تلقائيًا بعد إقفال الشهر القادم، أو
                بإضافة الملف السنوي أعلاه.
              </p>
            )}

            {saved && !message && (
              <Alert tone="info" title={`${month.label} مقفل من قبل`}>
                إجماليه المحفوظ {money(saved.total)}. الإقفال من جديد يستبدله بـ {money(review.total)}.
              </Alert>
            )}

            {!review.match && (
              <Alert tone="info" title="لم يُرفع التقرير الشامل لهذا الشهر">
                يمكنك الإقفال الآن، ويظهر الشهر بعلامة «لم يُراجع مع الشامل» حتى ترفعه في أي أداة.
              </Alert>
            )}

            <CardActions>
              <Button icon={IconClose} onClick={close}>
                {saved ? `تحديث إقفال ${month.label}` : `إقفال ${month.label}`}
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

      <ArchiveCard archive={archive} agency={agencyStore.agency} onSave={saveArchive} />
    </>
  );
}
