import type { ParsedFieldMatch } from "@/types/input";
import type { FrameSizeClass } from "@/types/taxonomy";

const SIZE_TO_CLASS: Record<string, FrameSizeClass> = {
  "3": "toothpick_3",
  "5": "freestyle_5",
  "7": "long_range_7",
};

export function extractFrameSize(input: string): ParsedFieldMatch | null {
  // Cinewhoop is tested first because it CONTAINS "whoop": checking the shorter word first made
  // this branch unreachable and read every 3" ducted cinewhoop as a 1.6" tiny whoop.
  const cine = input.match(/cine\s*whoop|cinelog|cinebot|cinewhoop/i);
  if (cine) {
    return { field: "frameSizeClass", value: "cinewhoop", matchedText: cine[0], confidence: "high" };
  }
  // "Wolfwhoop" is a brand of AIO cameras, not an airframe size. Matching it put an 88mm 2" frame
  // in the 65-75mm whoop list because the title listed a Wolfwhoop camera as compatible. A plain
  // \b won't do here — "75Whoop" and "tinywhoop" are genuine and have no boundary either.
  if (/(?<!wolf)whoop/i.test(input)) {
    return { field: "frameSizeClass", value: "whoop", matchedText: "whoop", confidence: "high" };
  }
  // The lookbehind is what stops "2.5 Inch" reading as a 5": `\b` treats the decimal point as a
  // word boundary, so a fractional size matched on its last digit and a 2.5" frame landed in the
  // 5" list. A size this map has no class for should match nothing, not the digit after the dot.
  const m = input.match(/(?<![\d.])(3|5|7)\s*("|in\b|inch)/i);
  if (!m) return null;
  return { field: "frameSizeClass", value: SIZE_TO_CLASS[m[1]], matchedText: m[0], confidence: "high" };
}
