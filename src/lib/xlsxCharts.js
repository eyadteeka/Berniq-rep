import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * يضيف رسومًا بيانية حقيقية إلى ملف كتبته ExcelJS، لأنها لا تكتب الرسوم.
 * الرسم مربوط بخلايا الملف، فيتغيّر إن عُدّلت أرقامه داخل Excel.
 *
 * chart: { type: "columns" | "donut", title, items, from: { col, row }, to: { col, row } }
 *   items: [{ name, value, color, nameRef, valueRef }]، والمراجع مثل 'ورقة'!$B$5
 */

const NS =
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CHART_TYPE = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
const MONEY = "#,##0.00";

const esc = (text) =>
  String(text).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const fill = (hex) => `<a:solidFill><a:srgbClr val="${hex.replace("#", "")}"/></a:solidFill>`;
const line = (hex) => `<a:ln w="9525">${fill(hex)}</a:ln>`;
const NO_LINE = "<a:ln><a:noFill/></a:ln>";
const font = (tag, size, color, bold) =>
  `<a:${tag} lang="ar-LY" sz="${size * 100}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:${tag}>`;
const textStyle = (size, color, bold) =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${font("defRPr", size, color, bold).replace(' lang="ar-LY"', "")}</a:pPr><a:endParaRPr lang="ar-LY"/></a:p></c:txPr>`;

const cache = (kind, ref, values, format = "") =>
  `<c:${kind}Ref><c:f>${esc(ref)}</c:f><c:${kind}Cache>${format}<c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`)
    .join("")}</c:${kind}Cache></c:${kind}Ref>`;
const numbers = (ref, values) => cache("num", ref, values, `<c:formatCode>${MONEY}</c:formatCode>`);

/** أول الخلايا وآخرها: الخلايا متجاورة في صف واحد. */
const span = (items, key) => `${items[0][key]}:${items.at(-1)[key].split("!")[1]}`;

const show = (flags) =>
  ["LegendKey", "Val", "CatName", "SerName", "Percent", "BubbleSize"]
    .map((name) => `<c:show${name} val="${flags.includes(name) ? 1 : 0}"/>`)
    .join("");

function columns(items) {
  const series = items.map(
    (x, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${cache("str", x.nameRef, [x.name])}</c:tx>
<c:spPr>${fill(x.color)}${NO_LINE}</c:spPr><c:invertIfNegative val="0"/>
<c:dLbls><c:numFmt formatCode="${MONEY}" sourceLinked="0"/><c:spPr><a:noFill/>${NO_LINE}</c:spPr>${textStyle(10, "#262626", true)}<c:dLblPos val="outEnd"/>${show(["Val"])}</c:dLbls>
<c:val>${numbers(x.valueRef, [x.value])}</c:val></c:ser>`,
  );
  return `<c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series.join("")}
<c:gapWidth val="80"/><c:overlap val="-70"/><c:axId val="111"/><c:axId val="222"/></c:barChart>
<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="none"/><c:spPr>${line("#8C8C8C")}</c:spPr><c:crossAx val="222"/><c:crosses val="autoZero"/></c:catAx>
<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr>${line("#E3E3E3")}</c:spPr></c:majorGridlines><c:numFmt formatCode="${MONEY}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr>${NO_LINE}</c:spPr>${textStyle(9, "#595959")}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
}

function donut(items) {
  const points = items.map(
    (x, i) =>
      `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${fill(x.color)}<a:ln w="19050">${fill("#FFFFFF")}</a:ln></c:spPr></c:dPt>`,
  );
  // تسميات القيم الصفرية تقع كلها في النقطة نفسها فوق بعضها، فتُحذف. الاسم باقٍ في المفتاح.
  const hidden = items.map((x, i) => (x.value ? "" : `<c:dLbl><c:idx val="${i}"/><c:delete val="1"/></c:dLbl>`));
  return `<c:layout/><c:doughnutChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/>${points.join("")}
<c:dLbls>${hidden.join("")}<c:numFmt formatCode="0.0%" sourceLinked="0"/><c:spPr>${fill("#FFFFFF")}${line("#BFBFBF")}</c:spPr>${textStyle(10, "#262626", true)}${show(["CatName", "Percent"])}<c:separator>
</c:separator><c:showLeaderLines val="0"/></c:dLbls>
<c:cat>${cache("str", span(items, "nameRef"), items.map((x) => x.name))}</c:cat><c:val>${numbers(span(items, "valueRef"), items.map((x) => x.value))}</c:val></c:ser>
<c:firstSliceAng val="0"/><c:holeSize val="70"/></c:doughnutChart>`;
}

const chartXml = ({ type, title, items }) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace ${NS}><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr rtl="1"/><a:r>${font("rPr", 15, "#404040", true)}<a:t>${esc(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>
<c:plotArea>${type === "donut" ? donut(items) : columns(items)}</c:plotArea>
<c:legend><c:legendPos val="b"/><c:overlay val="0"/>${textStyle(10, "#404040", true)}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>
<c:spPr>${fill("#FFFFFF")}${line("#D9D9D9")}</c:spPr></c:chartSpace>`;

const corner = (tag, { col, row }) =>
  `<xdr:${tag}><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;

const anchor = ({ from, to, title }, id, rel) =>
  `<xdr:twoCellAnchor>${corner("from", from)}${corner("to", to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${id}" descr="${esc(title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart ${NS} r:id="${rel}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;

/** sheetNumber: ترتيب الورقة من 1. الورقة فيها الشعار، فملف الرسم (drawing) موجود ونضيف إليه. */
export function addCharts(data, sheetNumber, charts) {
  const files = unzipSync(new Uint8Array(data));
  const append = (path, closing, xml) => {
    const text = strFromU8(files[path]);
    const at = text.lastIndexOf(closing);
    files[path] = strToU8(text.slice(0, at) + xml + text.slice(at));
  };

  const sheetRels = files[`xl/worksheets/_rels/sheet${sheetNumber}.xml.rels`];
  const drawing = sheetRels && strFromU8(sheetRels).match(/drawings\/(drawing\d+)\.xml/)?.[1];
  if (!drawing) throw new Error("تعذّر وضع الرسم البياني في ملف Excel.");

  const taken = Object.keys(files).filter((path) => path.startsWith("xl/charts/chart")).length;
  charts.forEach((chart, i) => {
    const n = taken + i + 1;
    const rel = `rIdChart${n}`;
    files[`xl/charts/chart${n}.xml`] = strToU8(chartXml(chart));
    append("[Content_Types].xml", "</Types>", `<Override PartName="/xl/charts/chart${n}.xml" ContentType="${CHART_TYPE}"/>`);
    append(
      `xl/drawings/_rels/${drawing}.xml.rels`,
      "</Relationships>",
      `<Relationship Id="${rel}" Type="${REL}/chart" Target="../charts/chart${n}.xml"/>`,
    );
    append(`xl/drawings/${drawing}.xml`, "</xdr:wsDr>", anchor(chart, 100 + n, rel));
  });
  return zipSync(files);
}
