import { describe, expect, it } from "vitest";
import {
  aggregateAgents,
  coveredMonths,
  dropDuplicateReports,
  parseAgentFopLines,
  reportWarnings,
  reportsOverlap,
} from "./parsers";

const txn = (date, amount, tail = "MMM") =>
  `${date} 10:15:00 AB12CD BNQ101 MJI-BEN OK LYD 0 ${amount} ${tail}`.trim();

const report = (rows, totals = []) =>
  parseAgentFopLines([
    "AgentID: MRA01",
    "Range from: 01/08/2026 to 31/08/2026",
    ...rows,
    ...totals.map(([code, value]) => `01/01/1900 Total ${code} 0 ${value}`.replace("  ", " ")),
  ]);

describe("parseAgentFopLines", () => {
  it("groups transactions by day and payment method", () => {
    const r = report([
      txn("02/08/2026", "100.50"),
      txn("01/08/2026", "200", "QQQ"),
      txn("01/08/2026", "-50", "MMR"),
    ]);
    expect(r.agentId).toBe("MRA01");
    expect(r.days.map((d) => d.date)).toEqual(["01/08/2026", "02/08/2026"]);
    expect(r.days[0]).toMatchObject({ QQQ: 200, MMR: -50, total: 150 });
  });

  it("reads amounts with thousands separators", () => {
    const r = report([txn("01/08/2026", "1,234.50")]);
    expect(r.dailyTotal).toBe(1234.5);
    expect(r.skipped).toBe(0);
  });

  it("reads the amount when extra columns follow FOP", () => {
    const r = report([txn("01/08/2026", "75.25", "MMM PAY123 0912345678")]);
    expect(r.dailyTotal).toBe(75.25);
  });

  it("counts transactions whose amount cannot be read", () => {
    const r = report([txn("01/08/2026", "100"), txn("01/08/2026", "80", "XYZ")]);
    expect(r.skipped).toBe(1);
    expect(reportWarnings([r])).toHaveLength(1);
  });

  it("falls back to the transactions when no totals are printed", () => {
    const r = report([txn("01/08/2026", "100"), txn("02/08/2026", "20")]);
    expect(r.totals.GRAND).toBe(120);
    expect(r.reportedTotal).toBeNull();
  });

  it("warns when transactions do not add up to the printed total", () => {
    const ok = report([txn("01/08/2026", "100")], [["MMM", "100.00"]]);
    const bad = report([txn("01/08/2026", "100")], [["MMM", "180.00"]]);
    expect(reportWarnings([ok])).toEqual([]);
    expect(reportWarnings([bad])[0]).toContain("180.00");
  });
});

describe("refunds (MMR)", () => {
  const row = (date, time, rloc, amount, fop) =>
    `${date} ${time} ${rloc} BNQ101 MJI-BEN OK LYD 0 ${amount} ${fop}`;
  const totalsOf = (r) => {
    const { cash, check, total } = aggregateAgents([r]).totals;
    return { cash, check, total };
  };

  it("deducts a later refund from cash, on the refund day, when the booking was paid in cash", () => {
    const r = report([
      row("01/08/2026", "10:00:00", "AAA111", "1000", "MMM"),
      row("01/08/2026", "11:00:00", "AAA111", "-1000", "MMM"),
      row("01/08/2026", "12:00:00", "AAA111", "1000", "MMM"),
      row("01/08/2026", "13:00:00", "BBB222", "300", "QQQ"),
      row("02/08/2026", "09:00:00", "AAA111", "-1000", "MMR"),
    ], [["MMM", "1000"], ["MMR", "-1000"], ["QQQ", "300"]]);
    const { rows } = aggregateAgents([r]);
    expect(rows[0]).toMatchObject({ cash: 1000, check: 300, total: 1300 });
    expect(rows[1]).toMatchObject({ cash: -1000, check: 0, total: -1000 });
    expect(r.net).toEqual({ cash: 0, check: 300 });
    expect(reportWarnings([r])).toEqual([]);
  });

  it("shows the net when part of a sale is refunded the same day", () => {
    const r = report([
      row("01/08/2026", "10:00:00", "AAA111", "1000", "QQQ"),
      row("01/08/2026", "11:00:00", "AAA111", "-500", "MMR"),
    ]);
    expect(totalsOf(r)).toEqual({ cash: 0, check: 500, total: 500 });
  });

  it("shows a plain zero when a day cancels out", () => {
    const r = report([
      txn("01/08/2026", "858", "QQQ"), txn("01/08/2026", "377.39", "QQQ"),
      txn("01/08/2026", "858", "QQQ"), txn("01/08/2026", "377.39", "QQQ"),
      txn("01/08/2026", "-858", "QQQ"), txn("01/08/2026", "-377.39", "QQQ"),
      txn("01/08/2026", "-858", "QQQ"), txn("01/08/2026", "-377.39", "QQQ"),
    ]);
    expect(Object.is(aggregateAgents([r]).rows[0].check, 0)).toBe(true);
  });

  it("ignores a payment that was already voided", () => {
    const r = report([
      row("01/08/2026", "10:00:00", "AAA111", "400", "MMM"),
      row("01/08/2026", "11:00:00", "AAA111", "-400", "MMM"),
      row("01/08/2026", "12:00:00", "AAA111", "400", "QQQ"),
      row("02/08/2026", "09:00:00", "AAA111", "-400", "MMR"),
    ]);
    expect(totalsOf(r)).toEqual({ cash: 0, check: 0, total: 0 });
  });

  it("uses the matching amount when a booking was paid both ways", () => {
    const r = report([
      row("01/08/2026", "10:00:00", "AAA111", "400", "MMM"),
      row("01/08/2026", "10:00:00", "AAA111", "250", "QQQ"),
      row("02/08/2026", "09:00:00", "AAA111", "-250", "MMR"),
    ]);
    expect(totalsOf(r)).toEqual({ cash: 400, check: 0, total: 400 });
  });

  it("warns instead of guessing when the original payment is unknown", () => {
    const r = report([
      row("01/08/2026", "10:00:00", "AAA111", "400", "MMM"),
      row("02/08/2026", "09:00:00", "ZZZ999", "-150", "MMR"),
    ]);
    expect(totalsOf(r)).toEqual({ cash: 400, check: 0, total: 250 });
    expect(reportWarnings([r])).toHaveLength(1);
    expect(reportWarnings([r])[0]).toContain("ZZZ999");
    expect(aggregateAgents([r]).missingFop).toEqual([]);
  });
});

describe("combining reports", () => {
  const first = report([txn("01/08/2026", "0.1"), txn("01/08/2026", "0.2")]);
  const second = report([txn("20/08/2026", "10")]);

  it("drops identical copies only", () => {
    const { unique, duplicates } = dropDuplicateReports([first, { ...first, file: "copy.pdf" }, second]);
    expect(unique).toHaveLength(2);
    expect(duplicates.map((d) => d.file)).toEqual(["copy.pdf"]);
  });

  it("detects shared days", () => {
    expect(reportsOverlap(first, first)).toBe(true);
    expect(reportsOverlap(first, second)).toBe(false);
  });

  it("aggregates without floating point residue", () => {
    expect(aggregateAgents([first]).rows[0].cash).toBe(0.3);
  });

  it("lists every day of the month, with zeros on days without sales", () => {
    const { rows, salesDays, totals } = aggregateAgents([first, second]);
    expect(rows).toHaveLength(31);
    expect(rows[0]).toMatchObject({ date: "01/08/2026", total: 0.3 });
    expect(rows[1]).toEqual({
      key: 20260802, date: "02/08/2026", cash: 0, check: 0, wps: 0, other: 0, total: 0,
    });
    expect(rows[19]).toMatchObject({ date: "20/08/2026", total: 10 });
    expect(rows[30].date).toBe("31/08/2026");
    expect(salesDays).toBe(2);
    expect(totals.total).toBe(10.3);
  });

  it("follows the length of each month, leap years included", () => {
    const count = (date) => aggregateAgents([report([txn(date, "10")])]).rows.length;
    expect(["05/02/2026", "05/02/2028", "05/09/2026"].map(count)).toEqual([28, 29, 30]);
    expect(aggregateAgents([]).rows).toEqual([]);
  });

  it("flags reports that have only some transactions without FOP", () => {
    const partial = report([txn("01/08/2026", "10"), txn("01/08/2026", "5", "")]);
    expect(aggregateAgents([partial]).missingFop).toEqual(["MRA01"]);
  });

  it("lists covered months in order", () => {
    const july = report([txn("31/07/2026", "10")]);
    expect(coveredMonths([first, july]).map((m) => m.label)).toEqual(["يوليو 2026", "أغسطس 2026"]);
  });
});
