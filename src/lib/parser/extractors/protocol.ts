import type { ParsedFieldMatch } from "@/types/input";
import type { RadioProtocol } from "@/types/taxonomy";

const PROTOCOL_PATTERNS: [RegExp, RadioProtocol][] = [
  [/elrs\s*900|expresslrs\s*900|900\s*mhz/i, "elrs_900"],
  [/elrs|expresslrs/i, "elrs_2_4"],
  [/crossfire|tbs\s*crossfire/i, "crossfire"],
  [/dji\s*(o3|o4|native|rc)/i, "dji_native"],
  [/frsky|d16/i, "frsky_d16"],
  [/flysky|afhds/i, "flysky_afhds"],
];

export function extractProtocol(input: string): ParsedFieldMatch | null {
  for (const [re, protocol] of PROTOCOL_PATTERNS) {
    const m = input.match(re);
    if (m) {
      return { field: "protocol", value: protocol, matchedText: m[0], confidence: "high" };
    }
  }
  return null;
}
