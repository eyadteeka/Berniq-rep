import { getXlsx } from "../../lib/vendors";
import { downloadBlob, XLSX_TYPE } from "../../lib/download";
import { isXlsx, patchWorkbook } from "../../lib/xlsxPatch";
import { readArrayBuffer } from "../../lib/pdfText";
import { MONTH_KEYS, round2, toNumber } from "../../lib/format";
import { dropDuplicateReports, reportsOverlap, sameAgent } from "../../lib/parsers";

const TOTAL_LABEL = /^(grand\s*)?total:?$|^(ال)?مجموع|^(ال)?إجمالي/i;
const isTotalLabel = (cell) => TOTAL_LABEL.test(String(cell ?? "").trim());

/** يكتشف مواضع الأعمدة وصفوف الموظفين من مصفوفة الورقة بدل افتراضها. */
export function parseAnnualSheet(aoa) {
  const headerRow = aoa.findIndex((row) =>
    (row ?? []).some((cell) =>
      String(cell ?? "").toLowerCase().replace(/\s/g, "").includes("sinecode"),
    ),
  );
  if (headerRow === -1) {
    throw new Error('لم يُعثر على عمود "Sine Code" في الورقة الأولى من القالب.');
  }

  const header = aoa[headerRow];
  const monthCols = Array(12).fill(-1);
  let codeCol = -1;
  let totalCol = -1;
  let percentCol = -1;

  header.forEach((cell, i) => {
    const key = String(cell ?? "").trim().toUpperCase().replace(/\s/g, "");
    if (key.includes("SINECODE")) codeCol = i;
    else if (key === "TOTAL") totalCol = i;
    else if (key === "%") percentCol = i;
    else {
      const mi = MONTH_KEYS.indexOf(key);
      if (mi > -1) monthCols[mi] = i;
    }
  });

  if (monthCols.some((c) => c === -1)) {
    throw new Error("القالب لا يحتوي على اثني عشر عمودًا للأشهر (JAN…DEC).");
  }

  const employees = [];
  const missingCode = [];
  let totalsRow = -1;

  for (let r = headerRow + 1; r < aoa.length; r += 1) {
    const row = aoa[r] ?? [];
    const code = String(row[codeCol] ?? "").trim();
    const name = String(row[0] ?? "").trim();

    if (isTotalLabel(code) || (!code && row.slice(0, monthCols[0]).some(isTotalLabel))) {
      totalsRow = r;
      break;
    }
    if (code) employees.push({ row: r, code, name: name || code });
    else if (name) missingCode.push(name);
    // صف فارغ: قد يليه صف المجموع مباشرة، وما عداه خارج الجدول.
    else if (!(aoa[r + 1] ?? []).slice(0, monthCols[0]).some(isTotalLabel)) break;
  }

  return { aoa, headerRow, codeCol, totalCol, percentCol, monthCols, employees, missingCode, totalsRow };
}

export async function readAnnualTemplate(file) {
  const XLSX = getXlsx();
  const buffer = await readArrayBuffer(file);
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const end = XLSX.utils.decode_range(ws["!ref"] ?? "A1").e;

  // المدى يبدأ من A1 دائمًا حتى تطابق فهارس المصفوفة عناوين الخلايا عند الكتابة.
  const aoa = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    raw: true,
    blankrows: true,
    range: { s: { r: 0, c: 0 }, e: end },
  });

  return { ...parseAnnualSheet(aoa), sheetName, buffer };
}

/**
 * يحوّل التقارير إلى إجمالي واحد لكل موظف.
 * تقارير الموظف نفسه تُجمع إن كانت أيامها منفصلة (نصفا الشهر مثلًا)،
 * وتُرفض إن تداخلت لأن جمعها يكرّر المبيعات واختيار أحدها تخمين.
 */
export function buildEntries(reports) {
  const { unique, duplicates } = dropDuplicateReports(reports);
  const problems = [];
  const notes = duplicates.map((d) => `${d.file}: نسخة مكرّرة من تقرير ${d.agentId}، فلم تُحسب.`);
  const groups = [];

  unique.forEach((r) => {
    if (!r.agentId) {
      problems.push(`${r.file}: لم يُقرأ AgentID من الملف.`);
      return;
    }
    const group = groups.find((g) => sameAgent(g[0], r));
    if (group) group.push(r);
    else groups.push([r]);
  });

  const entries = [];
  groups.forEach((group) => {
    const files = group.map((r) => r.file).join("، ");
    const code = group[0].agentId;
    const clash = group.some((a, i) => group.slice(i + 1).some((b) => reportsOverlap(a, b)));
    if (clash) {
      problems.push(`${code}: تقارير مختلفة تغطي الأيام نفسها (${files}). أبقِ تقريرًا واحدًا — لم يُحدَّث صفه.`);
      return;
    }
    if (group.length > 1) notes.push(`${code}: جُمع ${group.length} تقارير بأيام منفصلة (${files}).`);
    entries.push({ code, total: round2(group.reduce((s, r) => s + r.totals.GRAND, 0)), file: files });
  });

  return { entries, problems, notes };
}

/**
 * يكتب إجمالي الشهر لكل موظف مطابق، ثم يعيد حساب TOTAL و% وصف المجموع.
 * `updates` هي الخلايا التي تغيّرت فقط؛ بها يُعدَّل الملف الأصلي دون بنائه من جديد.
 */
export function applyMonthTotals({ template, monthIndex, entries }) {
  const { employees, monthCols, totalCol, percentCol, totalsRow } = template;
  const aoa = template.aoa.map((row) => (row ? [...row] : []));
  const monthCol = monthCols[monthIndex];
  const updates = [];

  const put = (r, c, value, keepFormula = true) => {
    aoa[r][c] = value;
    updates.push({ r, c, value, keepFormula });
  };

  const matched = [];
  const unmatched = [];

  entries.forEach((entry) => {
    const target = employees.find(
      (e) => e.code.toLowerCase() === String(entry.code).trim().toLowerCase(),
    );
    if (!target) {
      unmatched.push(entry);
      return;
    }
    put(target.row, monthCol, round2(entry.total), false);
    matched.push({ ...entry, name: target.name, row: target.row });
  });

  const sums = employees.map((e) => ({
    ...e,
    sum: round2(monthCols.reduce((acc, c) => acc + toNumber(aoa[e.row][c]), 0)),
  }));
  const grand = round2(sums.reduce((acc, e) => acc + e.sum, 0));
  const share = (sum) => (grand > 0 ? Math.round((sum / grand) * 10000) / 10000 : 0);

  sums.forEach((e) => {
    if (totalCol > -1) put(e.row, totalCol, e.sum);
    if (percentCol > -1) put(e.row, percentCol, share(e.sum));
  });

  if (totalsRow > -1) {
    put(totalsRow, monthCol, round2(employees.reduce((s, e) => s + toNumber(aoa[e.row][monthCol]), 0)));
    if (totalCol > -1) put(totalsRow, totalCol, grand);
  }

  const updatedRows = new Set(matched.map((m) => m.row));
  const preview = sums.map((e) => ({
    code: e.code,
    name: e.name,
    month: toNumber(aoa[e.row][monthCol]),
    total: e.sum,
    share: grand > 0 ? e.sum / grand : 0,
    updated: updatedRows.has(e.row),
  }));

  return { aoa, updates, preview, matched, unmatched, grand };
}

/** لملفات xls القديمة فقط: تبقى الأوراق والمعادلات وتضيع الألوان والحدود. */
function rebuildOldWorkbook({ template, updates }) {
  const XLSX = getXlsx();
  const wb = XLSX.read(template.buffer, { type: "array", cellStyles: true, cellNF: true });
  const ws = wb.Sheets[template.sheetName];

  updates.forEach(({ r, c, value, keepFormula }) => {
    const ref = XLSX.utils.encode_cell({ r, c });
    const { z, f } = ws[ref] ?? {};
    const cell = { t: "n", v: value };
    if (keepFormula && f) cell.f = f;
    if (z && z !== "General") cell.z = z;
    else if (c === template.percentCol) cell.z = "0.00%";
    ws[ref] = cell;

    const range = XLSX.utils.decode_range(ws["!ref"]);
    range.e.r = Math.max(range.e.r, r);
    range.e.c = Math.max(range.e.c, c);
    ws["!ref"] = XLSX.utils.encode_range(range);
  });

  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
}

/** الملف الأصلي بعد تعديل الخلايا المتغيّرة فقط، بألوانه وتنسيقه. */
export function buildUpdatedFile({ template, updates }) {
  return isXlsx(template.buffer)
    ? patchWorkbook(template.buffer, updates, { percentCol: template.percentCol })
    : rebuildOldWorkbook({ template, updates });
}

export function downloadUpdatedTemplate({ template, updates, filename }) {
  downloadBlob(
    `${filename}.xlsx`,
    new Blob([buildUpdatedFile({ template, updates })], { type: XLSX_TYPE }),
  );
}
