import { describe, expect, it } from "vitest";
import {
  compareMonth,
  mergeArchives,
  parseArchive,
  readBackup,
  recordStatus,
  reviewMonth,
  toBackup,
  toRecord,
} from "./closeEngine";
import { addAgency } from "../annual/agencyStore";
import { parseAnnualSheet } from "../annual/annualEngine";
import { parseAgentFopLines } from "../../lib/parsers";
import { MONTH_KEYS } from "../../lib/format";

const report = (agent, file, rows, printed) => ({
  ...parseAgentFopLines([
    `AgentID: ${agent}`,
    ...rows.map(([date, amount]) => `${date} 10:15:00 AB12CD BNQ101 MJI-BEN OK LYD 0 ${amount} MMM`),
    ...(printed === undefined ? [] : [`01/01/1900 Total MMM 0 ${printed}`]),
  ]),
  file,
});

const template = () => ({
  ...parseAnnualSheet([
    ["ALL SALES 2026"],
    ["Name", "Sine Code", ...MONTH_KEYS, "TOTAL", "%"],
    ["Ali", "MRA01", ...Array(6).fill(null), 80, ...Array(5).fill(null), 80, 1],
    ["Sara", "MRA02", ...Array(12).fill(null), 0, 0],
  ]),
  sheetName: "Sheet1",
});

const ali = () => report("MRA01", "ali.pdf", [["01/08/2026", "100"]], "100");
const sara = () => report("MRA02", "sara.pdf", [["02/08/2026", "50"]], "50");
const statuses = (review) => Object.fromEntries(review.checklist.map((c) => [c.code, c.status]));

describe("reviewMonth", () => {
  it("passes a complete month", () => {
    const review = reviewMonth({ reports: [ali(), sara()], template: template() });
    expect(review.month).toMatchObject({ key: "2026-08", label: "أغسطس 2026" });
    expect(review.blockers).toEqual([]);
    expect(review.warnings).toEqual([]);
    expect(review.total).toBe(150);
    expect(statuses(review)).toEqual({ MRA01: "ok", MRA02: "ok" });
    expect(review.checklist[0].name).toBe("Ali");
  });

  it("names missing employees, from the annual file or the last closed month", () => {
    const fromFile = reviewMonth({ reports: [ali()], template: template() });
    expect(statuses(fromFile).MRA02).toBe("missing");
    expect(fromFile.warnings.join()).toContain("Sara");

    const fromArchive = reviewMonth({ reports: [ali()], expected: [{ code: "MRA09", name: "Omar" }] });
    expect(fromArchive.warnings.join()).toContain("Omar");
  });

  it("flags totals that do not match and codes the annual file does not know", () => {
    const review = reviewMonth({
      reports: [
        report("MRA01", "a.pdf", [["01/08/2026", "100"]], "130"),
        report("MRA77", "x.pdf", [["01/08/2026", "10"]]),
        sara(),
      ],
      template: template(),
    });
    expect(statuses(review)).toEqual({ MRA01: "check", MRA77: "unknown", MRA02: "ok" });
    expect(review.warnings).toHaveLength(3);
    // تقرير المبيعات 160 والملف السنوي 190: المشرف يجب أن يعرف قبل التسليم.
    expect(review.warnings.some((w) => w.includes("160.00") && w.includes("190.00"))).toBe(true);
  });

  it("blocks mixed months, clashing reports and unreadable files", () => {
    const mixed = reviewMonth({ reports: [ali(), report("MRA02", "s.pdf", [["01/07/2026", "5"]])] });
    expect(mixed.month).toBeNull();
    expect(mixed.blockers).toHaveLength(1);

    const clash = reviewMonth({ reports: [ali(), report("MRA01", "b.pdf", [["01/08/2026", "7"]])] });
    expect(clash.blockers).toHaveLength(1);
    expect(statuses(clash)).toEqual({ MRA01: "blocked" });

    expect(reviewMonth({ reports: [ali()], failed: ["bad.pdf"] }).blockers).toEqual(["bad.pdf"]);
  });

  it("warns when the annual file belongs to another year", () => {
    const old = { ...template(), aoa: [["ALL SALES 2025"], ...template().aoa.slice(1)] };
    expect(reviewMonth({ reports: [ali(), sara()], template: old }).warnings.join()).toContain("2025");
  });
});

describe("archive", () => {
  const record = (closedAt) => toRecord(reviewMonth({ reports: [ali(), sara()] }), "مشرف", closedAt);

  it("survives a backup round trip", () => {
    const archive = { "2026-08": record("2026-09-01T00:00:00.000Z") };
    expect(readBackup(toBackup(archive))).toEqual(archive);
  });

  it("rejects foreign files and drops damaged months", () => {
    expect(() => readBackup("{}")).toThrow();
    expect(() => readBackup("not json")).toThrow();
    expect(parseArchive('{"2026-13":{"total":1,"agents":[]},"2026-01":{"total":"x","agents":[]}}')).toEqual({});
    expect(parseArchive(null)).toEqual({});
  });

  it("keeps the most recent closing when merging", () => {
    const older = { "2026-08": record("2026-09-01T00:00:00.000Z") };
    const newer = { "2026-08": { ...record("2026-09-05T00:00:00.000Z"), total: 1 } };
    expect(mergeArchives(older, newer)["2026-08"].total).toBe(1);
    expect(mergeArchives(newer, older)["2026-08"].total).toBe(1);
  });
});

describe("compareMonth", () => {
  it("reads the previous month from the annual file when it is not archived", () => {
    const t = template();
    const review = reviewMonth({ reports: [ali(), sara()], template: t });
    const cmp = compareMonth({ review, archive: {}, template: t });
    expect(cmp.previous).toEqual({ label: "يوليو 2026", total: 80 });
    expect(cmp.lastYear).toBeNull();
    expect(cmp.rows[0]).toMatchObject({ code: "MRA01", now: 100, previous: 80 });
  });

  it("crosses the year boundary", () => {
    const review = reviewMonth({ reports: [report("MRA01", "a.pdf", [["05/01/2027", "10"]])] });
    const december = { label: "ديسمبر 2026", total: 40, agents: [{ code: "MRA01", name: "Ali", total: 40 }] };
    expect(compareMonth({ review, archive: { "2026-12": december } }).previous.total).toBe(40);
  });
});

describe("matching the comprehensive report", () => {
  // حجوزات ورموز وهمية.
  const txnsOf = (reports) =>
    new Map(reports.map((r) => [r, r.days.map((d) => ({ rloc: "AB12CD", day: { display: d.date }, amount: d.total }))]));
  const agency = (sales, from = 20260801, to = 20260831) => ({
    from,
    to,
    warnings: [],
    txns: sales.map(([key, agentId, amount]) => ({ key, agentId, amount, currency: "LYD", rloc: "AB12CD", date: "" })),
  });
  const full = [[20260801, "MRA01", 100], [20260802, "MRA02", 50]];
  const run = (sales, more = {}, period = []) => {
    const reports = [ali(), sara()];
    return reviewMonth({ reports, agency: agency(sales, ...period), txnsOf: txnsOf(reports), ...more });
  };

  it("passes a month that matches it", () => {
    const review = run(full);
    expect(review.blockers).toEqual([]);
    expect(review.warnings).toEqual([]);
    expect(review.match).toMatchObject({ diff: 0, full: true });
  });

  it("stops the closing when an agent differs", () => {
    const review = run([full[0], [20260802, "MRA02", 55]]);
    expect(review.blockers).toHaveLength(1);
    expect(review.blockers[0]).toContain("MRA02");
    expect(statuses(review).MRA02).toBe("different");
  });

  it("asks about a sign without a report, unless it is the station manager's", () => {
    const sales = [...full, [20260803, "MGR99", 5]];
    expect(run(sales).warnings.join()).toContain("MGR99");
    const known = run(sales, { managerSign: "mgr99" });
    expect(known.warnings).toEqual([]);
    expect(known.match.diff).toBe(5);
  });

  it("refuses one for another month and says which days a short one covers", () => {
    expect(run(full, {}, [20260701, 20260731]).blockers.join()).toContain("لا يغطي");
    expect(run(full, {}, [20260801, 20260815]).warnings.join()).toContain("15");
  });

  it("uses the month out of a yearly one, and the stored figures when none is uploaded", () => {
    expect(run([...full, [20260901, "MRA01", 900]], {}, [20260101, 20261231])).toMatchObject({ blockers: [], warnings: [] });
    const stored = addAgency({}, agency(full));
    const review = reviewMonth({ reports: [ali(), sara()], stored });
    expect(review.match).toMatchObject({ saved: true, status: "matched", diff: 0 });
    expect(recordStatus(toRecord(review, ""), stored)).toBe("matched");
    expect(recordStatus(toRecord(review, ""), {})).toBe("none");
  });
});
