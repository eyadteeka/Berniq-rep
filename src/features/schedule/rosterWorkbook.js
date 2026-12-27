import { DATE, FIRST_ROW, excelDate } from "../../lib/officialWorkbook";
import { MONTHS_AR } from "../../lib/format";
import { ROSTER_HEADERS, splitNames } from "./scheduleEngine";

const SHEET = "الدوام";
const FRIDAY = "الجمعة";

const COLUMNS = [
  { id: "weekday", header: ROSTER_HEADERS.weekday, width: 11, light: true },
  { id: "date", header: ROSTER_HEADERS.date, width: 15, large: true, format: DATE },
  { id: "morning", header: ROSTER_HEADERS.morning, width: 30 },
  { id: "evening", header: ROSTER_HEADERS.evening, width: 30 },
  { id: "off", header: ROSTER_HEADERS.off, width: 19, red: true },
];

/**
 * ورقتان: الدوام كما في النموذج، ثم عدد نوبات كل موظف محسوبًا بمعادلات من الأولى،
 * فلو عُدّل اسم في الجدول داخل Excel يتغيّر العدد معه.
 */
export function rosterSheets({ year, month, units, rows, office, supervisor }) {
  const label = `${MONTHS_AR[month]} ${year}`;
  const lastRow = FIRST_ROW + rows.length - 1;
  const range = (col) => `'${SHEET}'!$${col}$${FIRST_ROW}:$${col}$${lastRow}`;

  // الاسم محاط بالفاصل من الجهتين حتى لا يُحسب «أحمد» داخل «أحمد علي».
  const has = (col, r) => `ISNUMBER(SEARCH(" / "&$A${r}&" / "," / "&${range(col)}&" / "))`;

  const people = units.flatMap((unit) => {
    const names = splitNames(unit.label);
    const works = (key) => rows.filter((row) => row[key].split(" / ").includes(names[0]));
    const morning = works("morning").filter((row) => !row.isFriday).length;
    const evening = works("evening").length;
    return names.map((name) => ({ name, morning, evening }));
  });

  const common = { office, supervisor };
  return [
    {
      ...common,
      name: SHEET,
      title: `جدول دوام الموظفين لشهر ${label}`,
      columns: COLUMNS,
      rows: rows.map((row, i) => [
        { value: row.weekday, red: row.isFriday },
        { value: excelDate(year * 10000 + (month + 1) * 100 + i + 1), red: row.isFriday },
        // المكتب مغلق صباح الجمعة، فصاحب الوردية مرتاح.
        { value: row.morning, red: row.isFriday },
        row.evening,
        row.off,
      ]),
    },
    {
      ...common,
      name: "عدد النوبات",
      title: `عدد نوبات الموظفين لشهر ${label}`,
      columns: [
        { header: "الموظف", width: 28 },
        { header: "صباحي", width: 15 },
        { header: "مسائي", width: 15 },
        { header: "مجموع النوبات", width: 18 },
        { header: "أيام الراحة", width: 15, red: true },
      ],
      rows: people.map(({ name, morning, evening }, i) => {
        const r = FIRST_ROW + i;
        return [
          name,
          {
            formula: `SUMPRODUCT(${has("C", r)}*(${range("A")}<>"${FRIDAY}"))`,
            result: morning,
          },
          { formula: `SUMPRODUCT(${has("D", r)}*1)`, result: evening },
          { formula: `B${r}+C${r}`, result: morning + evening },
          { formula: `COUNT(${range("B")})-D${r}`, result: rows.length - morning - evening },
        ];
      }),
    },
  ];
}
