import type { ParsedFieldMatch } from "@/types/input";
import type { CellCount } from "@/types/taxonomy";

const VALID: CellCount[] = ["1S", "2S", "4S", "6S"];

export function extractCellCount(input: string): ParsedFieldMatch | null {
  const m = input.match(/\b([1-8])\s*S\b/i);
  if (!m) return null;
  const value = `${m[1]}S` as CellCount;
  return {
    field: "cellCounts",
    value: [value],
    matchedText: m[0],
    confidence: VALID.includes(value) ? "high" : "medium",
  };
}
