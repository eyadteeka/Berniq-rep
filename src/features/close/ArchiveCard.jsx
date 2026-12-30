import { useRef, useState } from "react";
import { Card, CardHead, CardActions } from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import DataTable from "../../components/ui/DataTable";
import { IconDownload, IconTrash, IconUpload } from "../../components/ui/Icons";
import { downloadBlob } from "../../lib/download";
import { formatDate } from "../../lib/format";
import { MATCH_LABELS } from "../annual/agencyStore";
import { archiveList, mergeArchives, readBackup, recordStatus, toBackup } from "./closeEngine";

const dateOnly = (iso) => (iso ? formatDate(new Date(iso)) : "—");

export default function ArchiveCard({ archive, agency, onSave }) {
  const inputRef = useRef(null);
  const [message, setMessage] = useState(null);
  const months = archiveList(archive);

  const restore = async (e) => {
    const [file] = e.target.files;
    e.target.value = "";
    if (!file) return;
    try {
      const incoming = readBackup(await file.text());
      const stored = onSave(mergeArchives(archive, incoming));
      setMessage(
        stored
          ? { tone: "ok", text: `استُرجع ${Object.keys(incoming).length} شهر. عند التكرار بقي الإقفال الأحدث.` }
          : { tone: "error", text: "المتصفح رفض التخزين، فستضيع الأرقام عند إغلاق الصفحة." },
      );
    } catch (err) {
      setMessage({ tone: "error", text: err.message });
    }
  };

  const remove = (record) => {
    if (!window.confirm(`حذف إقفال ${record.label} من الأرشيف؟ لا يمكن التراجع إلا من نسخة احتياطية.`)) return;
    const next = { ...archive };
    delete next[record.key];
    onSave(next);
    setMessage(null);
  };

  return (
    <Card className="b-close__archive">
      <CardHead
        title="الأشهر المقفلة"
        hint="محفوظة في هذا المتصفح على هذا الجهاز فقط. مسح بيانات المتصفح يحذفها، فاحتفظ بنسخة احتياطية."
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

      <CardActions>
        <Button
          variant="secondary"
          size="sm"
          icon={IconDownload}
          disabled={!months.length}
          onClick={() =>
            downloadBlob(
              `أرشيف_برنيق_${months[0].key}.json`,
              new Blob([toBackup(archive)], { type: "application/json" }),
            )
          }
        >
          نسخة احتياطية
        </Button>
        <Button variant="secondary" size="sm" icon={IconUpload} onClick={() => inputRef.current.click()}>
          استرجاع نسخة
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={restore}
        />
      </CardActions>

      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </Card>
  );
}
