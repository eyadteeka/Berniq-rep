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
        hint="كل تقرير يُرفع يُحفظ في جدول السنة تلقائيًا، إلا ما خالف الشامل. القيمة المختلفة عن المحفوظ لا تُكتب إلا بقرارك."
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

      {result?.held.length > 0 && (
        <Alert tone="warn" title="تقارير لم تُحفظ لأنها لا تطابق الشامل">
          <ul className="b-annual__list">
            {result.held.map(({ report, gap }, i) => (
              <li key={i}>
                <bdi>{report.agentId}</bdi> (<bdi>{report.file}</bdi>): الشامل <span className="num">{money(gap.agency)}</span>{" "}
                والتقرير <span className="num">{money(gap.report)}</span>، الفرق <span className="num">{money(gap.diff)}</span>
              </li>
            ))}
          </ul>
          ارفع التقرير الصحيح، أو شاملًا أحدث إن كان المحفوظ أقدم من التقرير.
          <br />
          <Button variant="secondary" size="sm" onClick={sync.saveHeld}>
            احفظها في السجل رغم الفرق
          </Button>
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
