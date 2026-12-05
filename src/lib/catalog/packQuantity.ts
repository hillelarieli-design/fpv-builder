/**
 * How many units does a listing actually ship?
 *
 * A quadcopter needs four motors and four propellers. Amazon sells both ways — "4PCS 2207
 * 1960KV" is a full set, "HGLRC Specter 2306.5 1900KV 1PCS" is one motor — and the titles look
 * almost identical. Without this, a build could recommend a single motor as the pick for the
 * motors step, and someone following it ends up with a quarter of what they need and a build
 * total understated fourfold.
 *
 * Everything here requires the number to be ATTACHED to a pack word. FPV titles are dense with
 * bare numerals that are not quantities — "2207" is a stator, "6S" a cell count, "1960KV" a
 * speed constant, "5-6S" a voltage range — so a loose numeric match would read quantities that
 * do not exist.
 */

export interface PackQuantity {
  /** Units shipped, or null when the title does not state it. Highest count when several. */
  quantity: number | null;
  /** The substring the number was read from, so a decision can be explained/audited. */
  evidence: string | null;
  /**
   * The listing also advertises a single-unit variant, e.g. "4Pcs / 1Piece …".
   *
   * This matters because the price is then ambiguous. Elsewhere in this codebase a
   * multi-variant listing is accepted if any variant matches (a "5/7/8inch" frame is a valid
   * 5" choice) — but quantity is different: the price shown is almost certainly the cheapest
   * variant, so treating it as a four-set understates the build total fourfold, which is the
   * precise failure this module exists to prevent.
   */
  hasSingleVariant: boolean;
}

/** An explicitly advertised single unit — "1PC", "1 Piece", "(1pcs". */
const SINGLE_VARIANT = /(?:^|[\s,(\[|/+&])1\s*-?\s*(?:pc|pcs|pieces?)\b/i;

/** A quad has four arms. */
export const UNITS_PER_QUAD = 4;

/**
 * The number must start a token: string start, or after whitespace/punctuation.
 *
 * Excluding a preceding DIGIT or DOT stops "2306.5 Brushless Motor" yielding 5 — the same
 * decimal trap that once produced a false leak report. Excluding a preceding LETTER stops model
 * names being read as counts: "GEPRC SPEEDX2 2207E Motor" was parsed as a 2-pack, and the
 * dangerous version of that mistake is a "SPEEDX4" being taken for a four-motor set.
 */
const LEAD = "(?:^|[\\s,(\\[|/+&])";

interface Rule {
  re: RegExp;
  value: (m: RegExpMatchArray) => number;
}

const RULES: Rule[] = [
  // "4pcs", "4 PCS", "4-Pack", "4 pieces", "10pcs"
  { re: new RegExp(`${LEAD}(\\d{1,2})\\s*-?\\s*(?:pcs|pc|pieces?|packs?)\\b`, "gi"), value: (m) => +m[1] },
  // "Set of 4", "Pack of 10"
  { re: new RegExp(`(?:sets?|packs?)\\s*of\\s*(\\d{1,2})\\b`, "gi"), value: (m) => +m[1] },
  // "2 Pairs" → 4 units. Props are routinely sold this way.
  { re: new RegExp(`${LEAD}(\\d{1,2})\\s*-?\\s*pairs?\\b`, "gi"), value: (m) => +m[1] * 2 },
  // "12CW + 12CCW", "2CW 2CCW" — propeller rotation split.
  { re: new RegExp(`${LEAD}(\\d{1,2})\\s*cw\\s*[+&,]?\\s*(\\d{1,2})\\s*ccw`, "gi"), value: (m) => +m[1] + +m[2] },
  // "4 brushless motors", "4 motors", "4 propellers" — a count naming the component.
  {
    re: new RegExp(`${LEAD}(\\d{1,2})\\s+(?:\\w+\\s+){0,2}?(?:motors?|propellers?|props?|blades?)\\b`, "gi"),
    value: (m) => +m[1],
  },
];

export function inferPackQuantity(title: string): PackQuantity {
  const hasSingleVariant = SINGLE_VARIANT.test(title);
  let best: PackQuantity = { quantity: null, evidence: null, hasSingleVariant };

  for (const rule of RULES) {
    // Fresh lastIndex per call — these regexes are module-level and /g is stateful.
    rule.re.lastIndex = 0;
    for (const m of title.matchAll(rule.re)) {
      const value = rule.value(m);
      if (!Number.isFinite(value) || value <= 0 || value > 50) continue;
      if (best.quantity === null || value > best.quantity) {
        best = { quantity: value, evidence: m[0].trim(), hasSingleVariant };
      }
    }
  }

  return best;
}

/**
 * Does this listing supply a full quad set?
 *
 * An unstated quantity is NOT treated as four. A marketplace listing that does not say how many
 * it ships is overwhelmingly a single unit, and assuming otherwise is the exact failure this
 * module exists to prevent — so the caller decides, and the default in the sanitizer is to
 * require proof, consistent with how size class and stack capability are handled elsewhere.
 */
export function shipsFullSet(title: string, unitsNeeded = UNITS_PER_QUAD): boolean {
  const { quantity, hasSingleVariant } = inferPackQuantity(title);
  if (hasSingleVariant) return false;
  return quantity !== null && quantity >= unitsNeeded;
}
