import { useState } from "react";
import { money } from "../../lib/format";
import "./Charts.css";

/** حدود المحور وعلاماته بأرقام مستديرة، وتنزل تحت الصفر إن وُجد يوم صافيه سالب. */
function scale(values) {
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const rough = (max - min || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const top = Math.ceil(max / step) * step || step;
  const bottom = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = top; v >= bottom - step / 2; v -= step) ticks.push(Math.round(v * 100) / 100 + 0);
  return { ticks, at: (v) => ((top - v) / (top - bottom)) * 100 };
}

function Column({ value, at, tone }) {
  if (!value) return <i className="b-chart__bar" />;
  const edge = Math.min(at(value), at(0));
  return (
    <i className="b-chart__bar">
      <i
        className={`b-chart__fill is-${tone} ${value < 0 ? "is-negative" : ""}`}
        style={{ top: `${edge}%`, height: `${Math.abs(at(value) - at(0))}%` }}
      />
    </i>
  );
}

const Key = ({ tone, children }) => (
  <li>
    <i className={`is-${tone}`} />
    <span>{children}</span>
  </li>
);

function CompareLegend({ now, before }) {
  if (!before) return null;
  return (
    <ul className="b-chart__legend">
      <Key tone="now">{now}</Key>
      <Key tone="before">{before}</Key>
    </ul>
  );
}

/**
 * عمودان لكل يوم: الشهر الحالي والسابق. الضغط على يوم أو الأسهم يختاره، والمرور يعرضه مؤقتًا.
 * items: [{ id, tick, label, value, before }]، وbefore فارغة إن لم تُعرف.
 */
export function CompareColumns({ title, items, now, before, picked, onPick, onHover }) {
  const { ticks, at } = scale(items.flatMap((x) => [x.value, x.before ?? 0]));

  // الواجهة من اليمين إلى اليسار، فاليوم التالي على يسار الحالي.
  const onKeyDown = (e) => {
    const step = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    const next = step && items[items.findIndex((x) => x.id === picked) + step];
    if (!next) return;
    e.preventDefault();
    onPick(next.id);
    e.currentTarget.querySelector(`[data-id="${next.id}"]`)?.focus();
  };

  return (
    <figure className="b-chart">
      <figcaption className="b-chart__title">{title}</figcaption>
      <div className="b-chart__plot">
        <div className="b-chart__axis num" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ top: `${at(t)}%` }}>
              {t.toLocaleString("en-US")}
            </span>
          ))}
        </div>
        <div className="b-chart__scroll">
          <div className="b-chart__columns" role="group" aria-label={title} onKeyDown={onKeyDown}>
            {ticks.map((t) => (
              <i key={t} className={`b-chart__grid ${t === 0 ? "is-zero" : ""}`} style={{ "--at": at(t) / 100 }} />
            ))}
            {items.map((x) => (
              <button
                key={x.id}
                type="button"
                data-id={x.id}
                className={`b-chart__col ${x.id === picked ? "is-picked" : ""}`}
                aria-pressed={x.id === picked}
                aria-label={`${x.label}: ${money(x.value)}`}
                tabIndex={x.id === picked ? 0 : -1}
                onClick={() => onPick(x.id)}
                onMouseEnter={() => onHover(x.id)}
                onMouseLeave={() => onHover(null)}
              >
                <span className="b-chart__pair">
                  <Column value={x.value} at={at} tone="now" />
                  {before && <Column value={x.before} at={at} tone="before" />}
                </span>
                <span className="b-chart__tick num">{x.tick}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <CompareLegend now={now} before={before} />
    </figure>
  );
}

/** شريطان لكل موظف: الشهر الحالي والسابق، والقيمة مكتوبة عند كل شريط. */
export function CompareBars({ title, items, now, before }) {
  const max = Math.max(1, ...items.flatMap((x) => [x.value, x.before ?? 0]));
  const bar = (value, tone) => (
    <span className="b-chart__line">
      <i className={`is-${tone}`} style={{ width: `${(Math.max(0, value) / max) * 100}%` }} />
      <b className="num">{money(value)}</b>
    </span>
  );
  return (
    <figure className="b-chart">
      <figcaption className="b-chart__title">{title}</figcaption>
      <div className="b-chart__rows">
        {items.map((x) => (
          <div className="b-chart__row" key={x.id}>
            <span className="b-chart__name">{x.name}</span>
            <span className="b-chart__lines">
              {bar(x.value, "now")}
              {before && bar(x.before ?? 0, "before")}
            </span>
          </div>
        ))}
      </div>
      <CompareLegend now={now} before={before} />
    </figure>
  );
}

const SLICES = 6;

/**
 * نصيب كل جزء من المجموع. اللون ثابت لصاحبه مهما تغيّر ترتيبه (order)، وما زاد على ستة
 * أجزاء يُجمع في جزء واحد. القيم السالبة لا تُرسم في كعكة، فتُستبعد قبل الوصول إلى هنا.
 */
export function ShareDonut({ title, items, center }) {
  const [active, setActive] = useState(null);
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const kept = sorted.length > SLICES ? sorted.slice(0, SLICES - 1) : sorted;
  const rest = sorted.slice(kept.length);
  const order = kept.map((x) => x.id).sort();
  const slices = kept.map((x) => ({ ...x, color: `var(--slice-${order.indexOf(x.id) + 1})` }));
  if (rest.length) {
    const value = rest.reduce((s, x) => s + x.value, 0);
    slices.push({ id: "rest", name: `بقية الموظفين (${rest.length})`, value, color: "var(--silver-500)" });
  }

  const sum = slices.reduce((s, x) => s + x.value, 0);
  const share = (x) => `${((x.value / sum) * 100).toFixed(1)}%`;
  const shown = slices.find((x) => x.id === active);
  const R = 54;
  const C = 2 * Math.PI * R;
  const gap = slices.length > 1 ? 2 : 0;
  let offset = 0;

  return (
    <figure className="b-chart">
      <figcaption className="b-chart__title">{title}</figcaption>
      <div className="b-chart__share">
        <svg viewBox="0 0 140 140" className="b-chart__donut" role="img" aria-label={title}>
          {slices.map((x) => {
            const len = (x.value / sum) * C;
            const drawn = Math.max(len - gap, 0.5);
            const at = offset;
            offset += len;
            return (
              <circle
                key={x.id}
                cx="70"
                cy="70"
                r={R}
                className={`b-chart__arc ${active && active !== x.id ? "is-dim" : ""}`}
                stroke={x.color}
                strokeDasharray={`${drawn} ${C - drawn}`}
                strokeDashoffset={-at}
                onMouseEnter={() => setActive(x.id)}
                onMouseLeave={() => setActive(null)}
              />
            );
          })}
          <text x="70" y="64" className="b-chart__center">{shown?.name ?? center}</text>
          <text x="70" y="82" className="b-chart__centerValue">{money(shown?.value ?? sum)}</text>
        </svg>
        <ul className="b-chart__slices">
          {slices.map((x) => (
            <li key={x.id} onMouseEnter={() => setActive(x.id)} onMouseLeave={() => setActive(null)}>
              <i style={{ background: x.color }} />
              <span>{x.name}</span>
              <span className="num">{money(x.value)}</span>
              <b className="num">{share(x)}</b>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
