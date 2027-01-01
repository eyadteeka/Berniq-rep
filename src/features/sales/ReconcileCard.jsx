import { Card, CardHead } from "../../components/ui/Card";
import Alert from "../../components/ui/Alert";
import Button from "../../components/ui/Button";
import DataTable from "../../components/ui/DataTable";
import { money } from "../../lib/format";
import { MATCH_LABELS } from "../annual/agencyStore";
import { useManagerSign } from "../annual/useLedger";
import "./sales.css";

const SHOWN = 12;

const count = (n) => (n === 1 ? "معاملة واحدة" : n === 2 ? "معاملتان" : n <= 10 ? `${n} معاملات` : `${n} معاملة`);

/** قائمة قصيرة بالحجوزات، مع عدد ما لم يُعرض منها. الشامل المحفوظ لا يحمل حجوزات. */
function Bookings({ gaps = [], text }) {
  if (!gaps.length) return null;
  return (
    <ul className="b-sales__list">
      {gaps.slice(0, SHOWN).map((g) => (
        <li key={g.rloc}>{text(g)}</li>
      ))}
      {gaps.length > SHOWN && <li>و{gaps.length - SHOWN} حجزًا آخر.</li>}
    </ul>
  );
}

/** الساين الذي ليس له تقرير: قيمته هي فرقه كله. ساين المدير يُحدَّد مرة ويُحفظ. */
export function MissingSign({ agent, where = "" }) {
  const { isManager, setSign } = useManagerSign();
  const manager = isManager(agent.agentId);
  return (
    <Alert
      tone="info"
      title={
        manager
          ? `ساين مدير المحطة ${agent.agentId}${where}: الفرق ${money(agent.agency)}`
          : `الساين ${agent.agentId} ليس له تقرير${where}: الفرق ${money(agent.agency)}`
      }
    >
      {agent.count && `له ${count(agent.count)} في الشامل. `}
      {manager
        ? "يرسل مدير المحطة هذا الفرق يدويًا، ولا يدخل في تقرير المبيعات."
        : "إن كان لموظف فارفع تقريره. وإن كان ساين مدير المحطة فهو يرسل هذا الفرق يدويًا."}
      <Bookings gaps={agent.gaps} text={(g) => `الحجز ${g.rloc} يوم ${g.date} بقيمة ${money(g.agency)}`} />
      <div className="b-sales__sign">
        <Button variant="secondary" size="sm" onClick={() => setSign(manager ? "" : agent.agentId)}>
          {manager ? "ليس ساين المدير" : "هذا ساين مدير المحطة"}
        </Button>
      </div>
    </Alert>
  );
}

function differentReason({ gaps, samePeriod }) {
  if (!gaps) return "لمعرفة الحجوزات سبب الفرق ارفع الشامل مع تقارير الموظفين.";
  const period = samePeriod ? "" : "مدة تقريره تختلف عن مدة الشامل، فقد يكون هذا سبب الفرق. ";
  return (
    period +
    (gaps.length
      ? "الحجوزات المختلفة:"
      : "كل الحجوزات متطابقة، فالفرق في المجموع المطبوع أسفل تقرير الموظف. المعتمد هو الشامل.")
  );
}

function DifferentAgent({ agent }) {
  return (
    <Alert tone="warn" title={`${agent.agentId} لا يطابق الشامل: الفرق ${money(agent.diff)}`}>
      {differentReason(agent)}
      <Bookings
        gaps={agent.gaps}
        text={(g) =>
          g.agency === g.report
            ? `الحجز ${g.rloc} يوم ${g.date}: مجموعه متساوٍ في الجهتين، لكن عملياته مختلفة، مثل بيع وترجيعه في جهة واحدة`
            : `الحجز ${g.rloc} يوم ${g.date} قيمته ${money(g.agency)} في الشامل و${money(g.report)} في تقرير الموظف`
        }
      />
    </Alert>
  );
}

/** نتيجة مطابقة تقارير الموظفين بالتقرير الشامل، من ملفه أو من أرقامه المحفوظة. */
export default function ReconcileCard({ match }) {
  const { agents, foreign, warnings, saved } = match;
  const missing = agents.filter((a) => a.status === "missing");
  const different = agents.filter((a) => a.status === "different");
  const matched = agents.some((a) => a.status === "matched");

  return (
    <Card>
      <CardHead
        title="المطابقة مع التقرير الشامل"
        hint={
          saved
            ? `مجموع كل موظف مقابل أرقام الشامل المحفوظة من رفعة سابقة، من يوم ${match.from} إلى يوم ${match.to}.`
            : "مجموع كل موظف وكل حجز في تقريره، مقابل الشامل."
        }
      />

      {warnings.length > 0 && (
        <Alert tone="warn" title="راجع التقرير الشامل">
          <ul className="b-sales__list">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}
      {!different.length && !warnings.length && matched && (
        <Alert tone="ok" title="تقارير الموظفين المرفوعة تطابق الشامل بفرق صفر" />
      )}
      {different.map((a) => (
        <DifferentAgent key={a.agentId} agent={a} />
      ))}
      {missing.map((a) => (
        <MissingSign key={a.agentId} agent={a} />
      ))}

      <div className="b-sales__match">
        <DataTable
          columns={[
            { id: "agentId", header: "الساين", kind: "raw" },
            { id: "agency", header: "الشامل", kind: "money" },
            { id: "report", header: "تقرير الموظف" },
            { id: "diff", header: "الفرق", kind: "money", strong: true },
            { id: "status", header: "الحالة" },
          ]}
          rows={agents.map((a) => ({
            ...a,
            report: a.report === null ? "—" : <span className="num">{money(a.report)}</span>,
            status: MATCH_LABELS[a.status],
          }))}
          rowKey={(r) => r.agentId}
          footer={{
            agentId: "المجموع",
            agency: match.total,
            report: <span className="num">{money(match.reported)}</span>,
            diff: match.diff,
            status: "",
          }}
        />
      </div>
      <p className="b-sales__note">
        الشامل لا يذكر طريقة الدفع، فالكاش والصك من تقارير الموظفين.
        {foreign.length > 0 &&
          ` المجموع يشمل ${foreign.map((f) => `${money(f.amount)} مسجلة بعملة ${f.currency}`).join(" و")}، محسوبة مع الدينار الليبي بالقيمة التي أدرجها النظام.`}
      </p>
    </Card>
  );
}
