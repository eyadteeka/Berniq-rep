import { useContext, useRef, useState } from "react";
import { Card, CardActions, CardHead } from "../../components/ui/Card";
import Alert from "../../components/ui/Alert";
import Button from "../../components/ui/Button";
import { IconDownload, IconUpload } from "../../components/ui/Icons";
import { downloadBlob } from "../../lib/download";
import { formatDate } from "../../lib/format";
import { StoreScope, useStoredSnapshot } from "../../lib/storage";
import { backupStatus, createBackup, lastBackupAt, readBackupFile, restoreBackup } from "./backup";
import "./BackupCard.css";

const dateOnly = (iso) => formatDate(new Date(iso));

const STATUS = {
  empty: () => null,
  saved: (at) => ({ tone: "ok", title: `بياناتك منسوخة احتياطيًا. آخر نسخة ${at}` }),
  changed: (at) => ({ tone: "info", title: `تغيّرت بيانات منذ آخر نسخة ${at}` }),
  due: (at) => ({
    tone: "warn",
    title: at ? `حان وقت نسخة احتياطية جديدة. آخر نسخة ${at}` : "لم تأخذ نسخة احتياطية بعد",
    text: "البيانات في هذا المتصفح فقط، ومسح بياناته أو تغيير الجهاز يضيّعها. نزّل النسخة واحفظها خارج هذا الجهاز.",
  }),
};

/** نسخة واحدة لكل بيانات المكتب المختار، تظهر أسفل كل أداة. */
export default function BackupCard({ branch, onRestored }) {
  const scope = useContext(StoreScope);
  const inputRef = useRef(null);
  const [message, setMessage] = useState(null);
  const status = useStoredSnapshot(() => backupStatus(scope));
  const last = useStoredSnapshot(() => lastBackupAt(scope));
  const note = STATUS[status](last && dateOnly(last));

  const download = () => {
    const now = new Date();
    const day = formatDate(now).split("/").reverse().join("-");
    downloadBlob(
      `نسخة_احتياطية_${branch.name.replaceAll(" ", "_")}_${day}.json`,
      new Blob([createBackup(scope, branch.id, now.toISOString())], { type: "application/json" }),
    );
    setMessage(null);
  };

  const restore = async (e) => {
    const [file] = e.target.files;
    e.target.value = "";
    if (!file) return;
    try {
      const backup = readBackupFile(await file.text(), scope);
      if (backup.office && backup.office !== branch.id) {
        throw new Error(`هذه نسخة المكتب الآخر، وأنت تعمل في ${branch.name}. بدّل المكتب من الشاشة الرئيسية ثم استرجعها.`);
      }
      const ask = [
        backup.savedAt ? `نسخة ${dateOnly(backup.savedAt)}.` : "نسخة من إصدار سابق.",
        ...backup.content,
        !backup.office && "الملف لا يذكر المكتب الذي يخصّه.",
        `ستُحفظ في ${branch.name}.`,
        "ستحلّ محل البيانات نفسها المحفوظة الآن لهذا المكتب، وتُزال الملفات المرفوعة من الصفحات. متابعة؟",
      ];
      if ((status !== "empty" || !backup.office) && !window.confirm(ask.filter(Boolean).join("\n"))) return;
      if (!restoreBackup(backup, scope)) {
        setMessage({ tone: "error", text: "لم تُسترجع النسخة: مساحة المتصفح ممتلئة أو محظورة. بياناتك السابقة كما هي." });
        return;
      }
      setMessage({ tone: "ok", text: `استُرجعت النسخة. ${backup.content.join("، ")}` });
      onRestored();
    } catch (err) {
      setMessage({ tone: "error", text: err.message });
    }
  };

  return (
    <aside className="b-backup no-print" aria-label="النسخة الاحتياطية">
      <Card>
        <CardHead
          title={`النسخة الاحتياطية · ${branch.name}`}
          hint="ملف واحد فيه كل بيانات هذا المكتب وحده: الأشهر المقفلة، والسجل السنوي وتقاريره، وأرقام الشامل، والموظفون والمكاتب والمشرف وآخر جدول دوام."
        />
        {note && (
          <Alert tone={note.tone} title={note.title}>
            {note.text}
          </Alert>
        )}
        <CardActions>
          <Button variant="secondary" size="sm" icon={IconDownload} disabled={status === "empty"} onClick={download}>
            تنزيل نسخة احتياطية
          </Button>
          <Button variant="secondary" size="sm" icon={IconUpload} onClick={() => inputRef.current.click()}>
            استرجاع نسخة
          </Button>
          <input ref={inputRef} type="file" accept=".json,application/json" hidden onChange={restore} />
        </CardActions>
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
      </Card>
    </aside>
  );
}
