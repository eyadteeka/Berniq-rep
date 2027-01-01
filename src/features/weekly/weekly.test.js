import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { findAirport } from "../../data/airports";
import { parseAgentFopLines, readAgentFopLines } from "../../lib/parsers";
import { buildWeek, change, fullWeeks, previousWeek, reviewWeek, shiftDay, weekTickets } from "./weeklyEngine";
import { buildWeeklyWorkbook } from "./weeklySheet";

// أرقام وحجوزات ورموز وهمية.
let serial = 0;
const row = (route, amount, more = {}) => ({
  rloc: "AA1BB2",
  route,
  status: "ETKT",
  ticket: `T${(serial += 1)}`,
  key: 20261203,
  date: "03/12/2026",
  currency: "LYD",
  amount,
  agentId: "1111AA",
  ...more,
});

describe("airports", () => {
  it("knows the airports the office sells, including codes of closed airports", () => {
    const country = (code) => findAirport(code)?.country;
    expect(["MRA", "BEN", "MJI", "LAQ", "SEB", "TIP"].map(country)).toEqual(Array(6).fill("LY"));
    expect(["TUN", "SFA", "IST", "CAI", "HBE", "ALY", "JED", "KRT"].map(country)).toEqual(
      ["TN", "TN", "TR", "EG", "EG", "EG", "SA", "SD"],
    );
    expect(findAirport("QQQ")).toBeNull();
  });
});

describe("weeks", () => {
  it("lists only complete Thursday to Wednesday weeks, newest first", () => {
    expect(fullWeeks(20261201, 20261217)).toEqual([
      { from: 20261210, to: 20261216 },
      { from: 20261203, to: 20261209 },
    ]);
    expect(fullWeeks(20261203, 20261209)).toHaveLength(1);
    expect(fullWeeks(20261204, 20261209)).toEqual([]);
  });

  it("crosses months and years", () => {
    expect(shiftDay(20261231, 1)).toBe(20270101);
    expect(shiftDay(20261203, -7)).toBe(20261126);
  });
});

describe("weekTickets", () => {
  it("counts every ETKT flight, and refunds by VOID or REFUND only", () => {
    const t = weekTickets([
      row("MRA-TUN", 100, { ticket: "A" }),
      row("TUN-MRA", 50, { ticket: "A" }),
      row("MRA-BEN", 40),
      row("MRA-ALY", 30, { status: "XSBG" }),
      row("MRA-TUN", -100, { status: "VOID" }),
      row("MRA-TUN", -20.5, { status: "REFUND" }),
    ]);
    expect(t).toMatchObject({
      sold: { count: 3, value: 190 },
      domestic: { count: 1, value: 40 },
      international: { count: 2, value: 150 },
      refunds: { count: 2, value: 120.5 },
      warnings: [],
    });
  });

  it("treats a ticket with one stop abroad as international, with its flights inside Libya", () => {
    const t = weekTickets([row("BEN-MRA", 40, { ticket: "A" }), row("MRA-TUN", 60, { ticket: "A" })]);
    expect(t.international).toEqual({ count: 2, value: 100 });
    expect(t.domestic).toEqual({ count: 0, value: 0 });
  });

  it("warns about an unknown airport and does not guess its side", () => {
    const t = weekTickets([row("MRA-QQQ", 60), row("TUN-QQQ", 10)]);
    expect(t).toMatchObject({ unknown: { count: 1, value: 60 }, international: { count: 1 }, sold: { count: 2, value: 70 } });
    expect(t.warnings[0]).toContain("QQQ");
  });

  it("warns about a negative value under another status", () => {
    expect(weekTickets([row("MRA-TUN", -5, { status: "XSBG" })]).warnings).toHaveLength(1);
  });
});

const LINES = [
  "Range from: 01dec to 30dec",
  "AgentID: 1111aa",
  "02/12/2026 10:00:00 ZZ1ZZ1 NB0121 MRA-TUN ETKT LYD 0 999 MMM",
  "03/12/2026 10:00:00 AA1BB2 NB0121 MRA-TUN ETKT LYD 0 100 MMM",
  "09/12/2026 10:00:00 CC3DD4 NB0121 MRA-BEN ETKT LYD 0 250.5 QQQ",
  "10/12/2026 10:00:00 ZZ2ZZ2 NB0121 MRA-TUN ETKT LYD 0 999 MMM",
];
const makeWeek = (lines = LINES) => {
  const r = { ...parseAgentFopLines(lines), file: "a.pdf" };
  const agency = {
    from: 20261201,
    to: 20261230,
    warnings: [],
    txns: [
      row("MRA-TUN", 999, { key: 20261202 }),
      row("MRA-TUN", 100),
      row("MRA-BEN", 250.5, { rloc: "CC3DD4", key: 20261209 }),
      row("MRA-TUN", 7, { agentId: "9999ZZ", rloc: "EE5FF6" }),
    ],
  };
  return buildWeek({
    agency,
    reports: [r],
    txnsOf: new Map([[r, readAgentFopLines(lines).txns]]),
    week: { from: 20261203, to: 20261209 },
    names: { "1111aa": "موظف" },
  });
};

describe("buildWeek", () => {
  it("takes only the days of the week and matches them with the comprehensive report", () => {
    const w = makeWeek();
    expect(w.people).toEqual([{ key: "1111aa", name: "موظف", cash: 100, check: 250.5, total: 350.5 }]);
    expect(w).toMatchObject({ issued: 20261210, sold: { count: 3, value: 357.5 }, warnings: [] });
    expect(w.match.agents).toMatchObject([
      { agentId: "1111AA", status: "matched", samePeriod: true },
      { agentId: "9999ZZ", status: "missing", diff: 7 },
    ]);
  });

  it("warns when a report stops before the week ends", () => {
    const w = makeWeek(["Range from: 01dec to 05dec", ...LINES.slice(1, 4)]);
    expect(w.warnings.join()).toContain("لا يغطي الأسبوع كله");
  });
});

describe("reviewWeek", () => {
  const review = (w, more = {}) => reviewWeek({ report: w, reports: [], ...more });

  it("needs consent for a sign without a report, unless it is the manager's", () => {
    expect(review(makeWeek())).toMatchObject({ blockers: [], warnings: [expect.stringContaining("9999ZZ")] });
    expect(review(makeWeek(), { managerSign: "9999zz" })).toEqual({ blockers: [], warnings: [] });
  });

  it("blocks an employee who misses the comprehensive report", () => {
    const w = makeWeek(LINES.slice(0, 4));
    expect(review(w).blockers.join()).toContain("1111AA");
  });

  it("blocks two files with the same days of one employee, only inside the week", () => {
    const file = (name, key) => ({ agentId: "1111aa", file: name, days: [{ key }] });
    const twice = (key) => review(makeWeek(), { reports: [file("a.pdf", key), file("b.pdf", key)] }).blockers;
    expect(twice(20261203)).toHaveLength(1);
    expect(twice(20261201)).toEqual([]);
  });
});

describe("previous week", () => {
  const days = (from, to, codes) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, codes]));
  const store = { 202611: days(26, 30, { "1111aa": 10, "9999zz": 1 }), 202612: days(1, 2, { "1111aa": 5 }) };

  it("adds the saved days across months without the manager's sign", () => {
    expect(previousWeek(store, 20261203, [{ key: "1111aa" }], (code) => code === "9999zz")).toEqual({ total: 60, strangers: [] });
  });

  it("names a sign that is in the saved total but has no report this week", () => {
    expect(previousWeek(store, 20261203, [{ key: "1111aa" }], () => false)).toEqual({ total: 65, strangers: ["9999ZZ"] });
  });

  it("is unknown when a day is missing, and then there is no ratio", () => {
    expect(previousWeek({ 202612: store[202612] }, 20261203, [], () => false)).toBeNull();
    expect(change(10, null)).toBeNull();
    expect(change(75, 100)).toBe(-0.25);
  });
});

describe("weekly workbook", () => {
  beforeAll(() => vi.stubGlobal("ExcelJS", ExcelJS));
  afterAll(() => vi.unstubAllGlobals());

  it("keeps cheques under وابس and sums every employee, on one A4 page", () => {
    const wb = buildWeeklyWorkbook({ report: makeWeek(), previous: 701, office: "المكتب", supervisor: "مشرف" });
    const ws = wb.worksheets[0];
    expect(ws.pageSetup).toMatchObject({ paperSize: 9, fitToWidth: 1, fitToHeight: 1 });
    expect(ws.getCell("G5").value).toBe("وابس");
    expect([4, 5, 6, 7].map((c) => ws.getCell(6, c).value)).toEqual([100, 0, 0, 250.5]);
    expect(ws.getCell("D7").value).toEqual({ formula: "SUM(D6:D6)", result: 100 });
    expect(ws.getCell("H7").value.result).toBe(350.5);
    const cells = [];
    ws.eachRow((r) => r.eachCell((c) => cells.push(c)));
    expect(cells.find((c) => c.value?.formula?.includes("/B")).value.result).toBe(-0.5);
  });
});
