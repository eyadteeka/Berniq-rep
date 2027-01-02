import { SheetPage } from "../../components/ui/OfficialSheet";
import { scale } from "../../lib/chartScale";
import { money } from "../../lib/format";
import { paymentNotes, paymentShares } from "./paymentShares";
import { SHARES_TITLE } from "./salesSheet";
import "./SalesCharts.css";

const share = (x) => `${(x.share * 100).toFixed(1)}%`;

const Legend = ({ items }) => (
  <ul className="b-salesCharts__legend">
    {items.map((x) => (
      <li key={x.id}>
        <i style={{ background: x.color }} />
        {x.label}
      </li>
    ))}
  </ul>
);

function Columns({ items }) {
  const { ticks, at } = scale(items.map((x) => x.value));
  return (
    <div className="b-salesCharts__plot">
      {ticks.map((t) => (
        <div key={t} className={`b-salesCharts__grid ${t === 0 ? "is-zero" : ""}`} style={{ top: `${at(t)}%` }}>
          <span>{money(t)}</span>
        </div>
      ))}
      {items.map((x, i) => {
        const top = Math.min(at(x.value), at(0));
        return (
          <div key={x.id} className="b-salesCharts__column" style={{ left: `${(i + 0.5) * 25}%` }}>
            <i style={{ top: `${top}%`, height: `${Math.abs(at(x.value) - at(0))}%`, background: x.color }} />
            <b style={{ top: `${top}%` }}>{money(x.value)}</b>
          </div>
        );
      })}
    </div>
  );
}

const SIZE = 250;
const RING = { r: 92, width: 30 };
const LABEL_AT = 142;

/** html2canvas لا يطبّق CSS داخل SVG، فالألوان والمقاسات هنا خصائص، والنصوص خارج الرسم. */
function Donut({ items }) {
  const length = 2 * Math.PI * RING.r;
  const drawn = items.filter((x) => x.value > 0);
  const gap = drawn.length > 1 ? 2 : 0;
  const slices = drawn.map((x, i) => {
    const start = drawn.slice(0, i).reduce((s, y) => s + y.share, 0);
    return { ...x, start, angle: (start + x.share / 2) * 2 * Math.PI };
  });

  return (
    <div className="b-salesCharts__donut" style={{ width: SIZE, height: SIZE }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {slices.map((x) => {
            const arc = Math.max(x.share * length - gap, 0.5);
            return (
              <circle
                key={x.id}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RING.r}
                fill="none"
                stroke={x.color}
                strokeWidth={RING.width}
                strokeDasharray={`${arc} ${length - arc}`}
                strokeDashoffset={-x.start * length}
              />
            );
          })}
        </g>
      </svg>
      {slices.map((x) => (
        <p
          key={x.id}
          style={{
            left: SIZE / 2 + Math.sin(x.angle) * LABEL_AT,
            top: SIZE / 2 - Math.cos(x.angle) * LABEL_AT,
          }}
        >
          <span>{x.label}</span>
          <span dir="ltr">{share(x)}</span>
        </p>
      ))}
    </div>
  );
}

/** الصفحة الثانية من تقرير المبيعات كما في نموذج المكتب: قيم طرق الدفع، ثم نسبها. */
export default function SalesCharts({ ref, sheet, totals, office, supervisor }) {
  const shares = paymentShares(totals);
  return (
    <SheetPage ref={ref} title={sheet.title} label="الرسم البياني" office={office} supervisor={supervisor}>
      <figure className="b-salesCharts__box">
        <figcaption>{sheet.chartTitle}</figcaption>
        <Columns items={shares.items} />
        <Legend items={shares.items} />
      </figure>
      {shares.drawable && (
        <figure className="b-salesCharts__box">
          <figcaption>{SHARES_TITLE}</figcaption>
          <Donut items={shares.items} />
          <Legend items={shares.items} />
        </figure>
      )}
      {paymentNotes(shares).map((text) => (
        <p key={text} className="b-salesCharts__note">{text}</p>
      ))}
    </SheetPage>
  );
}
