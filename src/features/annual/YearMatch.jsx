import { Card, CardHead } from "../../components/ui/Card";
import Alert from "../../components/ui/Alert";
import DataTable from "../../components/ui/DataTable";
import { IconTrash } from "../../components/ui/Icons";
import { money } from "../../lib/format";
import { MissingSign } from "../sales/ReconcileCard";
import { MATCH_LABELS } from "./agencyStore";

const Money = ({ value }) => (value === null ? "—" : <span className="num">{money(value)}</span>);

const cover = (match) => (!match ? "—" : match.full ? "الشهر كله" : `من يوم ${match.from} إلى ${match.to}`);

/** حالة كل شهر في الجدول السنوي مع التقرير الشامل. تتغيّر فورًا إن عُدّل رقم في الجدول. */
export default function YearMatch({ year, months, nameOf, onRemove }) {
  if (!months.length) return null;
  const checked = months.filter((m) => m.match);
  const each = (status) =>
    checked.flatMap((m) => m.match.agents.filter((a) => a.status === status).map((agent) => ({ ...m, agent })));

  return (
    <Card>
      <CardHead
        title={`مطابقة ${year} مع التقرير الشامل`}
        hint="ارفع الشامل مع التقارير في أي أداة، لأي مدة، فتُحفظ أرقامه وتُقارن بالجدول أعلاه. تعديل أي رقم يغيّر حالة شهره."
      />

      {each("different").map(({ ym, label, agent }) => (
        <Alert
          key={`${ym}-${agent.agentId}`}
          tone="warn"
          title={`${nameOf(agent.agentId) ?? agent.agentId}، ${label}: الفرق ${money(agent.diff)}`}
        >
          في الشامل {money(agent.agency)} وفي الجدول {money(agent.report)}. لمعرفة الحجوزات سبب الفرق ارفع
          الشامل مع تقرير الموظف في «المبيعات اليومية».
        </Alert>
      ))}
      {each("missing").map(({ ym, label, agent }) => (
        <MissingSign key={`${ym}-${agent.agentId}`} agent={agent} where={` في ${label}`} />
      ))}

      <div className="b-annual__match">
        <DataTable
          columns={[
            { id: "label", header: "الشهر", strong: true },
            { id: "agency", header: "الشامل" },
            { id: "table", header: "الجدول" },
            { id: "diff", header: "الفرق" },
            { id: "status", header: "الحالة" },
            { id: "cover", header: "أيام الشامل" },
            { id: "remove", header: "حذف الشامل", kind: "raw" },
          ]}
          rows={months.map(({ ym, label, total, match }) => ({
            ym,
            label,
            agency: <Money value={match?.total ?? null} />,
            table: <Money value={match?.reported ?? total} />,
            diff: <Money value={match?.diff ?? null} />,
            status: MATCH_LABELS[match?.status ?? "none"],
            cover: cover(match),
            remove: match && (
              <button
                type="button"
                className="b-ledger__remove"
                onClick={() => onRemove(ym, label)}
                aria-label={`حذف أرقام الشامل لشهر ${label}`}
              >
                <IconTrash size={16} />
              </button>
            ),
          }))}
          rowKey={(r) => r.ym}
        />
      </div>
      <p className="b-annual__legend">
        إن لم يغطِّ الشامل الشهر كله، تُقارن الأيام التي يغطيها فقط. وفرق الساين بلا تقرير يبقى ظاهرًا في عمود الفرق.
      </p>
    </Card>
  );
}
