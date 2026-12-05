import type { ParsedFieldMatch } from "@/types/input";
import type { MountingPattern } from "@/types/taxonomy";

const KNOWN_PATTERNS: MountingPattern[] = ["20x20", "25.5x25.5", "30.5x30.5"];

function normalize(a: string, b: string): MountingPattern {
  const candidate = `${parseFloat(a)}x${parseFloat(b)}`;
  return KNOWN_PATTERNS.find((p) => p === candidate) ?? "unknown";
}

export function extractMounting(input: string): ParsedFieldMatch | null {
  const m = input.match(/(\d{1,2}(?:\.\d)?)\s*[x×]\s*(\d{1,2}(?:\.\d)?)/i);
  if (!m) return null;
  const value = normalize(m[1], m[2]);
  return {
    field: "mountingPattern",
    value,
    matchedText: m[0],
    confidence: value === "unknown" ? "low" : "high",
  };
}
