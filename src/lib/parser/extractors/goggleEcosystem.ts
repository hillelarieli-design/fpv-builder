import type { ParsedFieldMatch } from "@/types/input";
import type { GoggleEcosystem } from "@/types/taxonomy";

const KEYWORD_PATTERNS: [RegExp, GoggleEcosystem][] = [
  [/walksnail|avatar/i, "walksnail"],
  [/hdzero|hd\s*zero/i, "hdzero"],
  [/o4|goggles\s*3/i, "dji_o4"],
  [/o3|goggles\s*2|integra/i, "dji_o3"],
  [/analog/i, "analog"],
];

export function extractGoggleEcosystem(input: string): ParsedFieldMatch | null {
  for (const [re, ecosystem] of KEYWORD_PATTERNS) {
    const m = input.match(re);
    if (m) {
      return { field: "goggleEcosystem", value: ecosystem, matchedText: m[0], confidence: "high" };
    }
  }
  return null;
}
