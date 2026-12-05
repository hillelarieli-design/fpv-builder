/**
 * How many blades does a propeller have?
 *
 * Freestyle quads fly tri-blade. A 2-blade prop on a 5" freestyle build is the wrong part —
 * it is quieter and more efficient but gives noticeably less thrust and grip, which is the
 * opposite of what a freestyle setup wants — so the props step must not offer them.
 *
 * Blade count is written several ways in real listings, which is why this is a parser and not
 * a single regex:
 *   "3-Blade", "3 Blade", "Tri-Blade"      explicit
 *   "Three Bladed Propeller"                spelled out, past participle
 *   "3-Vane", "3 Impeller"                  uxcell / translated listings
 *   "HQProp 5X4.3X3V2S"                     model triplet: diameter x pitch x BLADES
 */

export interface BladeCount {
  /** Blades per propeller, or null when the title does not state it. */
  blades: number | null;
  evidence: string | null;
}

/** Freestyle builds run tri-blade props. */
export const REQUIRED_BLADES = 3;

const WORD_TO_NUMBER: Record<string, number> = {
  two: 2,
  bi: 2,
  dual: 2,
  three: 3,
  tri: 3,
  four: 4,
  quad: 4,
  five: 5,
  penta: 5,
  six: 6,
  hexa: 6,
};

/**
 * "blade", "bladed", "vane", "impeller" — the nouns a blade count attaches to.
 * "bladed" matters: "Three Bladed Propeller" is a real title that a `blades?` pattern misses.
 */
const BLADE_NOUN = "(?:blades?d?|bladed|vanes?|impellers?)";

const NUMERIC = new RegExp(`(?:^|[^\\d.])(\\d)\\s*-?\\s*${BLADE_NOUN}\\b`, "i");
const WORDED = new RegExp(`\\b(two|bi|dual|three|tri|four|quad|five|penta|six|hexa)\\s*-?\\s*${BLADE_NOUN}\\b`, "i");

/**
 * Model triplet — diameter x pitch x blades, e.g. "5X4.3X3V2S" or "5.1x4.8x3".
 * Only the THIRD number is a blade count; a two-number code like "T5X3" is diameter x pitch
 * and says nothing about blades, so it must not be read as one.
 */
// Trailing guard is (?![\d.]) rather than \b: real codes run straight into a version suffix —
// "5X4.3X3V2S" — where the blade digit is followed by a letter, so \b never matches and the
// count was missed entirely. This still refuses to read a digit that is part of a longer number.
const MODEL_TRIPLET = /(?:^|[^\d.])\d(?:\.\d+)?\s*x\s*\d(?:\.\d+)?\s*x\s*(\d)(?![\d.])/i;

export function inferBladeCount(title: string): BladeCount {
  const numeric = title.match(NUMERIC);
  if (numeric) {
    const n = Number(numeric[1]);
    if (n >= 2 && n <= 8) return { blades: n, evidence: numeric[0].trim() };
  }

  const worded = title.match(WORDED);
  if (worded) {
    const n = WORD_TO_NUMBER[worded[1].toLowerCase()];
    if (n) return { blades: n, evidence: worded[0].trim() };
  }

  const triplet = title.match(MODEL_TRIPLET);
  if (triplet) {
    const n = Number(triplet[1]);
    if (n >= 2 && n <= 8) return { blades: n, evidence: triplet[0].trim() };
  }

  return { blades: null, evidence: null };
}

/**
 * Is this a tri-blade prop?
 *
 * An unstated blade count is NOT assumed to be three — same "prove it" rule the size class and
 * pack quantity gates use. A prop that does not say what it is stays out rather than risking a
 * 2-blade turning up on a freestyle build.
 */
export function isTriBlade(title: string, required = REQUIRED_BLADES): boolean {
  const { blades } = inferBladeCount(title);
  return blades === required;
}
