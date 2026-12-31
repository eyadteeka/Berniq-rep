import { describe, expect, it } from "vitest";
import { parseAgentFopLines } from "../../lib/parsers";
import { addAgency, agencyGap, compareStored, parseAgencyStore, removeAgency, yearMatches } from "./agencyStore";
import { editCell, emptyLedger, syncParts, yearTable } from "./ledger";

// أرقام ورموز وهمية.
const agency = (from, to, sales) => ({
  from,
  to,
  txns: sales.map(([key, agentId, amount]) => ({ key, agentId, amount })),
});
const december = agency(20261201, 20261231, [
  [20261201, "1111AA", 100],
  [20261201, "1111AA", 50.25],
  [20261202, "1111AA", -50],
  [20261202, "9999ZZ", 20],
]);
const days = { 1: 150.25, 2: -50 };
const person = (more = {}) => ({ code: "1111aa/GS", total: 100.25, days, ...more });

describe("addAgency", () => {
  it("keeps one total per sign and day, with covered days that had no sales", () => {
    const store = addAgency({}, december);
    expect(store[202612][1]).toEqual({ "1111aa": 150.25 });
    expect(store[202612][3]).toEqual({});
    expect(Object.keys(store[202612])).toHaveLength(31);
    expect(parseAgencyStore(JSON.stringify(store))).toEqual(store);
    expect(removeAgency(store, 202612)).toEqual({});
  });

  it("replaces only the days a newer report covers, across months", () => {
    const newer = agency(20261202, 20270101, [[20261202, "1111AA", 7], [20270101, "1111AA", 9]]);
    const store = addAgency(addAgency({}, december), newer);
    expect(store[202612][1]).toEqual({ "1111aa": 150.25 });
    expect(store[202612][2]).toEqual({ "1111aa": 7 });
    expect(store[202701]).toEqual({ 1: { "1111aa": 9 } });
  });

  it("ignores stored data it does not understand", () => {
    expect(parseAgencyStore("junk")).toEqual({});
    expect(parseAgencyStore(JSON.stringify({ 202613: { 1: {} }, 202611: { 40: {} }, 202610: { 1: { a: "x" } } }))).toEqual({});
  });
});

describe("compareStored", () => {
  const { 202612: stored } = addAgency({}, december);
  const statuses = (match) => match.agents.map((a) => [a.agentId, a.status, a.diff]);

  it("matches a month and leaves only the sign without a report", () => {
    const match = compareStored(stored, 202612, [person()]);
    expect(match).toMatchObject({ status: "matched", full: true, total: 120.25, reported: 100.25, diff: 20 });
    expect(statuses(match)).toEqual([["1111AA", "matched", 0], ["9999ZZ", "missing", 20]]);
  });

  it("flags a different total", () => {
    expect(compareStored(stored, 202612, [person({ total: 90, days: null })])).toMatchObject({ status: "different", from: 1, to: 31 });
  });

  it("compares only the covered days, and does not guess without daily detail", () => {
    const { 202612: partial } = addAgency({}, agency(20261201, 20261202, december.txns.map((t) => [t.key, t.agentId, t.amount])));
    const later = { ...days, 5: 40 };
    expect(compareStored(partial, 202612, [person({ total: 140.25, days: later })])).toMatchObject({ status: "matched", full: false, to: 2 });
    expect(compareStored(partial, 202612, [person({ total: 140.25, days: null })]).status).toBe("partial");
  });
});

describe("agencyGap", () => {
  const store = addAgency({}, december);
  const own = (range, rows, printed) =>
    parseAgentFopLines([
      "AgentID: 1111aa",
      `Range from: ${range}`,
      ...rows.map(([date, amount]) => `${date} 10:15:00 AB12CD NB0121 MRA-TUN OK LYD 0 ${amount} MMM`),
      ...(printed === undefined ? [] : [`01/01/1900 Total 0 ${printed}`]),
    ]);
  const sales = [["01/12/2026", "150.25"], ["02/12/2026", "-50"]];

  it("compares only the days both reports cover", () => {
    expect(agencyGap(store, own("1dec to 31dec", sales))).toMatchObject({ diff: 0 });
    expect(agencyGap(store, own("30nov to 2dec", [["30/11/2026", "9"], ...sales]))).toMatchObject({ diff: 0 });
    expect(agencyGap(store, own("1dec to 1dec", [["01/12/2026", "100"]]))).toEqual({ agency: 150.25, report: 100, diff: 50.25 });
  });

  it("trusts the printed total over the lines", () => {
    expect(agencyGap(store, own("1dec to 31dec", sales, "90"))).toMatchObject({ report: 90, diff: 10.25 });
  });

  it("does not judge a report whose days the comprehensive one does not cover", () => {
    expect(agencyGap(store, own("1nov to 30nov", [["01/11/2026", "5"]]))).toBeNull();
  });
});

describe("yearMatches", () => {
  const part = { code: "1111aa", year: 2026, month: 11, days, last: 31, gap: 0, from: "report", file: "a.pdf" };
  const november = { ...part, month: 10 };
  const { ledger } = syncParts(emptyLedger(), [part, november]);
  const store = addAgency({}, december);

  it("lists only months with data, and drops the match when a value is edited", () => {
    const before = yearMatches(store, yearTable(ledger, 2026), 2026);
    expect(before.map((m) => [m.ym, m.match?.status ?? "none"])).toEqual([[202611, "none"], [202612, "matched"]]);

    const edited = editCell(ledger, { year: 2026, code: "1111aa", month: 11 }, 99);
    expect(yearMatches(store, yearTable(edited, 2026), 2026)[1].match.status).toBe("different");
  });
});
