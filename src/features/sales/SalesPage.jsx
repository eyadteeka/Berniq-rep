import { useState } from "react";
import PageHeader from "../../components/layout/PageHeader";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import FileDrop from "../../components/ui/FileDrop";
import DataTable from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import StatStrip from "../../components/ui/StatStrip";
import { DailyBars, PaymentDonut } from "../../components/ui/Charts";
import { IconSales, IconChart } from "../../components/ui/Icons";
import {
  parseReportFiles,
  aggregateAgents,
  coveredMonths,
  dropDuplicateReports,
  refundedOf,
  reportsOverlap,
  reportWarnings,
  sameAgent,
  PAYMENT_COLUMNS,
} from "../../lib/parsers";
import { readAgencyReport, reconcile } from "../../lib/agencyReport";
import { money } from "../../lib/format";
import { getTool } from "../../data/tools";
import SalesSheetCard from "./SalesSheetCard";
import ReconcileCard from "./ReconcileCard";
import LedgerSync from "../annual/LedgerSync";
import { useLedgerSync, useReportStore } from "../annual/useLedger";
import { reportRange } from "../annual/reportRange";
import { monthReports, storedMonths } from "../annual/reportStore";
import { Field, Select } from "../../components/ui/Field";
import { salesSheet } from "./salesSheet";
import "./SalesPage.css";

const tool = getTool("sales");

/** كل ما يستحق المراجعة قبل اعتماد التقرير. */
function collectWarnings(unique, duplicates) {
  const warnings = duplicates.map((d) => `${d.file}: نسخة مكرّرة من تقرير آخر، فلم تُحسب.`);
  unique.forEach((a, i) =>
    unique.slice(i + 1).forEach((b) => {
      if (sameAgent(a, b) && reportsOverlap(a, b)) {
        warnings.push(
          `${a.agentId}: الملفان ${a.file} و${b.file} يغطيان أيامًا مشتركة، وقد تكون مبيعاتها محسوبة مرتين.`,
        );
      }
    }),
  );
  const months = coveredMonths(unique);
  if (months.length > 1) {
    warnings.push(`التقارير تغطي أكثر من شهر: ${months.map((m) => m.label).join("، ")}.`);
  }
  return [...warnings, ...reportWarnings(unique)];
}

/** يطابق التقارير المعروضة بالشامل المرفوع معها. */
function matchAgency(agency, unique, txnsOf) {
  return reconcile(
    agency,
    unique.map((r) => {
      const [from, to] = r.days.length ? reportRange(r) : [agency.from, agency.to];
      const txns = txnsOf.get(r).map((t) => ({ rloc: t.rloc, date: t.day.display, amount: t.amount }));
      return { agentId: r.agentId, total: r.totals.GRAND, from, to, txns };
    }),
  );
}

export default function SalesPage() {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [agents, setAgents] = useState([]);
  const [problems, setProblems] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [match, setMatch] = useState(null);

  const sync = useLedgerSync();
  const { reports: stored } = useReportStore();
  const months = storedMonths(stored);
  const [picked, setPicked] = useState(null);
  const month = months.find((m) => m.ym === picked) ?? months[0];

  const reset = () => {
    sync.clear();
    setProblems([]);
    setWarnings([]);
    setReport(null);
    setMatch(null);
  };

  // تغيير الملفات يلغي التقرير المعروض، حتى لا يُصدَّر تقرير لا يطابق القائمة.
  const changeFiles = (list) => {
    setFiles(list);
    reset();
  };

  const show = (reports) => {
    const { unique, duplicates } = dropDuplicateReports(reports);
    setAgents(unique);
    setWarnings(collectWarnings(unique, duplicates));
    if (unique.length) setReport(aggregateAgents(unique));
    return unique;
  };

  const run = async () => {
    setBusy(true);
    reset();

    let agency = null;
    const { reports, failed, txnsOf } = await parseReportFiles(files, (lines) => {
      if (agency) throw new Error("رُفع أكثر من تقرير شامل. اترك واحدًا فقط للمدة نفسها.");
      agency = readAgencyReport(lines);
    });
    const unique = show(reports);
    if (agency && !unique.length) failed.push("التقرير الشامل وصل وحده. ارفع معه تقارير الموظفين لتتم المطابقة.");
    else if (agency) setMatch(matchAgency(agency, unique, txnsOf));
    setProblems(failed);
    if (unique.length) sync.addReports(unique);
    setBusy(false);
  };

  const openStored = () => {
    setFiles([]);
    reset();
    show(monthReports(stored, month.ym));
  };

  return (
    <>
      <PageHeader
        code={tool.code}
        title={tool.name}
        description="ارفع تقرير Videcom لكل موظف. تُقرأ المعاملات بتاريخها وقيمتها، ثم تُجمع كل الأيام عبر الموظفين في جدول واحد بقالب المكتب."
      />

      <Card>
        <CardHead step="1" title="تقارير الموظفين" hint="Sales Report by Agent + FOP — ملف PDF لكل موظف. أضف معها التقرير الشامل (Agency Sales & Commission Report) إن أردت مطابقتها به." />
        <FileDrop
          label="تقارير المبيعات (PDF)"
          multiple
          files={files}
          onChange={changeFiles}
          disabled={busy}
        />
        <CardActions>
          <Button icon={IconSales} loading={busy} disabled={!files.length} onClick={run}>
            {busy ? "جارٍ القراءة" : `تجميع ${files.length || ""} تقرير`}
          </Button>
        </CardActions>

        {months.length > 0 && (
          <div className="b-sales__stored">
            <Field label="أو افتح شهرًا محفوظًا">
              {(id) => (
                <Select
                  id={id}
                  value={month.ym}
                  onChange={(e) => setPicked(Number(e.target.value))}
                  options={months.map((m) => ({ value: m.ym, label: m.label }))}
                />
              )}
            </Field>
            <Button variant="secondary" disabled={busy} onClick={openStored}>
              عرض التقرير المحفوظ
            </Button>
          </div>
        )}

        {problems.length > 0 && (
          <Alert tone="error" title="ملفات لم تُقرأ">
            <ul className="b-sales__list">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Alert>
        )}
      </Card>

      <LedgerSync sync={sync} />

      {!report ? (
        <EmptyState icon={IconChart} title="لم يُجمَّع أي تقرير بعد">
          ارفع تقارير الموظفين أعلاه. يقرأ النظام كل معاملة بتاريخها وطريقة دفعها ثم يبني جدول الشهر.
        </EmptyState>
      ) : (
        <>
          {!report.resolvedPaymentSplit && (
            <Alert tone="warn" title="معاملات بلا طريقة دفع">
              في هذه التقارير معاملات لا تحمل طريقة الدفع بجانبها:{" "}
              <b>{report.missingFop.join("، ")}</b>. قيمها داخلة في المجموع اليومي لكنها
              غير موزّعة على الكاش والمصرفي، فيقلّ مجموع الأعمدة عن عمود المجموع. أعد
              تصديرها من Videcom مع تفعيل عمود <b>FOP</b> ليكتمل التوزيع.
            </Alert>
          )}

          {warnings.length > 0 && (
            <Alert tone="warn" title="راجع قبل الاعتماد">
              <ul className="b-sales__list">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Alert>
          )}

          {match && <ReconcileCard match={match} />}

          <Card>
            <CardHead
              title={salesSheet(report, agents).title}
              hint={`${agents.length} تقرير · مبيعات في ${report.salesDays} من ${report.rows.length} يومًا`}
            />

            <StatStrip
              items={[
                ...PAYMENT_COLUMNS.map((c) => ({
                  id: c.id,
                  label: c.label,
                  value: report.totals[c.id],
                  tone: c.token,
                })),
                { id: "total", label: "إجمالي الشهر", value: report.totals.total },
              ]}
            />

            <div className="b-sales__charts">
              <DailyBars rows={report.rows} series={PAYMENT_COLUMNS} />
              <PaymentDonut totals={report.totals} series={PAYMENT_COLUMNS} />
            </div>

          </Card>

          <SalesSheetCard report={report} agents={agents} step="2" />

          <Card>
            <CardHead title="مصدر الأرقام" hint="ما استُخرج من كل ملف قبل التجميع — للمراجعة السريعة." />
            <DataTable
              columns={[
                { id: "agentId", header: "Sine Code", kind: "raw" },
                { id: "range", header: "المدى" },
                { id: "days", header: "أيام بمبيعات" },
                { id: "cash", header: "كاش", kind: "money" },
                { id: "bank", header: "مصرفي", kind: "money" },
                { id: "grand", header: "الإجمالي", kind: "money", strong: true },
                { id: "refunded", header: "منه مسترجع", kind: "money" },
              ]}
              rows={agents.map((a) => ({
                agentId: <span className="num">{a.agentId ?? "—"}</span>,
                range: a.range ?? "—",
                days: a.days.length,
                cash: a.net.cash,
                bank: a.net.check,
                grand: a.totals.GRAND,
                refunded: refundedOf(a),
              }))}
              rowKey={(_, i) => i}
              footer={{
                agentId: "المجموع",
                range: "",
                days: "",
                cash: agents.reduce((s, a) => s + a.net.cash, 0),
                bank: agents.reduce((s, a) => s + a.net.check, 0),
                grand: agents.reduce((s, a) => s + a.totals.GRAND, 0),
                refunded: agents.reduce((s, a) => s + refundedOf(a), 0),
              }}
            />
            <p className="b-sales__note">
              يجب أن يطابق «الإجمالي» أعلاه مجموع الجدول اليومي ({money(report.totals.total)}).
            </p>
          </Card>
        </>
      )}
    </>
  );
}
