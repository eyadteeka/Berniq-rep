import { describe, expect, it } from "vitest";
import { applyMonthTotals, buildEntries, parseAnnualSheet } from "./annualEngine";
import { MONTH_KEYS } from "../../lib/format";

const months = (jan) => [jan, ...Array(11).fill(null)];

const sheet = () => [
  ["ALL SALES 2026"],
  ["Name", "Sine Code", ...MONTH_KEYS, "TOTAL", "%"],
  ["Ali", "MRA01", ...months(100), 100, 0.5],
  ["Sara", "MRA02", ...months(100), 100, 0.5],
  ["TOTAL", null, ...months(200), 200, 1],
];

const FEB = 1;

const makeReport = (agentId, file, total, dayKeys) => ({
  agentId,
  file,
  range: null,
  totals: { GRAND: total },
  days: dayKeys.map((key) => ({ key })),
});

describe("parseAnnualSheet", () => {
  it("finds employees and stops at the totals row", () => {
    const t = parseAnnualSheet(sheet());
    expect(t.employees.map((e) => e.code)).toEqual(["MRA01", "MRA02"]);
    expect(t.totalsRow).toBe(4);
  });

  it("does not treat a totals label in the code column as an employee", () => {
    const aoa = sheet();
    aoa[4][0] = null;
    aoa[4][1] = "TOTAL";
    expect(parseAnnualSheet(aoa).employees).toHaveLength(2);
  });

  it("keeps reading after a row without a code, and reports it", () => {
    const aoa = sheet();
    aoa.splice(3, 0, ["Omar", null, ...months(5)]);
    const t = parseAnnualSheet(aoa);
    expect(t.employees).toHaveLength(2);
    expect(t.missingCode).toEqual(["Omar"]);
  });
});

describe("applyMonthTotals", () => {
  it("updates the month, TOTAL, % and the totals row", () => {
    const template = parseAnnualSheet(sheet());
    const out = applyMonthTotals({
      template,
      monthIndex: FEB,
      entries: [{ code: "mra01", total: 200 }, { code: "NOPE", total: 9 }],
    });
    const { monthCols, totalCol, percentCol } = template;

    expect(out.aoa[2][monthCols[FEB]]).toBe(200);
    expect(out.aoa[2][totalCol]).toBe(300);
    expect(out.aoa[2][percentCol]).toBe(0.75);
    expect(out.aoa[4][monthCols[FEB]]).toBe(200);
    expect(out.aoa[4][totalCol]).toBe(400);
    expect(out.unmatched.map((u) => u.code)).toEqual(["NOPE"]);
    expect(template.aoa[2][monthCols[FEB]]).toBeNull();
  });
});

describe("buildEntries", () => {
  it("adds up reports of one agent that cover separate days", () => {
    const { entries, notes } = buildEntries([
      makeReport("MRA01", "a.pdf", 10, [20260201]),
      makeReport("mra01", "b.pdf", 5, [20260220]),
    ]);
    expect(entries).toMatchObject([{ code: "MRA01", total: 15 }]);
    expect(notes).toHaveLength(1);
  });

  it("ignores an identical copy", () => {
    const { entries } = buildEntries([
      makeReport("MRA01", "a.pdf", 10, [20260201]),
      makeReport("MRA01", "a (1).pdf", 10, [20260201]),
    ]);
    expect(entries).toMatchObject([{ total: 10 }]);
  });

  it("refuses different reports that share days", () => {
    const { entries, problems } = buildEntries([
      makeReport("MRA01", "a.pdf", 10, [20260201]),
      makeReport("MRA01", "b.pdf", 12, [20260201, 20260202]),
    ]);
    expect(entries).toEqual([]);
    expect(problems).toHaveLength(1);
  });
});
