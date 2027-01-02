import { useState } from "react";
import { CardActions } from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Alert from "../../components/ui/Alert";
import { IconDownload } from "../../components/ui/Icons";
import { exportSheetsToPdf } from "../../lib/exporters";

/**
 * زرّا تنزيل الورقة الرسمية. لا تُنزَّل ورقة ناقصة المكتب أو المشرف.
 * sheetRef: مرجع الورقة، أو قائمة مراجع يخرج كل منها في صفحة من ملف PDF.
 */
export default function SheetDownloads({ sheetRef, filename, info, toExcel, landscape }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const pages = () => [sheetRef].flat().map((r) => r.current);

  const missing = [
    !info.officeName && "اسم المكتب",
    !info.supervisor.trim() && "اسم المشرف",
  ].filter(Boolean);

  const run = async (job) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <CardActions>
        <Button
          icon={IconDownload}
          loading={busy}
          disabled={missing.length > 0}
          onClick={() => run(() => exportSheetsToPdf(pages(), filename, { landscape }))}
        >
          تنزيل PDF
        </Button>
        <Button
          variant="secondary"
          icon={IconDownload}
          disabled={busy || missing.length > 0}
          onClick={() => run(toExcel)}
        >
          تنزيل Excel
        </Button>
      </CardActions>

      {missing.length > 0 && (
        <Alert tone="warn" title={`أكمل ${missing.join(" و")} قبل التنزيل`}>
          الورقة تُسلَّم للإدارة، فلا تُنزَّل ناقصة.
        </Alert>
      )}
      {error && (
        <Alert tone="error" title="لم يكتمل التصدير">
          {error}
        </Alert>
      )}
    </>
  );
}
