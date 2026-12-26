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

  it("flags reports that have only some transactions without FOP", () => {
    const partial = report([txn("01/08/2026", "10"), txn("01/08/2026", "5", "")]);
    expect(aggregateAgents([partial]).missingFop).toEqual(["MRA01"]);
  });

  it("lists covered months in order", () => {
    const july = report([txn("31/07/2026", "10")]);
    expect(coveredMonths([first, july]).map((m) => m.label)).toEqual(["يوليو 2026", "أغسطس 2026"]);
  });
});
