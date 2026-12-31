import { describe, expect, it } from "vitest";
import { MONTH_KEYS } from "../../lib/format";
import { parseAgentFopLines } from "../../lib/parsers";
import { applyMonthTotals, parseAnnualSheet } from "./annualEngine";
import {
  cellTotal,
  comparePart,
  editCell,
  emptyLedger,
  getCell,
  parseLedger,
  partsFromArchive,
  partsFromReports,
  partsFromTemplate,
  readLedgerBackup,
  resolvePart,
  syncParts,
  templateYear,
  undoSync,
  yearTable,
} from "./ledger";
import { reportRange } from "./reportRange";
import { addToStore, monthReports, storedMonths } from "./reportStore";

const report = (range, rows, { agent = "1234ab", printed, file = "r.pdf" } = {}) => ({
  ...parseAgentFopLines([
    `Range from: ${range}`,
    `AgentID: ${agent}`,
    ...rows.map(([date, amount]) => `${date} 10:15:00 AB12CD NB0471 MRA-CAI ELFT LYD 0 ${amount} MMM`),
    ...(printed === undefined ? [] : [`01/01/1900 Total 0 ${printed}`]),
  ]),
  file,
});

const upload = (ledger, ...reports) => syncParts(ledger, partsFromReports(reports).parts);
const DEC = { year: 2026, code: "1234AB/GS", month: 11 };
const december = (ledger) => cellTotal(getCell(ledger, DEC));

const template = (dec = null) =>
  parseAnnualSheet([
    ["MRA Airport Office", "Sine Code ", ...MONTH_KEYS, "TOTAL", "%"],
    ["Ali", "1234AB/GS", 100, ...Array(10).fill(null), dec, 0, 0],
    ["Sara", "5678SA/GS", 300, ...Array(11).fill(null), 0, 0],
  ]);
const importExcel = (ledger, t) => {
  const { parts, people } = partsFromTemplate(t, 2026, "annual.xlsx");
  return syncParts(ledger, parts, { 2026: people });
};

const first = report("1dec to 2dec", [["01/12/2026", "100"], ["02/12/2026", "50"]]);

describe("matching employees", () => {
  it("treats the Videcom AgentID and the annual file code as the same person", () => {
    const t = template();
    const { matched } = applyMonthTotals({ template: t, monthIndex: 11, entries: [{ code: "1234ab", total: 5 }] });
    expect(matched).toHaveLength(1);

    const { ledger } = upload(importExcel(emptyLedger(), t).ledger, first);
    expect(yearTable(ledger, 2026).rows.map((r) => [r.name, r.code])).toEqual([
      ["Ali", "1234AB/GS"],
      ["Sara", "5678SA/GS"],
    ]);
  });
});

describe("reportRange", () => {
  it("reads the Videcom formats and falls back to the sales days", () => {
    expect(reportRange(report("1dec to 27dec", [["02/12/2026", "1"]]))).toEqual([20261201, 20261227]);
    expect(reportRange(report("01/12/2026 to 31/12/2026", [["02/12/2026", "1"]]))).toEqual([20261201, 20261231]);
    expect(reportRange(report("20dec to 5jan", [["22/12/2026", "1"]]))).toEqual([20261220, 20270105]);
    expect(reportRange(report("20dec to 5jan", [["02/01/2027", "1"]]))).toEqual([20261220, 20270105]);
    expect(reportRange(report("whatever", [["02/12/2026", "1"]]))).toEqual([20261202, 20261202]);
  });
});

describe("syncParts", () => {
  it("adds daily reports up, and splits a report that covers two months", () => {
    let { ledger } = upload(emptyLedger(), first);
    ({ ledger } = upload(ledger, report("3dec to 3dec", [["03/12/2026", "25.5"]])));
    expect(december(ledger)).toBe(175.5);

    const two = upload(emptyLedger(), report("30nov to 1dec", [["30/11/2026", "10"], ["01/12/2026", "20"]]));
    expect(yearTable(two.ledger, 2026).months.slice(10)).toEqual([10, 20]);
  });

  it("ignores a report that was already saved", () => {
    const { ledger } = upload(emptyLedger(), first);
    const again = upload(ledger, first);
    expect(again).toMatchObject({ added: [], same: 1, conflicts: 0 });
    expect(december(again.ledger)).toBe(150);
  });

  it("extends the month without asking when the old days did not change", () => {
    const { ledger } = upload(emptyLedger(), first);
    const wider = report("1dec to 31dec", [["01/12/2026", "100"], ["02/12/2026", "50"], ["09/12/2026", "7"]]);
    const next = upload(ledger, wider);
    expect(next.conflicts).toBe(0);
    expect(december(next.ledger)).toBe(157);
    // المدى حتى 31 لكن آخر معاملة يوم 9: ما بعده لم يثبت أنه صفر.
    const later = upload(next.ledger, report("10dec to 10dec", [["10/12/2026", "3"]]));
    expect(later.conflicts).toBe(0);
    expect(december(later.ledger)).toBe(160);
  });

  it("holds a changed day for a decision and keeps the saved value until then", () => {
    const { ledger } = upload(emptyLedger(), first);
    const changed = report("1dec to 3dec", [["01/12/2026", "100"], ["02/12/2026", "80"], ["03/12/2026", "5"]]);
    const next = upload(ledger, changed);
    expect(next.conflicts).toBe(1);
    expect(december(next.ledger)).toBe(150);

    const [part] = next.ledger.pending;
    expect(comparePart(next.ledger, part).days).toEqual([{ day: 2, before: 50, now: 80 }]);
    expect(december(resolvePart(next.ledger, part, "take"))).toBe(185);
    expect(december(resolvePart(next.ledger, part, "keep"))).toBe(155);
    const typed = resolvePart(next.ledger, part, { amount: 190 });
    expect(december(typed)).toBe(190);
    expect(typed.pending).toEqual([]);

    // رفع الملف نفسه مرة ثانية لا يكرّر التنبيه.
    expect(upload(next.ledger, changed).ledger.pending).toHaveLength(1);
  });

  it("notices sales that disappeared from a day the new report covers", () => {
    const { ledger } = upload(emptyLedger(), first);
    expect(upload(ledger, report("1dec to 31dec", [["01/12/2026", "100"]])).conflicts).toBe(1);
  });

  it("trusts the printed total over the lines, but never over a stored value", () => {
    const bad = report("1dec to 1dec", [["01/12/2026", "100"]], { printed: 130 });
    expect(december(upload(emptyLedger(), bad).ledger)).toBe(130);

    const next = upload(upload(emptyLedger(), report("1dec to 1dec", [["01/12/2026", "90"]])).ledger, bad);
    expect(december(next.ledger)).toBe(90);
    const [part] = next.ledger.pending;
    const printed = resolvePart(next.ledger, part, "printed");
    expect(december(printed)).toBe(130);
    expect(december(resolvePart(next.ledger, part, "take"))).toBe(100);
    expect(partsFromReports([]).problems).toEqual([]);
  });

  it("compares a report with a month total that came from Excel", () => {
    const equal = upload(importExcel(emptyLedger(), template(150)).ledger, first);
    expect(equal.conflicts).toBe(0);
    expect(getCell(equal.ledger, DEC)).toMatchObject({ amount: null, days: { 1: 100, 2: 50 } });

    const { ledger } = importExcel(emptyLedger(), template(150));
    const extra = upload(ledger, report("3dec to 3dec", [["03/12/2026", "25"]])).ledger;
    expect(december(extra)).toBe(150);
    const options = comparePart(extra, extra.pending[0]).options;
    expect(Object.fromEntries(Object.entries(options).map(([k, c]) => [k, cellTotal(c)]))).toEqual({
      keep: 150,
      take: 25,
      add: 175,
    });

    // تقرير من أول الشهر لا يُعرض جمعه، لأنه يكرّر المحفوظ.
    const full = upload(ledger, report("1dec to 3dec", [["01/12/2026", "200"]])).ledger;
    expect(Object.keys(comparePart(full, full.pending[0]).options)).toEqual(["keep", "take"]);
  });

  it("alerts when an edited Excel file disagrees with the reports", () => {
    const { ledger } = upload(emptyLedger(), first);
    const next = importExcel(ledger, template(999));
    expect(next.conflicts).toBe(1);
    expect(december(resolvePart(next.ledger, next.ledger.pending[0], "take"))).toBe(999);
  });

  it("undoes one upload completely", () => {
    const { ledger } = upload(emptyLedger(), first);
    const next = upload(
      ledger,
      report("3dec to 3dec", [["03/12/2026", "9"]]),
      report("1dec to 1dec", [["01/12/2026", "4"]], { agent: "9999zz" }),
    );
    expect(undoSync(next.ledger, next.undo)).toEqual({
      ...ledger,
      years: { 2026: { ...ledger.years[2026], cells: { "1234ab": ledger.years[2026].cells["1234ab"] } } },
    });
  });
});

describe("excel import", () => {
  it("names unreadable cells and leaves empty ones empty", () => {
    const { parts, problems } = partsFromTemplate(template("12x"), 2026, "a.xlsx");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("12x");
    expect(parts).toHaveLength(2);
  });

  it("finds the year above the table only", () => {
    expect(templateYear(template())).toBeNull();
    expect(templateYear({ aoa: [["السنوي 2025"], ["Sine Code"]], headerRow: 1 })).toBe(2025);
  });
});

describe("yearTable and edits", () => {
  it("computes totals and shares, and a cleared cell returns to the reports", () => {
    let { ledger } = upload(importExcel(emptyLedger(), template()).ledger, first);
    expect(yearTable(ledger, 2026)).toMatchObject({ total: 550 });
    ledger = editCell(ledger, DEC, 0);
    expect(yearTable(ledger, 2026).rows.map((r) => r.share)).toEqual([0.25, 0.75]);
    expect(december(editCell(ledger, DEC, ""))).toBe(150);
    expect(cellTotal(getCell(editCell(ledger, { ...DEC, month: 0 }, ""), { ...DEC, month: 0 }))).toBeNull();
  });
});

describe("storage", () => {
  it("survives saving, reads the old backup file, and drops damaged cells", () => {
    const ledger = upload(upload(emptyLedger(), first).ledger, report("1dec to 1dec", [["01/12/2026", "1"]])).ledger;
    expect(ledger.pending).toHaveLength(1);
    expect(parseLedger(JSON.stringify(ledger))).toEqual(ledger);
    expect(readLedgerBackup(JSON.stringify({ kind: "berniq-annual-ledger", version: 1, ledger, reports: [first], agency: { 202612: { 1: {} } } }))).toEqual({
      ledger,
      reports: [first],
      agency: { 202612: { 1: {} } },
    });
    expect(() => readLedgerBackup("{}")).toThrow();
    expect(parseLedger("junk")).toEqual(emptyLedger());
    expect(
      parseLedger('{"years":{"2026":{"people":[{"code":"A1"}],"cells":{"a1":{"0":{"days":{"1":"x"}}}}}}}').years[2026],
    ).toEqual({ people: [{ code: "A1", name: "A1" }], cells: { a1: {} } });
  });

  it("offers closed months that the ledger does not have", () => {
    const archive = {
      "2026-12": { year: 2026, index: 11, label: "ديسمبر 2026", agents: [{ code: "1234ab", name: "Ali", total: 70 }] },
    };
    const parts = partsFromArchive(archive, emptyLedger());
    const { ledger } = syncParts(emptyLedger(), parts);
    expect(december(ledger)).toBe(70);
    expect(ledger.years[2026].people[0].name).toBe("Ali");
    expect(partsFromArchive(archive, ledger)).toEqual([]);
  });
});

describe("stored reports", () => {
  const FEE = { code: "9999zz" };
  const wide = report("1dec to 3dec", [["01/12/2026", "100"], ["02/12/2026", "50"], ["03/12/2026", "5"]]);

  it("keeps each report once, and drops unidentified ones", () => {
    const store = addToStore([], [first, wide, { ...first, agentId: null }], "2026-12-28T00:00:00.000Z");
    expect(store).toHaveLength(2);
    expect(addToStore(store, [{ ...first, file: "copy.pdf" }])).toHaveLength(2);
    expect(storedMonths(store)).toEqual([{ ym: 202612, label: "ديسمبر 2026" }]);
  });

  it("opens a month without counting a report that a newer one replaced", () => {
    const store = addToStore(addToStore([], [first]), [wide, report("1dec to 1dec", [["01/12/2026", "7"]], { agent: FEE.code })]);
    const open = monthReports(store, 202612);
    expect(open.map((r) => r.dailyTotal)).toEqual([155, 7]);
    // أُعيد رفع تقرير أصغر بعد الشامل: لا يحل محله، والتداخل يظهر في تنبيه الصفحة.
    expect(monthReports(addToStore([wide], [first]), 202612)).toHaveLength(2);
  });

  it("takes only the requested month from a report that covers two", () => {
    const two = report("30nov to 1dec", [["30/11/2026", "10"], ["01/12/2026", "20"]], { printed: 30 });
    const [nov] = monthReports([two], 202611);
    expect(nov).toMatchObject({ dailyTotal: 10, totals: { GRAND: 10, MMM: 10 }, net: { cash: 10, check: 0 } });
    expect(nov.days).toHaveLength(1);
  });
});
