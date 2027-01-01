import { getPdfJs } from "./vendors";

export function readArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`تعذّرت قراءة الملف ${file.name}`));
    reader.readAsArrayBuffer(file);
  });
}

/** أقصى فرق رأسي (نقطة) بين قصاصات السطر الواحد. في ملفات Videcom يتساوى ارتفاعها تمامًا. */
const SAME_ROW = 0.1;
/** أصغر فراغ بين قصاصتين يُعدّ مسافة، نسبةً إلى ارتفاع الخط. */
const WORD_GAP = 0.1;

/**
 * يجمع قصاصات صفحة واحدة في أسطر كما يراها القارئ: من الأعلى إلى الأسفل، ثم حسب x.
 *
 * الارتفاع يُقارن بدقة، لأن Videcom يضغط الصفوف عند حافة الصفحة حتى يبقى بينها أقل من نقطة،
 * وأي تقريب يدمج رقم التذكرة في سطر بياناتها فيسقط السطر من الحساب.
 * والمسافة تُقاس من الفراغ الفعلي، لأن الطباعة من iPhone تقطع الكلمة الواحدة: «AC7P7» ثم «N».
 */
export function linesFromItems(items) {
  const rows = [];
  items
    .filter((item) => item.str.trim())
    .map((item) => ({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      end: item.transform[4] + item.width,
      size: item.height,
    }))
    .sort((a, b) => b.y - a.y)
    .forEach((piece) => {
      const row = rows.at(-1);
      if (row && row[0].y - piece.y <= SAME_ROW) row.push(piece);
      else rows.push([piece]);
    });

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    return row
      .map(({ str, x, size }, i) => (i && x - row[i - 1].end > size * WORD_GAP ? ` ${str}` : str))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  });
}

export async function extractLines(arrayBuffer) {
  const pdfjs = getPdfJs();
  // isEvalSupported: false يسدّ CVE-2024-4367 (تنفيذ كود من PDF خبيث) في pdf.js 3.x.
  const doc = await pdfjs.getDocument({ data: arrayBuffer, isEvalSupported: false }).promise;
  const lines = [];

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    lines.push(...linesFromItems(content.items));
  }

  return lines;
}

export async function extractLinesFromFile(file) {
  return extractLines(await readArrayBuffer(file));
}
