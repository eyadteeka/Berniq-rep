import { describe, expect, it } from "vitest";
import { isAgencyReport, readAgencyReport, reconcile } from "./agencyReport";

// أرقام وحجوزات ورموز وهمية.
const COLUMNS = "Flt# Flight Date Status Face-Value A6 YQ Total Tax Comm. Net Fare W/Tax TKT";
const ticket = ({ rloc, net, agent, date = "01/12/2026", status = "ETKT" }) => [
  `215 ${date}`,
  `TEST/PASSENGERMR ${rloc} MRA-TUN (K) NB0121 05/12/2026 ${status} ${net} 0 0 0 0 ${net} 0 ${agent}`.trim(),
  "2300000001/1 10:15:00",
];
const totals = (currency, value) => [`TOTALS for ${currency} 9.00 0.00 0.00 0.00 0.00 ${value} 0.00`, "Refund", "0.00", "Total"];
const agencyLines = (lyd, printed, extra = []) => [
  "Berniq Airways",
  "Agency Sales & Commission Report",
  "Office: TEST Office Code: TST001 Start Date: 01-Dec-2026 End Date: 30-Dec-2026",
  COLUMNS,
  "Currency LYD",
  ...lyd.flatMap(ticket),
  ...totals("LYD", printed),
  ...extra,
];
const own = (agentId, rows, more = {}) => ({
  agentId,
  total: rows.reduce((s, [, amount]) => s + amount, 0),
  from: 20261201,
  to: 20261230,
  txns: rows.map(([rloc, amount]) => ({ rloc, amount, date: "01/12/2026" })),
  ...more,
});

describe("readAgencyReport", () => {
  it("reads the net fare, agent and period, and not the passenger name", () => {
    const lines = agencyLines([{ rloc: "AA1BB2", net: "1,234.50", agent: "1111AA" }], "1,234.50");
    expect(isAgencyReport(lines)).toBe(true);
    const r = readAgencyReport(lines);
    expect(r).toMatchObject({ from: 20261201, to: 20261230, printed: { LYD: 1234.5 }, skipped: 0 });
    expect(r.txns).toEqual([
      {
        rloc: "AA1BB2",
        route: "MRA-TUN",
        status: "ETKT",
        ticket: "2300000001",
        key: 20261201,
        date: "01/12/2026",
        currency: "LYD",
        amount: 1234.5,
        agentId: "1111AA",
      },
    ]);
  });

  it("reads a ticket whose date or number is printed on its data row", () => {
    const row = (rloc, between, net) =>
      `TEST/PASSENGERMR ${rloc} MRA-TUN () ${between}NB0121 05/12/2026 XSBG ${net} 0 0 0 0 ${net} 0 1111AA`;
    const lines = agencyLines([{ rloc: "AA1BB2", net: "100", agent: "1111AA" }], "160");
    lines.splice(
      lines.findIndex((l) => l.startsWith("TOTALS")),
      0,
      row("CC3DD4", "215 02/12/2026 ", "20"),
      "2300000002/1 11:00:00",
      "215 03/12/2026",
      row("EE5FF6", "2300000003/1 12:00:00 ", "30"),
      row("GG7HH8", "215 2300000004/1 04/12/2026 13:00:00 ", "10"),
    );
    const r = readAgencyReport(lines);
    expect(r.warnings).toEqual([]);
    expect(r.txns.map((t) => [t.rloc, t.key, t.ticket, t.amount])).toEqual([
      ["AA1BB2", 20261201, "2300000001", 100],
      ["CC3DD4", 20261202, "2300000002", 20],
      ["EE5FF6", 20261203, "2300000003", 30],
      ["GG7HH8", 20261204, "2300000004", 10],
    ]);
  });

  it("does not give a ticket the date of the one before it", () => {
    const lines = agencyLines(
      [
        { rloc: "AA1BB2", net: "100", agent: "1111AA" },
        { rloc: "CC3DD4", net: "20", agent: "1111AA", date: "02/12/2026" },
      ],
      "120",
    ).filter((l) => l !== "215 02/12/2026");
    const r = readAgencyReport(lines);
    expect(r.skipped).toBe(1);
    expect(r.txns).toHaveLength(1);
    expect(r.warnings).toHaveLength(2);
  });

  it("refuses a copy whose last columns are cut off", () => {
    const lines = agencyLines([{ rloc: "AA1BB2", net: "10", agent: "" }], "10").map((l) =>
      l === COLUMNS ? "Flt# Flight Date Status Face-Value A6" : l,
    );
    expect(() => readAgencyReport(lines)).toThrow("مقصوص");
  });

  it("counts rows it cannot read and warns when the rows miss the printed total", () => {
    const r = readAgencyReport(
      agencyLines([{ rloc: "AA1BB2", net: "10", agent: "1111AA" }, { rloc: "AA1BB3", net: "5", agent: "" }], "15"),
    );
    expect(r.skipped).toBe(1);
    expect(reconcile(r, []).warnings).toHaveLength(2);
  });
});

describe("reconcile", () => {
  const agency = readAgencyReport(
    agencyLines(
      [
        { rloc: "AA1BB2", net: "100", agent: "1111AA" },
        { rloc: "AA1BB2", net: "-100", agent: "1111AA", status: "VOID" },
        { rloc: "CC3DD4", net: "50.25", agent: "1111AA" },
        { rloc: "EE5FF6", net: "29.5", agent: "9999ZZ", date: "08/12/2026" },
      ],
      "79.75",
      ["Currency TND", ...ticket({ rloc: "GG7HH8", net: "20", agent: "1111AA" }), ...totals("TND", "20.00")],
    ),
  );
  const matching = [["AA1BB2", 100], ["AA1BB2", -100], ["CC3DD4", 50.25], ["GG7HH8", 20]];

  it("matches an agent and explains the rest by the sign without a report", () => {
    const m = reconcile(agency, [own("1111aa", matching)]);
    expect(m.warnings).toEqual([]);
    expect(m).toMatchObject({ total: 99.75, reported: 70.25, diff: 29.5 });
    expect(m.agents).toMatchObject([
      { agentId: "1111AA", status: "matched", diff: 0 },
      { agentId: "9999ZZ", status: "missing", diff: 29.5, gaps: [{ rloc: "EE5FF6", date: "08/12/2026", agency: 29.5 }] },
    ]);
  });

  it("adds other currencies to the total at the value the system recorded", () => {
    expect(reconcile(agency, []).foreign).toEqual([{ currency: "TND", amount: 20 }]);
  });

  it("names the bookings behind a difference", () => {
    const [agent] = reconcile(agency, [own("1111aa", [...matching.slice(0, 3), ["GG7HH8", 25]])]).agents;
    expect(agent).toMatchObject({ status: "different", diff: -5 });
    expect(agent.gaps).toEqual([{ rloc: "GG7HH8", date: "01/12/2026", agency: 20, report: 25 }]);
  });

  it("does not call two errors that cancel out a match", () => {
    const rows = [...matching.slice(0, 2), ["CC3DD4", 40.25], ["GG7HH8", 30]];
    const [agent] = reconcile(agency, [own("1111aa", rows)]).agents;
    expect(agent).toMatchObject({ status: "different", diff: 0 });
    expect(agent.gaps).toHaveLength(2);
  });

  it("flags a report for another period and one that is not in the comprehensive report", () => {
    const m = reconcile(agency, [own("1111aa", matching.slice(2), { to: 20261228 }), own("2222bb", [["ZZ9ZZ9", 7]])]);
    expect(m.agents.find((a) => a.agentId === "1111AA").samePeriod).toBe(false);
    expect(m.agents.find((a) => a.agentId === "2222BB")).toMatchObject({ status: "different", agency: 0, diff: -7 });
  });
});
