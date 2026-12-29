import { useState } from "react";
import Button from "../../components/ui/Button";
import { Field, TextInput } from "../../components/ui/Field";
import { money } from "../../lib/format";
import { codeKey } from "../../lib/parsers";
import { cellTotal, comparePart, getCell, parseAmount, partMonth } from "./ledger";

const LABELS = {
  keep: "أبقِ المحفوظ",
  take: "اعتمد معاملات الملف الجديد",
  printed: "اعتمد المجموع المطبوع",
  add: "اجمع الاثنين",
};

const SOURCES = {
  excel: "ملف Excel",
  manual: "كتابة يدوية",
  archive: "إقفال الشهر",
  printed: "المجموع المطبوع في تقرير سابق",
  report: "تقارير سابقة",
};

const Amount = ({ value }) =>
  value === null ? "فارغ" : <span className="num">{money(value)}</span>;

function reasons({ part, stored, days }) {
  const out = [];
  if (part.gap) {
    out.push(
      `المجموع المطبوع في التقرير يختلف عن مجموع معاملاته بـ ${money(Math.abs(part.gap))}. المطبوع أصحّ من جمع المعاملات.`,
    );
  }
  if (part.days && stored?.amount !== null && stored) {
    const covered = Object.keys(part.days).map(Number);
    out.push(
      `المحفوظ إجمالي شهر من ${SOURCES[stored.from] ?? SOURCES.report} بلا تفصيل أيام، والتقرير يغطي من يوم ${Math.min(...covered)} إلى ${Math.max(...covered)}.`,
    );
  }
  const lastStored = Math.max(...Object.keys(stored?.days ?? {}).map(Number));
  if (days.length === 1 && days[0].day === lastStored && days[0].now > days[0].before) {
    out.push("الاختلاف في آخر يوم محفوظ فقط، وغالبًا طُبع التقرير السابق قبل نهاية ذلك اليوم.");
  }
  return out;
}

/** خلاف واحد: موظف وشهر، المحفوظ مقابل الملف، والقيمة الناتجة عن كل اختيار. */
export default function ConflictCard({ ledger, part, onResolve }) {
  const [draft, setDraft] = useState("");
  const result = comparePart(ledger, part);
  const stored = getCell(ledger, part);
  const days = result.days ?? [];
  const options = result.options ?? { take: result.cell };
  const amount = parseAmount(draft);
  const name =
    ledger.years[part.year]?.people.find((p) => codeKey(p.code) === codeKey(part.code))?.name ??
    part.code;

  return (
    <article className="b-annual__conflict" aria-label={`${name}، ${partMonth(part)}`}>
      <h3>
        <bdi>{name}</bdi>، {partMonth(part)}
      </h3>
      <p className="b-annual__file">
        الملف: <bdi>{part.file}</bdi>
      </p>

      {reasons({ part, stored, days }).map((text) => (
        <p key={text}>{text}</p>
      ))}

      {days.length > 0 && (
        <table className="b-annual__days">
          <thead>
            <tr>
              <th scope="col">اليوم</th>
              <th scope="col">المحفوظ</th>
              <th scope="col">الملف الجديد</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td><Amount value={d.before} /></td>
                <td><Amount value={d.now} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className="b-annual__file">إجمالي الشهر بعد كل اختيار:</p>
      <div className="b-annual__choices">
        {Object.entries(options).map(([id, cell]) => (
          <Button key={id} variant="secondary" size="sm" onClick={() => onResolve(id)}>
            {LABELS[id]}: <Amount value={cellTotal(cell)} />
          </Button>
        ))}
      </div>

      <form
        className="b-annual__manual"
        onSubmit={(e) => {
          e.preventDefault();
          if (typeof amount === "number") onResolve({ amount });
        }}
      >
        <Field label="أو اكتب القيمة الصحيحة" error={amount === null ? "اكتب رقمًا مثل 1234.50" : null}>
          {(id) => (
            <TextInput
              id={id}
              dir="ltr"
              inputMode="decimal"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" size="sm" disabled={typeof amount !== "number"}>
          احفظ القيمة
        </Button>
      </form>
    </article>
  );
}
