import { beforeEach, describe, expect, it, vi } from "vitest";
import { readStored, writeStored } from "../../lib/storage";
import { parseArchive } from "../close/closeEngine";
import { STORES, backupStatus, createBackup, readBackupFile, restoreBackup } from "./backup";

// أرقام وأسماء وهمية.
const month = (key, total, closedAt) => ({
  key, year: 2026, index: Number(key.slice(5)) - 1, label: "", closedAt, supervisor: "", total, cash: total, check: 0,
  agents: [{ code: "1111aa", name: "موظف", total }],
});
const august = { "2026-08": month("2026-08", 100, "2026-09-01T00:00:00.000Z") };
const DATA = {
  month_archive: august,
  annual_ledger: {
    years: { 2026: { people: [{ code: "1111aa", name: "موظف" }], cells: { "1111aa": { 7: { days: { 1: 100 }, amount: null, from: "report" } } } } },
    pending: [],
  },
  stored_reports: [{ agentId: "1111aa", totals: { GRAND: 100 }, net: { cash: 100, check: 0 }, days: [{ key: 20260801, cash: 100, check: 0, total: 100 }] }],
  agency_months: { 202608: { 1: { "1111aa": 100 } } },
  schedule_employees: [{ id: 1, name: "موظف" }],
  schedule_offices: [{ id: 5, name: "مكتب" }],
  schedule_last: { year: 2026, month: 7, units: ["morning", "evening", "off"].map((shift) => ({ label: shift, shift })) },
  sheet_info: { office: "airport", customOffice: "", supervisor: "مشرف" },
  manager_sign: "9999ZZ",
};
const parserOf = (key) => STORES.find((s) => s.key === key).parse;
const stored = (key) => readStored(key, parserOf(key));
const wipe = () => {
  localStorage.clear();
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
  STORES.forEach(({ key, parse }) => writeStored(key, parse(null)));
  writeStored("last_backup", null);
};
const fill = () => Object.entries(DATA).forEach(([key, value]) => writeStored(key, parserOf(key)(JSON.stringify(value))));

beforeEach(wipe);

describe("full backup", () => {
  it("covers every store and brings all of them back on an empty browser", () => {
    expect(Object.keys(DATA).sort()).toEqual(STORES.map((s) => s.key).sort());
    fill();
    const before = STORES.map(({ key }) => stored(key));
    const file = createBackup();
    wipe();
    expect(backupStatus()).toBe("empty");

    const backup = readBackupFile(file);
    expect(backup.content).toContain("أشهر مقفلة: 1");
    expect(restoreBackup(backup)).toBe(true);
    expect(STORES.map(({ key }) => stored(key))).toEqual(before);
    expect(JSON.parse(localStorage.getItem("manager_sign"))).toBe("9999ZZ");
    expect(backupStatus()).toBe("saved");
  });

  it("refuses foreign and damaged files before changing anything", () => {
    fill();
    const file = JSON.parse(createBackup());
    file.data.month_archive["2026-08"].total = "x";
    expect(() => readBackupFile(JSON.stringify(file))).toThrow("أشهر مقفلة");
    expect(() => readBackupFile("{}")).toThrow();
    expect(() => readBackupFile("junk")).toThrow();
    expect(stored("month_archive")).toEqual(parseArchive(JSON.stringify(august)));
  });

  it("puts the old data back when the browser refuses part of the restore", () => {
    fill();
    const backup = readBackupFile(createBackup());
    backup.values.month_archive = {};
    backup.values.stored_reports = [];
    const real = Storage.prototype.setItem;
    let refused = false;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function set(key, value) {
      if (key === "stored_reports" && !refused) {
        refused = true;
        throw new Error("quota");
      }
      real.call(this, key, value);
    });
    expect(restoreBackup(backup)).toBe(false);
    spy.mockRestore();
    expect(Object.keys(stored("month_archive"))).toEqual(["2026-08"]);
    expect(JSON.parse(localStorage.getItem("stored_reports"))).toHaveLength(1);
  });
});

describe("offices", () => {
  it("backs up and restores one office without touching the other", () => {
    fill();
    expect(backupStatus("main:")).toBe("empty");
    writeStored("main:manager_sign", "7777XX");
    const backup = readBackupFile(createBackup("main:", "main"), "main:");
    expect(backup.office).toBe("main");
    expect(backup.values.manager_sign).toBe("7777XX");
    expect(backup.values.month_archive).toEqual({});
    writeStored("main:manager_sign", "");
    restoreBackup(backup, "main:");
    expect(readStored("main:manager_sign", parserOf("manager_sign"))).toBe("7777XX");
    expect(stored("manager_sign")).toBe("9999ZZ");
    expect(backupStatus()).toBe("due");
  });
});

describe("old backup files", () => {
  it("merges an old archive file and keeps the newer closing", () => {
    writeStored("month_archive", august);
    const months = {
      "2026-07": month("2026-07", 70, "2026-08-01T00:00:00.000Z"),
      "2026-08": month("2026-08", 1, "2026-08-31T00:00:00.000Z"),
    };
    restoreBackup(readBackupFile(JSON.stringify({ kind: "berniq-month-archive", version: 1, months })));
    expect(Object.values(stored("month_archive")).map((m) => m.total).sort()).toEqual([100, 70]);
  });

  it("restores an old annual file without touching the other stores", () => {
    writeStored("month_archive", august);
    writeStored("agency_months", DATA.agency_months);
    const file = { kind: "berniq-annual-ledger", version: 1, ledger: DATA.annual_ledger, reports: DATA.stored_reports };
    restoreBackup(readBackupFile(JSON.stringify(file)));
    expect(stored("annual_ledger").years[2026].people).toHaveLength(1);
    expect(stored("agency_months")).toEqual(DATA.agency_months);
    expect(stored("month_archive")).toEqual(august);
  });
});

describe("reminder", () => {
  it("asks at first, stays quiet for a week after a change, then asks again", () => {
    fill();
    expect(backupStatus()).toBe("due");
    createBackup("", "", "2026-12-01T00:00:00.000Z");
    expect(backupStatus("", Date.parse("2026-12-30"))).toBe("saved");
    writeStored("manager_sign", "8888YY");
    expect(backupStatus("", Date.parse("2026-12-03"))).toBe("changed");
    expect(backupStatus("", Date.parse("2026-12-09"))).toBe("due");
  });
});
