import type { ParsedFieldMatch } from "@/types/input";

export function extractCurrentRating(input: string): ParsedFieldMatch | null {
  const m = input.match(/\b(\d{1,3})\s*a\b/i);
  if (!m) return null;
  return { field: "currentRatingA", value: parseInt(m[1], 10), matchedText: m[0], confidence: "medium" };
}
