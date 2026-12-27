import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * يعدّل قيم خلايا داخل ملف xlsx دون إعادة بنائه: ملف xlsx هو أرشيف zip من ملفات XML،
 * فنغيّر الخلايا المطلوبة في ورقتها فقط، ويبقى كل ما عداها كما هو حرفيًا
 * (الألوان، الحدود، الرسوم، الأوراق الأخرى، إعدادات الطباعة).
 */

const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const STYLES = "xl/styles.xml";
const CALC_CHAIN = "xl/calcChain.xml";

const all = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
const kids = (node, tag) => [...node.children].filter((el) => el.localName === tag);

/** عنصر جديد بنفس بادئة الأب ومساحة أسمائه، لأن بعض البرامج تكتب <x:c> بدل <c>. */
function make(parent, tag) {
  const name = parent.prefix ? `${parent.prefix}:${tag}` : tag;
  return parent.ownerDocument.createElementNS(parent.namespaceURI, name);
}

function readXml(files, path) {
  if (!files[path]) throw new Error("ملف Excel ناقص أو تالف.");
  const doc = new DOMParser().parseFromString(strFromU8(files[path]), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("ملف Excel تالف.");
  return doc;
}

function writeXml(files, path, doc) {
  const body = new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, "");
  files[path] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`);
}

export function columnName(index) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

function columnIndex(ref) {
  return [...ref.replace(/\d+$/, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
}

function firstSheetPath(files, workbook) {
  const id = all(workbook, "sheet")[0]?.getAttributeNS(REL_NS, "id");
  const rel = all(readXml(files, "xl/_rels/workbook.xml.rels"), "Relationship").find(
    (r) => r.getAttribute("Id") === id,
  );
  const target = rel?.getAttribute("Target") ?? "";
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}

/** يجد العنصر صاحب الموضع المطلوب أو يضيفه في مكانه: ترتيب الصفوف والخلايا إلزامي في الصيغة. */
function findOrInsert(parent, tag, position, positionOf, ref) {
  const list = kids(parent, tag);
  const next = list.find((el) => positionOf(el) >= position);
  if (next && positionOf(next) === position) return next;
  const el = make(parent, tag);
  el.setAttribute("r", ref);
  parent.insertBefore(el, next ?? null);
  return el;
}

/** نسخة من نمط الخلية بتنسيق 0.00% إن كان تنسيقها عامًا، وإلا فالنمط نفسه. */
function percentStyle(styles, styleId) {
  const list = all(styles, "cellXfs")[0];
  const xf = kids(list, "xf")[Number(styleId) || 0];
  if (!xf || Number(xf.getAttribute("numFmtId") ?? 0) !== 0) return styleId;
  const copy = xf.cloneNode(true);
  copy.setAttribute("numFmtId", "10");
  copy.setAttribute("applyNumberFormat", "1");
  list.appendChild(copy);
  const count = kids(list, "xf").length;
  list.setAttribute("count", String(count));
  return String(count - 1);
}

function setNumber(sheetData, cell, value, keepFormula) {
  const formula = kids(cell, "f")[0];
  const keep = keepFormula && formula;
  if (formula && !keep && formula.getAttribute("t") === "shared") {
    // بقية المعادلة المشتركة تفقد أصلها، فتبقى خلاياها بقيمها المحفوظة.
    const si = formula.getAttribute("si");
    all(sheetData, "f")
      .filter((f) => f.getAttribute("t") === "shared" && f.getAttribute("si") === si)
      .forEach((f) => f.remove());
  }
  [...cell.childNodes].forEach((node) => {
    if (!(keep && node === formula)) node.remove();
  });
  cell.removeAttribute("t");
  const v = make(cell, "v");
  v.textContent = String(value);
  cell.appendChild(v);
}

/** يطلب من Excel إعادة حساب كل المعادلات عند الفتح، فتشمل الأوراق الأخرى المرتبطة. */
function recalcOnOpen(files, workbook) {
  const root = workbook.documentElement;
  let calc = kids(root, "calcPr")[0];
  if (!calc) {
    calc = make(root, "calcPr");
    const before = ["definedNames", "externalReferences", "functionGroups", "sheets"]
      .map((tag) => kids(root, tag)[0])
      .find(Boolean);
    root.insertBefore(calc, before.nextSibling);
  }
  calc.setAttribute("fullCalcOnLoad", "1");
  writeXml(files, "xl/workbook.xml", workbook);

  // ترتيب الحساب المحفوظ قد يشير إلى معادلة أُزيلت؛ Excel يبنيه من جديد.
  if (!files[CALC_CHAIN]) return;
  delete files[CALC_CHAIN];
  [
    ["[Content_Types].xml", "Override", "PartName"],
    ["xl/_rels/workbook.xml.rels", "Relationship", "Target"],
  ].forEach(([path, tag, attribute]) => {
    const doc = readXml(files, path);
    all(doc, tag)
      .filter((el) => el.getAttribute(attribute)?.endsWith("calcChain.xml"))
      .forEach((el) => el.remove());
    writeXml(files, path, doc);
  });
}

/** ملفات xls القديمة ليست أرشيف zip فلا يمكن تعديلها بهذه الطريقة. */
export function isXlsx(buffer) {
  const [a, b] = new Uint8Array(buffer, 0, 2);
  return a === 0x50 && b === 0x4b;
}

/**
 * updates: [{ r, c, value, keepFormula }] في الورقة الأولى، بفهارس تبدأ من صفر.
 * keepFormula: تبقى المعادلة وتتحدّث قيمتها المحفوظة فقط.
 * percentCol: عمود يُعرض كنسبة مئوية إن لم يكن له تنسيق.
 */
export function patchWorkbook(buffer, updates, { percentCol = -1 } = {}) {
  const files = unzipSync(new Uint8Array(buffer));
  const workbook = readXml(files, "xl/workbook.xml");
  const sheetPath = firstSheetPath(files, workbook);
  const sheet = readXml(files, sheetPath);
  const sheetData = all(sheet, "sheetData")[0];
  const styles = files[STYLES] ? readXml(files, STYLES) : null;

  updates.forEach(({ r, c, value, keepFormula }) => {
    const row = findOrInsert(sheetData, "row", r + 1, (el) => Number(el.getAttribute("r")), String(r + 1));
    row.removeAttribute("spans");
    const cell = findOrInsert(
      row,
      "c",
      c,
      (el) => columnIndex(el.getAttribute("r")),
      `${columnName(c)}${r + 1}`,
    );
    // خلية لم تكن موجودة: تأخذ شكل جارتها حتى لا تظهر بلا حدود وسط الجدول.
    if (!cell.hasAttribute("s") && !cell.firstChild) {
      const style = cell.previousElementSibling?.getAttribute("s");
      if (style && c !== percentCol) cell.setAttribute("s", style);
    }
    if (c === percentCol && styles) {
      const style = percentStyle(styles, cell.getAttribute("s"));
      if (style) cell.setAttribute("s", style);
    }
    setNumber(sheetData, cell, value, keepFormula);
  });

  writeXml(files, sheetPath, sheet);
  if (styles && percentCol > -1) writeXml(files, STYLES, styles);
  recalcOnOpen(files, workbook);
  return zipSync(files, { level: 6 });
}
