import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSchedule, makeUnit, validateUnits } from "./scheduleEngine";
import { readStoredList } from "./useScheduleData";
import { pageSlices } from "../../lib/exporters";

describe("schedule load", () => {
  it("does not confuse a name with a longer name that contains it", () => {
    const units = [makeUnit("أحمد", "morning"), makeUnit("أحمد علي", "evening"), makeUnit("سالم", "off")];
    const { load } = generateSchedule({ year: 2026, month: 8, units });
    expect(load.map((u) => u.shifts)).toEqual([20, 20, 20]);
    expect(load.every((u) => u.shifts + u.offDays === 30)).toBe(true);
  });

  it("rejects a person placed in two units", () => {
    const units = [makeUnit("أحمد / علي", "morning"), makeUnit("علي", "evening"), makeUnit("سالم", "off")];
    expect(validateUnits(units).join()).toContain("علي");
  });
});

describe("readStoredList", () => {
  afterEach(() => vi.unstubAllGlobals());

  // بديل صريح: إصدارات Node الحديثة تحجب localStorage الخاص بـ jsdom.
  const withStored = (value) => {
    vi.stubGlobal("localStorage", { getItem: () => value });
    return readStoredList("k");
  };

  it("survives corrupted or unexpected content", () => {
    expect(withStored(null)).toEqual([]);
    expect(withStored("{oops")).toEqual([]);
    expect(withStored('{"a":1}')).toEqual([]);
    expect(withStored('[null,{"id":1,"name":"علي"}]')).toEqual([{ id: 1, name: "علي" }]);
  });
});

describe("pageSlices", () => {
  it("cuts at row ends and covers everything exactly once", () => {
    expect(pageSlices(250, 100, [40, 90, 130, 180, 220])).toEqual([[0, 90], [90, 180], [180, 250]]);
  });

  it("cuts at the page end when no row ends inside the page", () => {
    expect(pageSlices(150, 100, [])).toEqual([[0, 100], [100, 150]]);
  });
});
