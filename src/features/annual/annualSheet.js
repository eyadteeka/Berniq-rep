import { FIRST_ROW, MONEY, PERCENT, exportOfficialExcel } from "../../lib/officialWorkbook";
import { MONTH_KEYS, money } from "../../lib/format";

const share = (value) => `${(value * 100).toFixed(1)}%`;

/** أعمدة الملف السنوي المعتمد في المكتب، بالإنجليزية ومن اليسار إلى اليمين. */
export const ANNUAL_COLUMNS = [
  { id: "name", header: "MRA Airport Office", width: "12%" },
  { id: "code", header: "Sine Code", width: "7.5%", ltr: true },
  ...MONTH_KEYS.map((key, m) => ({ id: m, header: key, width: "5.7%", ltr: true })),
  { id: "total", header: "TOTAL", width: "7.1%", ltr: true },
  { id: "share", header: "%", width: "5%", ltr: true },
];

export const annualTitle = (year) => `التقرير السنوي لمبيعات الموظفين ${year}`;
export const annualFilename = (year) => `التقرير_السنوي_${year}`;

/** صفوف الورقة نصوصًا. الشهر الذي لم يصل عنه شيء يبقى فارغًا كما في ملف المكتب. */
export function annualSheet({ rows, months, total }) {
  return {
    rows: rows.map((r) => ({
      id: r.code,
      name: r.name,
      code: r.code,
      ...r.months.map((v) => (v === null ? "" : money(v))),
      total: money(r.total),
      share: share(r.share),
    })),
    footer: {
      name: "TOTAL",
      code: "",
      ...months.map(money),
      total: money(total),
      share: share(total ? 1 : 0),
    },
  };
}

const column = (index) => String.fromCharCode(65 + index);

/** ملف Excel قابل للتعديل: الأشهر أرقام، والإجماليات والنسب معادلات تتبعها. */
export function annualWorkbookSheet({ table, year, office, supervisor }) {
  const { rows, months, total } = table;
  const last = FIRST_ROW + rows.length - 1;
  const totalsRow = last + 1;
  const sumDown = (index, result) => ({
    formula: `SUM(${column(index)}${FIRST_ROW}:${column(index)}${last})`,
    result,
  });
  const shareOf = (row, result) => ({ formula: `IF($O$${totalsRow}=0,0,O${row}/$O$${totalsRow})`, result });

  return {
    name: `Sales ${year}`,
    title: annualTitle(year),
    office,
    supervisor,
    wide: true,
    columns: [
      { header: "MRA Airport Office", width: 24 },
      { header: "Sine Code", width: 14 },
      ...MONTH_KEYS.map((header) => ({ header, width: 13, format: MONEY })),
      { header: "TOTAL", width: 15, format: MONEY },
      { header: "%", width: 9, format: PERCENT },
    ],
    rows: rows.map((r, i) => {
      const row = FIRST_ROW + i;
      return [
        r.name,
        r.code,
        ...r.months,
        { formula: `SUM(C${row}:N${row})`, result: r.total },
        shareOf(row, r.share),
      ];
    }),
    footer: [
      "TOTAL",
      "",
      ...months.map((value, m) => sumDown(m + 2, value)),
      sumDown(14, total),
      shareOf(totalsRow, total ? 1 : 0),
    ],
  };
}

export const exportAnnualExcel = (data) =>
  exportOfficialExcel(annualFilename(data.year), [annualWorkbookSheet(data)]);
