import { Card, CardHead } from "../../components/ui/Card";
import DataTable from "../../components/ui/DataTable";
import { IconTrash } from "../../components/ui/Icons";
import { formatDate } from "../../lib/format";
import { MATCH_LABELS } from "../annual/agencyStore";
import ClosedGaps from "./ClosedGaps";
import { archiveList, recordStatus } from "./closeEngine";

const dateOnly = (iso) => (iso ? formatDate(new Date(iso)) : "—");

export default function ArchiveCard({ archive, agency, ledger, onSave }) {
  const months = archiveList(archive);

  const remove = (record) => {
    if (!window.confirm(`حذف إقفال ${record.label} من الأرشيف؟ لا يمكن التراجع إلا من نسخة احتياطية.`)) return;
    const next = { ...archive };
    delete next[record.key];
    onSave(next);
  };

  return (
    <Card className="b-close__archive">
      <CardHead
        title="الأشهر المقفلة"
        hint="أرقام كل شهر كما كانت وقت إقفاله. لا تتغيّر إلا بإقفاله من جديد."
      />

      {months.length > 0 ? (
        <DataTable
          columns={[
            { id: "label", header: "الشهر", strong: true },
            { id: "total", header: "الإجمالي", kind: "money" },
            { id: "agents", header: "الموظفون" },
            { id: "match", header: "الشامل" },
            { id: "closed", header: "تاريخ الإقفال" },
            { id: "remove", header: "حذف", kind: "raw" },
          ]}
          rows={months.map((m) => ({
            id: m.key,
            label: m.label,
            total: m.total,
            agents: m.agents.length,
            match: MATCH_LABELS[recordStatus(m, agency)],
            closed: dateOnly(m.closedAt),
            remove: (
              <button
                type="button"
                className="b-close__remove"
                onClick={() => remove(m)}
                aria-label={`حذف إقفال ${m.label}`}
              >
                <IconTrash size={16} />
              </button>
            ),
          }))}
          rowKey={(r) => r.id}
        />
      ) : (
        <p className="b-close__note">لا توجد أشهر مقفلة بعد.</p>
      )}

      <ClosedGaps archive={archive} ledger={ledger} />
    </Card>
  );
}
