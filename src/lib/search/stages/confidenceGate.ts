import type { Rejection, ScoredCandidate, SearchCandidate } from "../types";

/**
 * STAGE 2 — Confidence gate.
 *
 * Guarantees we have the *main component* and not something sold alongside it. Marketplace
 * titles for an accessory almost always contain the parent product's full name, so stage 1
 * keyword matching alone happily returns a replacement antenna when you asked for the
 * receiver. Real examples encountered while sourcing this project's dataset:
 *
 *   "TBS Crossfire Nano Immortal T V2 Antenna ..."        → an antenna, not the RX
 *   "Mamba TBS UNIFY PRO32 Nano 5V Low Ripple VTX Adapter Board" → a board, not the VTX
 *   "IFlight XING2 ... Brushless Motor Replacement Rotor Bell"   → a bell, not the motor
 *
 * Two independent checks run here:
 *   a) reject on an accessory marker (unless that word IS the component for this category)
 *   b) require the category's own component noun to actually appear in the title
 */

/** Words that signal "this is a part for the product" rather than the product itself. */
const ACCESSORY_MARKERS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bantennas?\b/i, label: "antenna" },
  { pattern: /\bcables?\b|\bwires?\b|\bharness\b|\bpigtail\b/i, label: "cable/wire" },
  { pattern: /\bmounts?\b|\bbrackets?\b|\bholders?\b|\bstandoffs?\b/i, label: "mount/bracket" },
  { pattern: /\bcases?\b|\bcovers?\b|\bcanopy\b|\bshell\b|\bhousing\b/i, label: "case/cover" },
  { pattern: /\bscrews?\b|\bbolts?\b|\bnuts?\b|\bwashers?\b/i, label: "fastener" },
  { pattern: /\breplacement\b|\bspare\b/i, label: "replacement/spare" },
  { pattern: /\bstickers?\b|\bdecals?\b|\bskin\b/i, label: "sticker/decal" },
  { pattern: /\bprotectors?\b|\bguards?\b|\bbumpers?\b/i, label: "protector/guard" },
  { pattern: /\bstraps?\b|\bpads?\b|\bbags?\b/i, label: "strap/pad/bag" },
  { pattern: /\badapter board\b|\badapter\b|\bconverter\b/i, label: "adapter" },
  { pattern: /\brotor bell\b|\bbell\b/i, label: "rotor bell" },
  { pattern: /\btools?\b|\bwrench\b|\bdriver\b/i, label: "tool" },
  { pattern: /\bbatter(y|ies)\b/i, label: "battery" },
];

/**
 * The nouns that mean "this listing IS the component" for each category. Any of these
 * appearing satisfies check (b); one appearing also exempts a same-named accessory marker
 * (so an antenna listing is valid in an Antenna category, but never in Receiver).
 */
const EXPECTED_NOUNS: Record<string, RegExp[]> = {
  Frame: [/\bframes?\b/i, /\bchassis\b/i, /\bquad\b/i],
  FC: [/\bflight controllers?\b/i, /\bfc\b/i, /\bf[0-9]{3}\b/i, /\bstacks?\b/i],
  ESC: [/\bescs?\b/i, /\bspeed controllers?\b/i, /\bstacks?\b/i],
  VTX: [/\bvtx\b/i, /\btransmitters?\b/i, /\bair units?\b/i, /\bvideo transmitters?\b/i],
  Camera: [/\bcameras?\b/i, /\bcam\b/i, /\bair units?\b/i],
  Motors: [/\bmotors?\b/i],
  Receiver: [/\breceivers?\b/i, /\brx\b/i],
  Props: [/\bpropellers?\b/i, /\bprops?\b/i, /\bblades?\b/i],
};

/** Accessory markers that are legitimately the component itself, per category. */
const MARKER_EXEMPTIONS: Record<string, string[]> = {
  // A "Frame Kit" listing routinely mentions its own hardware; frames ship as bolt-together
  // kits so fasteners/standoffs in the title are describing contents, not a spare-parts sale.
  Frame: ["fastener", "mount/bracket"],
  // Stacks are sold with mounting hardware in the title.
  FC: ["fastener"],
  ESC: ["fastener"],
};

export interface ConfidenceGateResult {
  passed: ScoredCandidate[];
  rejected: Array<{ candidate: SearchCandidate; rejection: Rejection }>;
}

function hasExpectedNoun(title: string, category: string): boolean {
  const nouns = EXPECTED_NOUNS[category];
  // Unknown category: cannot make a judgement, so do not block on this check.
  if (!nouns) return true;
  return nouns.some((re) => re.test(title));
}

export function runConfidenceGate(scored: ScoredCandidate[], category: string): ConfidenceGateResult {
  const passed: ScoredCandidate[] = [];
  const rejected: ConfidenceGateResult["rejected"] = [];
  const exemptions = MARKER_EXEMPTIONS[category] ?? [];

  for (const entry of scored) {
    const title = entry.candidate.title;

    const hit = ACCESSORY_MARKERS.find((m) => !exemptions.includes(m.label) && m.pattern.test(title));
    if (hit) {
      rejected.push({
        candidate: entry.candidate,
        rejection: {
          stage: "confidence",
          code: "LOOKS_LIKE_ACCESSORY",
          detail: `title contains accessory marker "${hit.label}" — reads as a part for the product, not the ${category} itself`,
        },
      });
      continue;
    }

    if (!hasExpectedNoun(title, category)) {
      rejected.push({
        candidate: entry.candidate,
        rejection: {
          stage: "confidence",
          code: "MISSING_EXPECTED_COMPONENT_NOUN",
          detail: `title never names a ${category} component`,
        },
      });
      continue;
    }

    passed.push(entry);
  }

  return { passed, rejected };
}
