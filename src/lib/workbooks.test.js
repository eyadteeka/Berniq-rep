import ExcelJS from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { FIRST_ROW, buildOfficialWorkbook, officialWorkbookFile } from "./officialWorkbook";
import { columnName, isXlsx, patchWorkbook } from "./xlsxPatch";
import { rosterSheets } from "../features/schedule/rosterWorkbook";
import { generateSchedule, makeUnit } from "../features/schedule/scheduleEngine";
import { salesSheet, salesSheets } from "../features/sales/salesSheet";
import { paymentNotes, paymentShares } from "../features/sales/paymentShares";
import { annualWorkbookSheet } from "../features/annual/annualSheet";
import { parseAnnualSheet } from "../features/annual/annualEngine";
import { emptyLedger, partsFromTemplate, syncParts, templateYear, yearTable } from "../features/annual/ledger";
import { MONTH_KEYS } from "./format";
import { aggregateAgents, parseAgentFopLines } from "./parsers";

// jsdom يستبدل Uint8Array بنسخته، فلا تتعرّف fflate على مخرجات TextEncoder. المتصفح نوع واحد.
vi.hoisted(() => {
  globalThis.Uint8Array = Object.getPrototypeOf(Buffer);
});

beforeAll(() => vi.stubGlobal("ExcelJS", ExcelJS));
afterAll(() => vi.unstubAllGlobals());

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const RED = "FFFF0000";
const color = (cell) => cell.font.color.argb;

async function reopen(data) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  return wb;
}

describe("roster workbook", () => {
  const year = 2026;
  const month = 11;
  const units = [
    makeUnit("أحمد", "morning"),
    makeUnit("أحمد علي", "evening"),
    makeUnit("سالم محمد / منى خالد", "off"),
  ];
  const { rows, load } = generateSchedule({ year, month, units });
  const open = async () => {
    const sheets = rosterSheets({ year, month, units, rows, office: "المكتب", supervisor: "مشرف" });
    return reopen(await buildOfficialWorkbook(sheets, PNG).xlsx.writeBuffer());
  };

  it("matches the printed form: one A4 page, right to left, logo, red Fridays", async () => {
    const ws = (await open()).worksheets[0];
    expect(ws.pageSetup).toMatchObject({ paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 });
    expect(ws.views[0].rightToLeft).toBe(true);
    expect(ws.getImages()).toHaveLength(1);

    const friday = FIRST_ROW + 3;
    expect(ws.getCell(friday, 2).value).toEqual(new Date(Date.UTC(2026, 11, 4)));
    expect([1, 2, 3, 4, 5].map((c) => color(ws.getCell(friday, c)) === RED)).toEqual([
      true, true, true, false, true,
    ]);
    expect(color(ws.getCell(FIRST_ROW, 3))).not.toBe(RED);
    expect(ws.getCell(FIRST_ROW + 30, 2).value).toEqual(new Date(Date.UTC(2026, 11, 31)));
    expect(ws.getCell(FIRST_ROW + 32, 3).value).toContain("مشرف");
  });

  it("counts the shifts of every person, the same as the app", async () => {
    const ws = (await open()).worksheets[1];
    const read = (r) => [ws.getCell(r, 1).value, ws.getCell(r, 4).result, ws.getCell(r, 5).result];
    const [a, b, c] = load.map((u) => [u.shifts, u.offDays]);
    expect([0, 1, 2, 3].map((i) => read(FIRST_ROW + i))).toEqual([
      ["أحمد", ...a],
      ["أحمد علي", ...b],
      ["سالم محمد", ...c],
      ["منى خالد", ...c],
    ]);
  });
});

describe("sales workbook", () => {
  it("writes numbers, dates and live totals that agree across both sheets", async () => {
    const report = (agent, amounts) => ({
      ...parseAgentFopLines([
        `AgentID: ${agent}`,
        ...amounts.map((x, i) => `0${i + 1}/08/2026 10:15:00 AB12CD BNQ101 MJI-BEN OK LYD 0 ${x}`),
      ]),
      file: `${agent}.pdf`,
    });
    const agents = [report("MRA01", ["1,000.10 MMM", "50 QQQ"]), report("MRA02", ["0.20 MMM"])];
    const totals = aggregateAgents(agents);
    const sheets = salesSheets({
      report: totals,
      agents,
      sheet: salesSheet(totals, agents),
      office: "المكتب",
      supervisor: "مشرف",
    });
    const file = await officialWorkbookFile(sheets, PNG);
    const [daily, charts, people] = (await reopen(file)).worksheets;

    expect(daily.getCell(FIRST_ROW, 1).value).toEqual(new Date(Date.UTC(2026, 7, 1)));
    expect(daily.getCell(FIRST_ROW, 2).value).toBe(1000.3);
    expect(daily.getCell(FIRST_ROW + 30, 1).value).toEqual(new Date(Date.UTC(2026, 7, 31)));
    expect(daily.getCell(FIRST_ROW + 30, 6).value).toBe(0);
    expect(daily.getCell(FIRST_ROW + 31, 6)).toMatchObject({ formula: "SUM(F6:F36)", result: 1050.3 });
    expect(people.getCell(FIRST_ROW + 2, 5)).toMatchObject({ formula: "SUM(E6:E7)", result: 1050.3 });

    // صفحة الرسم البياني: رسمان مربوطان بصف المجموع، في صفحة A4 واحدة.
    expect(charts.name).toBe("الرسم البياني");
    expect(charts.pageSetup).toMatchObject({ paperSize: 9, fitToWidth: 1, fitToHeight: 1 });
    const files = unzipSync(file);
    const [columns, donut] = [1, 2].map((n) => strFromU8(files[`xl/charts/chart${n}.xml`]));
    expect(columns).toContain("المبيعات الفعلية - أغسطس 2026");
    ["B", "C", "D", "E"].forEach((col) => expect(columns).toContain(`'المبيعات الفعلية'!$${col}$37`));
    expect(donut).toContain("<c:f>'المبيعات الفعلية'!$B$37:$E$37</c:f>");
    expect(daily.getCell("B37").value).toMatchObject({ formula: "SUM(B6:B36)", result: 1000.3 });
    Object.keys(files)
      .filter((path) => /\.(xml|rels)$/.test(path))
      .forEach((path) => {
        const doc = new DOMParser().parseFromString(strFromU8(files[path]), "application/xml");
        expect(doc.getElementsByTagName("parsererror"), path).toHaveLength(0);
      });
  });

  it("gives each payment method its share, and never hides what cannot be shown", () => {
    const totals = { cash: 750, check: 250, wps: 0, other: 0, total: 1000 };
    const shares = paymentShares(totals);
    expect(shares.items.map((x) => x.share)).toEqual([0.75, 0.25, 0, 0]);
    expect(paymentNotes(shares)).toEqual([]);

    const notes = (change) => paymentNotes(paymentShares({ ...totals, ...change })).join();
    expect(notes({ total: 1100 })).toContain("100.00 لم تُعرف طريقة دفعه");
    expect(notes({ total: 900 })).toContain("ترجيع بقيمة 100.00");
    expect(notes({ check: -50, total: 700 })).toContain("سالب");
    expect(notes({ cash: 0, check: 0, total: 0 })).toContain("بلا مبيعات");
  });
});

describe("patchWorkbook", () => {
  /** ملف سنوي ملوّن، بورقة ثانية ومعادلات وتنسيق شرطي. */
  async function original() {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("ALL");
    ws.addRow(["Name", "Code", "JAN", "FEB", "TOTAL", "%"]);
    ws.addRow(["علي", "A1", 100, null, { formula: "SUM(C2:D2)", result: 100 }, 1]);
    ws.addRow(["منى", "A2"]);
    const fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFCC00" } };
    ["A2", "C2", "E2"].forEach((ref) => {
      ws.getCell(ref).fill = fill;
    });
    ws.getCell("C2").numFmt = "#,##0.00";
    wb.addWorksheet("ملاحظات").getCell("B2").value = "لا تلمسني";
    return new Uint8Array(await wb.xlsx.writeBuffer());
  }

  const updates = [
    { r: 1, c: 3, value: 250.5, keepFormula: false },
    { r: 1, c: 4, value: 350.5, keepFormula: true },
    { r: 1, c: 5, value: 0.7, keepFormula: true },
    { r: 2, c: 3, value: 150, keepFormula: false },
  ];

  it("changes only the requested cells and keeps colours, formulas and other sheets", async () => {
    const before = await original();
    const after = patchWorkbook(before, updates, { percentCol: 5 });
    const wb = await reopen(after);
    const ws = wb.worksheets[0];

    expect(ws.getCell("D2").value).toBe(250.5);
    expect(ws.getCell("D2").numFmt).toBe("#,##0.00");
    expect(ws.getCell("D3").value).toBe(150);
    expect(ws.getCell("E2").value).toMatchObject({ formula: "SUM(C2:D2)", result: 350.5 });
    expect(ws.getCell("E2").fill.fgColor.argb).toBe("FFFFCC00");
    expect(ws.getCell("F2").numFmt).toBe("0.00%");
    expect(ws.getCell("A2").value).toBe("علي");

    const [a, b] = [unzipSync(before), unzipSync(after)];
    expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
    expect(b["xl/worksheets/sheet2.xml"]).toEqual(a["xl/worksheets/sheet2.xml"]);
    expect(strFromU8(b["xl/workbook.xml"])).toContain('fullCalcOnLoad="1"');
  });

  it("drops the stale calculation order and handles prefixed tags and shared formulas", () => {
    const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const file = zipSync({
      "[Content_Types].xml": strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/calcChain.xml" ContentType="x"/></Types>',
      ),
      "xl/workbook.xml": strToU8(
        `<x:workbook xmlns:x="${main}" xmlns:r="${rel}"><x:sheets><x:sheet name="S" sheetId="1" r:id="rId7"/></x:sheets></x:workbook>`,
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="t" Target="/xl/worksheets/data.xml"/><Relationship Id="rId8" Type="t" Target="calcChain.xml"/></Relationships>',
      ),
      "xl/calcChain.xml": strToU8("<calcChain/>"),
      "xl/worksheets/data.xml": strToU8(
        `<x:worksheet xmlns:x="${main}"><x:sheetData><x:row r="1"><x:c r="A1"><x:f t="shared" ref="A1:B1" si="0">1+1</x:f><x:v>2</x:v></x:c><x:c r="B1"><x:f t="shared" si="0"/><x:v>2</x:v></x:c></x:row></x:sheetData></x:worksheet>`,
      ),
    });
    const out = unzipSync(patchWorkbook(file, [{ r: 0, c: 0, value: 9, keepFormula: false }, { r: 4, c: 27, value: 5 }]));
    const sheet = strFromU8(out["xl/worksheets/data.xml"]);

    expect(out["xl/calcChain.xml"]).toBeUndefined();
    expect(strFromU8(out["[Content_Types].xml"])).not.toContain("calcChain");
    expect(strFromU8(out["xl/_rels/workbook.xml.rels"])).not.toContain("calcChain");
    expect(sheet).toContain('<x:c r="A1"><x:v>9</x:v></x:c><x:c r="B1"><x:v>2</x:v></x:c>');
    expect(sheet).toContain('<x:row r="5"><x:c r="AB5"><x:v>5</x:v></x:c></x:row>');
  });

  it("tells xlsx from old xls", async () => {
    expect(isXlsx((await original()).buffer)).toBe(true);
    expect(isXlsx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer)).toBe(false);
    expect([0, 25, 26, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
});

describe("annual workbook", () => {
  it("is editable, one landscape page, and can be imported back unchanged", async () => {
    const template = parseAnnualSheet([
      ["Name", "Sine Code", ...MONTH_KEYS, "TOTAL", "%"],
      ["Ali", "1234AB/GS", 100.25, ...Array(10).fill(null), 50, 0, 0],
      ["Sara", "5678SA/GS", 300, ...Array(11).fill(null), 0, 0],
    ]);
    const { parts, people } = partsFromTemplate(template, 2026, "a.xlsx");
    const { ledger } = syncParts(emptyLedger(), parts, { 2026: people });
    const data = { table: yearTable(ledger, 2026), year: 2026, office: "المكتب", supervisor: "مشرف" };
    const wb = await reopen(await buildOfficialWorkbook([annualWorkbookSheet(data)], PNG).xlsx.writeBuffer());
    const ws = wb.worksheets[0];

    expect(ws.pageSetup).toMatchObject({ paperSize: 9, orientation: "landscape", fitToWidth: 1, fitToHeight: 1 });
    expect(ws.getCell("C6").value).toBe(100.25);
    expect(ws.getCell("D6").value).toBeNull();
    expect(ws.getCell("O6").value).toEqual({ formula: "SUM(C6:N6)", result: 150.25 });
    // المجموع يشمل كل الموظفين في كل الأشهر.
    expect(ws.getCell("N8").value).toEqual({ formula: "SUM(N6:N7)", result: 50 });
    expect(ws.getCell("P7").value.formula).toBe("IF($O$8=0,0,O7/$O$8)");

    const aoa = [];
    ws.eachRow({ includeEmpty: true }, (row, r) => {
      aoa[r - 1] = Array.from({ length: 16 }, (_, c) => row.getCell(c + 1).value);
    });
    const back = parseAnnualSheet(aoa);
    expect(templateYear(back)).toBe(2026);
    expect(back.missingCode).toEqual([]);
    const again = syncParts(ledger, partsFromTemplate(back, 2026, "b.xlsx").parts);
    expect(again).toMatchObject({ added: [], same: 3, conflicts: 0 });
  });
});
