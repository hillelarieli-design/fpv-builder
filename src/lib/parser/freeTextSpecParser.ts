import type { ParsedFieldMatch, ParsedFreeTextSpec, PartSpec } from "@/types/input";
import { extractMounting } from "./extractors/mounting";
import { extractCellCount } from "./extractors/cellCount";
import { extractProtocol } from "./extractors/protocol";
import { extractKv } from "./extractors/kv";
import { extractCurrentRating } from "./extractors/currentRating";
import { extractFrameSize } from "./extractors/frameSize";
import { extractGoggleEcosystem } from "./extractors/goggleEcosystem";

type Extractor = (input: string) => ParsedFieldMatch | null;

const EXTRACTORS: Extractor[] = [
  extractMounting,
  extractCellCount,
  extractProtocol,
  extractKv,
  extractCurrentRating,
  extractFrameSize,
  extractGoggleEcosystem,
];

export function parseFreeText(input: string): ParsedFreeTextSpec {
  const trimmed = input.trim();
  const matches = EXTRACTORS.map((fn) => fn(trimmed)).filter((m): m is ParsedFieldMatch => m !== null);

  const extracted: PartSpec = { raw: trimmed };
  for (const match of matches) {
    (extracted as Record<string, unknown>)[match.field] = match.value;
  }

  const confidence: ParsedFreeTextSpec["confidence"] =
    matches.length === 0 ? "low" : matches.some((m) => m.confidence === "low") ? "medium" : "high";

  return { input: trimmed, extracted, matches, confidence };
}
