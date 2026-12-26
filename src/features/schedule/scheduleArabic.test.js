import { describe, expect, it } from "vitest";
import { ROSTER_HEADERS, generateSchedule, makeUnit, validateUnits } from "./scheduleEngine";

/** يحاكي نموذج المكتب المعتمد (نوفمبر 2026). */
describe("roster matches the approved office form", () => {
  const units = [
    makeUnit("جهاد السعداوي", "morning"),
    makeUnit("إياد تكة", "evening"),
    makeUnit("أيمن علي / مؤيد سالم", "off"),
  ];
  const { rows } = generateSchedule({ year: 2026, month: 10, units });

  it("uses the headers of the form", () => {
    expect(Object.values(ROSTER_HEADERS)).toEqual([
      "اليوم",
      "التاريخ",
      "8:00ص - 3:00م",
      "3:00م - 9:00م",
      "OFF",
    ]);
  });

  it("accepts Arabic names", () => {
    expect(validateUnits(units)).toEqual([]);
  });

  it("rotates day by day like the form", () => {
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({
      weekday: "الأحد",
      date: "01/11/2026",
      morning: "جهاد السعداوي",
      evening: "إياد تكة",
      off: "أيمن / مؤيد",
    });
    expect(rows[1]).toMatchObject({
      morning: "أيمن علي / مؤيد سالم",
      evening: "جهاد السعداوي",
      off: "إياد تكة",
    });
    expect(rows[29]).toMatchObject({ weekday: "الإثنين", morning: "إياد تكة", off: "جهاد السعداوي" });
  });

  it("marks Fridays", () => {
    expect(rows.filter((r) => r.isFriday).map((r) => r.date)).toEqual([
      "06/11/2026",
      "13/11/2026",
      "20/11/2026",
      "27/11/2026",
    ]);
  });
});
