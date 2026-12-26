import { describe, expect, it } from "vitest";
import {
  carryUnits,
  generateSchedule,
  makeUnit,
  nextMonth,
  shortLabel,
  validateUnits,
} from "./scheduleEngine";
import { parseLastRoster, parseNameList } from "./useScheduleData";
import { fitToPage } from "../../lib/exporters";

const trio = () => [makeUnit("أحمد", "morning"), makeUnit("أحمد علي", "evening"), makeUnit("سالم", "off")];

describe("schedule load", () => {
  it("does not confuse a name with a longer name that contains it", () => {
    const { load } = generateSchedule({ year: 2026, month: 8, units: trio() });
    // 20 نوبة لكل وحدة، ناقص صباحات الجمعة (4 و11 و18 و25 سبتمبر) لأن المكتب مغلق.
    expect(load.map((u) => u.shifts)).toEqual([18, 19, 19]);
    expect(load.every((u) => u.shifts + u.offDays === 30)).toBe(true);
  });
});

describe("validateUnits", () => {
  it("rejects a person placed in two units", () => {
    const units = [makeUnit("أحمد / علي", "morning"), makeUnit("علي", "evening"), makeUnit("سالم", "off")];
    expect(validateUnits(units).join()).toContain("علي");
  });

  it("requires every starting position, so no day is left uncovered", () => {
    const units = trio();
    expect(validateUnits([...units, makeUnit("منى", "morning")])).toEqual([]);
    expect(validateUnits(units.map((u) => ({ ...u, shift: "morning" })))).toHaveLength(2);
  });
});

describe("carryUnits", () => {
  it.each([
    { year: 2026, month: 10 },
    { year: 2026, month: 11 },
    { year: 2028, month: 1 },
  ])("continues the rotation after $year-$month", (from) => {
    const units = trio();
    const lastDay = generateSchedule({ ...from, units }).rows.at(-1);
    const to = nextMonth(from);
    const firstDay = generateSchedule({ ...to, units: carryUnits(units, from, to) }).rows[0];
    expect(firstDay).toMatchObject({
      evening: lastDay.morning,
      off: lastDay.evening,
      morning: lastDay.off,
    });
  });

  it("goes back to the same positions", () => {
    const units = trio();
    const nov = { year: 2026, month: 10 };
    const jan = { year: 2027, month: 0 };
    expect(carryUnits(carryUnits(units, nov, jan), jan, nov)).toEqual(units);
  });
});

describe("shortLabel", () => {
  it("shortens shared units only and keeps compound first names", () => {
    expect(shortLabel("سالم محمد")).toBe("سالم محمد");
    expect(shortLabel("سالم محمد / عبد السلام علي")).toBe("سالم / عبد السلام");
  });
});

describe("stored data", () => {
  it("survives corrupted or unexpected content", () => {
    expect(parseNameList(null)).toEqual([]);
    expect(parseNameList("{oops")).toEqual([]);
    expect(parseNameList('{"a":1}')).toEqual([]);
    expect(parseNameList('[null,{"id":1,"name":"علي"}]')).toEqual([{ id: 1, name: "علي" }]);
    expect(parseLastRoster("[]")).toBeNull();
    expect(parseLastRoster('{"year":2026,"month":10,"units":[{"label":"x","shift":"night"}]}')).toBeNull();
  });
});

describe("fitToPage", () => {
  it("always fits one page, whatever the sheet height", () => {
    const tall = fitToPage(794, 2400, 210, 297);
    expect(tall.h).toBeCloseTo(297);
    expect(tall.w).toBeLessThan(210);
    expect(tall.x * 2 + tall.w).toBeCloseTo(210);
    expect(fitToPage(794, 1123, 210, 297).w).toBeCloseTo(210, 0);
  });
});
