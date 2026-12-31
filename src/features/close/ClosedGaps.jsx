import Alert from "../../components/ui/Alert";
import { money } from "../../lib/format";
import { archiveList, ledgerGaps } from "./closeEngine";
import "./ClosePage.css";

/** تنبيه بكل شهر مقفل تغيّرت أرقامه في السجل السنوي بعد إقفاله، أو العكس. */
export default function ClosedGaps({ archive, ledger, year }) {
  return archiveList(archive)
    .filter((record) => year === undefined || record.year === year)
    .map((record) => ({ record, gaps: ledgerGaps(record, ledger) }))
    .filter(({ gaps }) => gaps.length)
    .map(({ record, gaps }) => (
      <Alert key={record.key} tone="warn" title={`${record.label}: المقفل يختلف عن التقرير السنوي`}>
        <ul className="b-close__list">
          {gaps.map((g) => (
            <li key={g.code}>
              <bdi>{g.name}</bdi>: المقفل <span className="num">{money(g.closed)}</span>، والسنوي{" "}
              <span className="num">{money(g.annual)}</span>
            </li>
          ))}
        </ul>
        إن كان السنوي هو الصحيح فأعد إقفال الشهر بالتقارير الصحيحة. وإن كان المقفل هو الصحيح فعدّل الخلية في «التقرير السنوي».
      </Alert>
    ));
}
