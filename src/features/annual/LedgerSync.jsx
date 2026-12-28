import Alert from "../../components/ui/Alert";
import Button from "../../components/ui/Button";
import { Card, CardHead } from "../../components/ui/Card";
import { money } from "../../lib/format";
import ConflictCard from "./ConflictCard";
import { partId, partMonth } from "./ledger";
import "./AnnualPage.css";

/** نتيجة حفظ الرفعة في السجل السنوي، وما ينتظر قرارًا من هذه الرفعة أو ما قبلها. */
export default function LedgerSync({ sync }) {
  const { ledger, result } = sync;
  const { pending } = ledger;
  if (!result && !pending.length) return null;

  return (
    <Card className="no-print">
      <CardHead
        title="السجل السنوي"
        hint="كل تقرير يُرفع يُحفظ في جدول السنة تلقائيًا. القيمة المختلفة عن المحفوظ لا تُكتب إلا بقرارك."
      />

      {result?.problems.length > 0 && (
        <Alert tone="error" title="لم يُحفظ كل شيء">
          <ul className="b-annual__list">
            {result.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Alert>
      )}

      {result?.added.length > 0 && (
        <Alert tone="ok" title="حُفظ في السجل السنوي">
          <ul className="b-annual__list">
            {result.added.map((a) => (
              <li key={partId(a)}>
                <bdi>{a.code}</bdi>، {partMonth(a)}: <span className="num">{money(a.total)}</span>
                {a.before !== null && (
                  <>
                    {" "}
                    (كان <span className="num">{money(a.before)}</span>)
                  </>
                )}
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="sm" onClick={sync.undo}>
            تراجع عن هذه الرفعة
          </Button>
        </Alert>
      )}

      {result && !result.added.length && !result.conflicts && result.same > 0 && (
        <Alert tone="ok" title="القيم مطابقة للمحفوظ في السجل السنوي" />
      )}

      {result?.strangers.length > 0 && (
        <Alert tone="info" title="أكواد جديدة في السجل">
          <bdi>{result.strangers.join("، ")}</bdi>. اكتب أسماء أصحابها في جدول «التقرير السنوي».
        </Alert>
      )}

      {pending.length > 0 && (
        <>
          <Alert tone="warn" title={`قيم متضاربة تنتظر قرارك: ${pending.length}`}>
            الجدول السنوي باقٍ على القيمة المحفوظة حتى تختار.
          </Alert>
          <div className="b-annual__conflicts">
            {pending.map((part) => (
              <ConflictCard
                key={partId(part)}
                ledger={ledger}
                part={part}
                onResolve={(choice) => sync.resolve(part, choice)}
              />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
