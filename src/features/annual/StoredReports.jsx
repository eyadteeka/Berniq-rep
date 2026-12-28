import { Card, CardHead } from "../../components/ui/Card";
import DataTable from "../../components/ui/DataTable";
import { IconTrash } from "../../components/ui/Icons";
import { formatDate } from "../../lib/format";
import { codeKey, coveredMonths, reportKey } from "../../lib/parsers";

/** تقارير Videcom المحفوظة لسنة واحدة، الأحدث شهرًا أولًا. */
export default function StoredReports({ reports, year, nameOf, onRemove }) {
  const own = reports
    .map((r) => ({ report: r, months: coveredMonths([r]) }))
    .filter(({ months }) => months.some((m) => m.year === year))
    .sort((a, b) => b.report.days[0].key - a.report.days[0].key);

  return (
    <Card>
      <CardHead
        title={`التقارير المحفوظة لسنة ${year}`}
        hint="كل تقرير ترفعه يبقى هنا. لعرض تقرير أي شهر وتنزيله من جديد، اختره في «المبيعات اليومية»."
      />
      <DataTable
        columns={[
          { id: "month", header: "الشهر", strong: true },
          { id: "name", header: "الموظف" },
          { id: "file", header: "الملف", kind: "raw" },
          { id: "range", header: "المدى", cellBidi: "ltr" },
          { id: "total", header: "المبيعات", kind: "money" },
          { id: "saved", header: "تاريخ الرفع" },
          { id: "remove", header: "حذف", kind: "raw" },
        ]}
        rows={own.map(({ report: r, months }) => ({
          id: reportKey(r),
          month: months.map((m) => m.label).join(" + "),
          name: nameOf(codeKey(r.agentId)) ?? r.agentId,
          file: <bdi>{r.file}</bdi>,
          range: r.range ?? "—",
          total: r.dailyTotal,
          saved: r.savedAt ? formatDate(new Date(r.savedAt)) : "—",
          remove: (
            <button
              type="button"
              className="b-ledger__remove"
              onClick={() => onRemove(r)}
              aria-label={`حذف التقرير ${r.file}`}
            >
              <IconTrash size={16} />
            </button>
          ),
        }))}
        rowKey={(r) => r.id}
        empty={<p className="b-annual__legend">لا توجد تقارير محفوظة لهذه السنة بعد.</p>}
      />
    </Card>
  );
}
