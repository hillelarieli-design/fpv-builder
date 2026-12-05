import type { ParsedFieldMatch } from "@/types/input";

export function extractKv(input: string): ParsedFieldMatch | null {
  const m = input.match(/(\d{3,5})\s*kv/i);
  if (!m) return null;
  return { field: "kv", value: parseInt(m[1], 10), matchedText: m[0], confidence: "high" };
}
