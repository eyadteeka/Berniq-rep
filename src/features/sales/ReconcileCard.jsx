import { Card, CardHead } from "../../components/ui/Card";
import Alert from "../../components/ui/Alert";
import DataTable from "../../components/ui/DataTable";
import { money } from "../../lib/format";

const SHOWN = 12;
const STATUS = { matched: "مطابق", different: "غير مطابق", missing: "بلا تقرير" };

const count = (n) => (n === 1 ? "معاملة واحدة" : n === 2 ? "معاملتان" : n <= 10 ? `${n} معاملات` : `${n} معاملة`);

/** قائمة قصيرة بالحجوزات، مع عدد ما لم يُعرض منها. */
function Bookings({ gaps, text }) {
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

/** الساين الذي ليس له تقرير مرفوع: قيمته هي فرقه كله، ولا يُعدّ خطأً في التقارير. */
function MissingSign({ agent }) {
  return (
    <Alert tone="info" title={`الساين ${agent.agentId} ليس له تقرير مرفوع: الفرق ${money(agent.agency)}`}>
      له {count(agent.count)} في الشامل. إن كان ساين مدير المحطة فهو يرسل هذا الفرق يدويًا. وإن كان
      لموظف فارفع تقريره.
      <Bookings gaps={agent.gaps} text={(g) => `الحجز ${g.rloc} يوم ${g.date} بقيمة ${money(g.agency)}`} />
    </Alert>
  );
}

function DifferentAgent({ agent }) {
  return (
    <Alert tone="warn" title={`${agent.agentId} لا يطابق الشامل: الفرق ${money(agent.diff)}`}>
      {!agent.samePeriod && "مدة تقريره تختلف عن مدة الشامل، فقد يكون هذا سبب الفرق. "}
      {agent.gaps.length > 0
        ? "الحجوزات المختلفة:"
        : "كل الحجوزات متطابقة، فالفرق في المجموع المطبوع أسفل تقرير الموظف. المعتمد هو الشامل."}
      <Bookings
        gaps={agent.gaps}
        text={(g) => `الحجز ${g.rloc} يوم ${g.date} قيمته ${money(g.agency)} في الشامل و${money(g.report)} في تقرير الموظف`}
      />
    </Alert>
  );
}

/** نتيجة مطابقة تقارير الموظفين بالتقرير الشامل. */
export default function ReconcileCard({ match }) {
  const { agents, foreign, warnings } = match;
  const missing = agents.filter((a) => a.status === "missing");
  const different = agents.filter((a) => a.status === "different");
  const matched = agents.length - missing.length - different.length;

  return (
    <Card>
      <CardHead title="المطابقة مع التقرير الشامل" hint="مجموع كل موظف وكل حجز في تقريره، مقابل الشامل." />

      {warnings.length > 0 && (
        <Alert tone="warn" title="راجع التقرير الشامل">
          <ul className="b-sales__list">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}
      {!different.length && !warnings.length && matched > 0 && (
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
            status: STATUS[a.status],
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
