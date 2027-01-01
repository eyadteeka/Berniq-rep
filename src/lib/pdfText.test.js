import { describe, expect, it } from "vitest";
import { linesFromItems } from "./pdfText";

// قصاصات كما يعيدها pdf.js: النص وموضعه وعرضه. الأرقام والحجوزات وهمية.
const piece = (str, x, y, width = str.length * 3) => ({ str, width, height: 4.5, transform: [1, 0, 0, 1, x, y] });

describe("linesFromItems", () => {
  it("keeps a word whole when the PDF cuts it into touching pieces", () => {
    const lines = linesFromItems([
      piece("01/12/2026 10:15:00", 23, 590.5, 38.1),
      piece(" ", 61.1, 590.5, 14.5),
      piece("AA7B7", 126.55, 590.5, 13.75),
      piece("N", 140.3, 590.5, 3.25),
      piece(" ", 143.5, 590.5, 9.3),
      piece("N", 185.26, 590.5, 3.25),
      piece("B0471", 188.51, 590.5, 12),
      piece("135", 455.3, 590.5, 6.75),
    ]);
    expect(lines).toEqual(["01/12/2026 10:15:00 AA7B7N NB0471 135"]);
  });

  it("separates rows squeezed to less than a point at the page edge", () => {
    const lines = linesFromItems([
      piece("2300000001/1", 291, 26.14),
      piece("TEST/PASSENGERMR", 49, 26.86),
      piece("AA1BB2", 202, 26.86),
      piece("10:15:00", 333, 26.14),
    ]);
    expect(lines).toEqual(["TEST/PASSENGERMR AA1BB2", "2300000001/1 10:15:00"]);
  });
});
