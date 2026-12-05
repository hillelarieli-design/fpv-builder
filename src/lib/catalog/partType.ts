import type { PartCategory } from "@/types/taxonomy";

/**
 * What part IS this listing?
 *
 * A marketplace search for "5 inch frame" does not only return frames — props, motors and
 * batteries that mention "5 inch frame" come back too. Every other gate asks "is this a good
 * frame?"; this one asks the question before it: "is this a frame at all?". It reads the whole
 * title, start to end, scores it against every kind of part, and names the one it describes.
 *
 * The trap is that titles name OTHER parts constantly, in two ways that say nothing about what
 * the listing is:
 *   "HQProp 5x4.3x3 Propeller for 2207 Motors 5 inch Frame"   compatibility — what it FITS
 *   "F405 AIO Flight Controller, Built-in ELRS RX, 2-6S LiPo"  features/specs — what it HAS
 * So the reading happens on the title's SUBJECT: compatibility clauses ("for …", "compatible
 * with …", "supports …") and built-in features are cut out first, and a voltage spec like
 * "6S LiPo" only counts as a weak hint of a battery, never as proof.
 */

export type PartKind =
  | "frame"
  | "motor"
  | "props"
  | "flight_stack"
  | "vtx"
  | "camera"
  | "video_combo"
  | "receiver"
  | "battery"
  // Not parts of the build at all. No shop category accepts these; they exist so a finished
  // drone, a pair of goggles or a bare antenna is recognised for what it is instead of reading
  // as "unclear" and slipping through.
  | "complete_drone"
  | "pilot_gear"
  | "accessory";

export const PART_KIND_LABELS: Record<PartKind, string> = {
  frame: "frame",
  motor: "motor",
  props: "propeller",
  flight_stack: "flight controller / ESC",
  vtx: "video transmitter",
  camera: "camera",
  video_combo: "camera + VTX unit",
  receiver: "receiver",
  battery: "battery",
  complete_drone: "complete drone",
  pilot_gear: "goggles / radio / monitor",
  accessory: "accessory",
};

/**
 * Which part kinds each shop category accepts.
 *
 * VTX and combo units accept each other — an air unit IS a video transmitter. The camera list
 * does not accept combos: the video step offers combo units in their own list ("…or choose a
 * combo unit and skip it entirely"), so the camera list is cameras only.
 */
const ACCEPTS: Partial<Record<PartCategory, readonly PartKind[]>> = {
  frame: ["frame"],
  motor: ["motor"],
  props: ["props"],
  fc: ["flight_stack"],
  esc: ["flight_stack"],
  aio_fc_esc: ["flight_stack"],
  vtx: ["vtx", "video_combo"],
  vtx_cam_combo: ["video_combo", "vtx"],
  camera: ["camera"],
  rx: ["receiver"],
  battery: ["battery"],
};

/**
 * weight 2 — a product noun: the title names the thing ("Propeller", "LiPo Battery").
 * weight 1 — a spec that points at a kind but is also quoted by other parts ("1950KV", "6S LiPo").
 * A listing needs weight 2 of a kind to be condemned as it, so a spec alone never convicts.
 */
const SIGNALS: Array<{ kind: PartKind; pattern: RegExp; weight: 1 | 2 }> = [
  // "frame rate" is a camera spec, not a frame.
  { kind: "frame", pattern: /\bframes?\b(?!\s*rates?)/i, weight: 2 },
  { kind: "frame", pattern: /\bchassis\b|\bairframes?\b/i, weight: 2 },
  { kind: "frame", pattern: /\bwheelbase\b/i, weight: 1 },

  { kind: "motor", pattern: /\bmotors?\b/i, weight: 2 },
  { kind: "motor", pattern: /\b\d{3,5}\s?kv\b/i, weight: 1 },
  // Stator size straight before a KV rating — "2207 1950KV", "2806.5 1300KV" — is a motor's name.
  { kind: "motor", pattern: /\b\d{4}(?:\.5)?\s+\d{3,5}\s?kv\b/i, weight: 1 },

  { kind: "props", pattern: /\bprop(?:eller)?s?\b/i, weight: 2 },
  { kind: "props", pattern: /\b(?:\d|two|bi|tri|three|quad|four)[\s-]?blades?d?\b/i, weight: 1 },
  // Diameter x pitch x blades model codes: "5x4.3x3", "5.1x4.6x3".
  { kind: "props", pattern: /(?:^|[^\d.])\d(?:\.\d+)?\s*x\s*\d(?:\.\d+)?\s*x\s*\d(?![\d.])/i, weight: 1 },
  { kind: "props", pattern: /\bhqprop\b|\bgemfan\b/i, weight: 1 },

  // "Flight Control" (no -ler) is how some translated listings name a real FC.
  { kind: "flight_stack", pattern: /\bflight control(?:lers?)?\b|\bfc\b/i, weight: 2 },
  { kind: "flight_stack", pattern: /\bescs?\b|\bstacks?\b/i, weight: 2 },
  { kind: "flight_stack", pattern: /\b4[\s-]?in[\s-]?1\b|\baio\b|\ball[\s-]?in[\s-]?one\b/i, weight: 1 },
  // MCU family codes are how FCs name themselves: F405, F722, H743, and the short G4 / F7.
  { kind: "flight_stack", pattern: /\b[fhg][47]\d{2}\w*\b|\b[fhg][47]\b/i, weight: 1 },
  { kind: "flight_stack", pattern: /\bblheli\w*\b|\bam32\b|\bbluejay\b/i, weight: 1 },

  // "FPV Transmitter" is a VTX; a bare "transmitter" may be the pilot's radio, so alone it is
  // only a hint. Band, power and "transmitter" score separately, so an analog camera that also
  // states "5.8G 200mW Transmitter" adds up to a VTX and reads as a combo unit.
  { kind: "vtx", pattern: /\bvtx\b|\b(?:video|fpv|av|5\.8\s?g(?:hz)?)\s+transmitters?\b/i, weight: 2 },
  { kind: "vtx", pattern: /\b5\.8\s?g(?:hz)?\b/i, weight: 1 },
  { kind: "vtx", pattern: /\b\d{2,4}\s?mw\b/i, weight: 1 },
  { kind: "vtx", pattern: /\btransmitters?\b/i, weight: 1 },

  { kind: "camera", pattern: /\bcameras?\b/i, weight: 2 },
  { kind: "camera", pattern: /\bcam\b|\bcmos\b|\b\d{3,4}\s?tvl\b|\bstarlight\b/i, weight: 1 },

  { kind: "video_combo", pattern: /\bair units?\b/i, weight: 2 },
  { kind: "video_combo", pattern: /\bdigital (?:hd )?(?:fpv )?(?:video )?(?:system|kit|transmission)\b/i, weight: 2 },
  { kind: "video_combo", pattern: /\bo[34]\b|\bavatar\b|\bvista\b|\bhdzero\b|\bmoonlight\b/i, weight: 1 },

  { kind: "receiver", pattern: /\breceivers?\b/i, weight: 2 },
  { kind: "receiver", pattern: /\brx\b/i, weight: 1 },
  { kind: "receiver", pattern: /\belrs\b|\bexpresslrs\b|\bcrsf\b/i, weight: 1 },

  // A compound's head is its LAST noun: a "battery strap" or "battery charger" is not a battery.
  {
    kind: "battery",
    pattern: /\bbatter(?:y|ies)\b(?!\s*(?:straps?|chargers?|holders?|trays?|cables?|connectors?|plugs?|checkers?|testers?|bags?|cases?|boxes|covers?|doors?))|\blipo packs?\b/i,
    weight: 2,
  },
  // Specs score separately: a pack titled only "6S 1300mAh 120C LiPo" must still add up to a
  // battery. "2-6S LiPo" is an input RANGE — how electronics state what they run on — and a
  // battery never states a range for its own cells, so a ranged "LiPo" is not a battery hint.
  { kind: "battery", pattern: /\b\d{3,5}\s?mah\b/i, weight: 1 },
  { kind: "battery", pattern: /(?<!\d{1,2}s?\s?-\s?\d{1,2}s\s)\blipo\b|\blihv\b|\bli-?ion\b/i, weight: 1 },
  { kind: "battery", pattern: /\b\d{2,3}c\b/i, weight: 1 },

  // A finished aircraft: "GPS Drone with Camera for Adults", "Brushless Whoop Quadcopter", "BNF".
  // "FPV Drone Frame" is deliberately not matched — "drone" there modifies the part.
  {
    kind: "complete_drone",
    pattern: /\b(?:drones?|quadcopters?|whoops?)\s+(?:with|for\s+(?:adults?|kids|beginners?|boys|girls))\b/i,
    weight: 2,
  },
  {
    kind: "complete_drone",
    pattern: /\b(?:whoop|pocket|toy|kids|gps|camera|foldable|beginner|mini)\s+(?:drones?|quadcopters?)\b/i,
    weight: 2,
  },
  { kind: "complete_drone", pattern: /\bbnf\b|\bpnp\b|\brtf\b|\bready[\s-]?to[\s-]?fly\b|\bfly more combo\b/i, weight: 2 },
  // "GEPRC Vapor-X5 HD O4 Pro FPV Drone (PNP with GPS)" — an FPV/RC drone that ENDS its
  // phrase. Anything following it makes "drone" a modifier instead: "FPV Quadcopter drone
  // Frame", "RC Quadcopter Fuselage Frame Kit", "RC Drone Lithium Battery" are all parts.
  {
    kind: "complete_drone",
    pattern: /\b(?:rc|fpv|racing|freestyle|brushless|hd|gps)\s+(?:fpv\s+)?(?:drones?|quadcopters?)\s*(?=[,;:|([]|\s[-–—]\s|$)/i,
    weight: 2,
  },

  {
    kind: "pilot_gear",
    pattern:
      /\bgoggles?\b|\bheadsets?\b|\bfpv (?:monitors?|displays?|screens?)\b|\bradio (?:transmitters?|controllers?)\b|\bremote control(?:lers?|s)?\b|\bhall gimbals?\b/i,
    weight: 2,
  },

  {
    kind: "accessory",
    pattern:
      // "Hall Gimbal" is a radio's stick assembly (pilot gear above), not a camera gimbal.
      /\bantennas?\b|\b(?:lens|nd|cpl|uv)\s?filters?\b|\bdvr\b|\bvideo recorders?\b|\bstraps?\b|\bchargers?\b|\bcharging (?:boards?|hubs?|stations?|docks?)\b|(?<!hall\s)\bgimbals?\b/i,
    weight: 2,
  },
  // Power electronics that ride along with battery searches but are not batteries.
  {
    kind: "accessory",
    pattern:
      /\bsmoke stoppers?\b|\bu?bec\b|\bpdb\b|\bpower distribution boards?\b|\bpower modules?\b|\bstep[\s-]?down\b|\bregulators?\b|\b(?:voltage|lipo|battery) (?:checkers?|testers?|alarms?)\b|\bbuzzers?\b/i,
    weight: 2,
  },
];

/**
 * Clauses naming what a part FITS rather than what it IS. Cut from the connective to the next
 * separator: "Frame for DJI O3 Air Unit, 5 inch" keeps "Frame" and ", 5 inch".
 */
// A bare "Compatible" is NOT a connective: in "RC Drone Compatible F411 AIO Flight Controller"
// the product comes right after it. Only "compatible with / for / to" introduces a target.
const COMPATIBILITY_CLAUSE =
  /\b(?:for|compatible\s+(?:with|for|to)|fits?|suitable for|designed for|works with|replacement for|used (?:for|with|on)|use with|to fit|applicable (?:to|for)|supports?|supporting|suggest(?:ed)? (?:with|for)|recommended (?:for|with))\b.*?(?=[,;:|()[\]]|\s[-–—]\s|$)/gi;

/**
 * Some sellers put the compatibility word FIRST: "Compatible For Brotherhobby 2810 900KV
 * Motors…", "2/4pairs Fit for 7040 Propellers 3-Blades, for Mark4 … Frame Kit". There the
 * opening clause IS the product, so only the connective itself is dropped — cutting the whole
 * clause would cut the subject and leave the title reading as whatever it fits.
 */
const LEADING_CONNECTIVE =
  /^\s*(?:\d+(?:\/\d+)?\s*(?:pcs|pieces|pairs?|sets?|packs?)?(?:\/set)?\s+)?(?:(?:genuine|original|new|upgraded?|advanced|oem)\s+)?(?:for|compatible(?:\s+(?:with|for|to))?|fits?(?:\s+for)?|replacement for|suitable for|designed for)\b\s*/i;

/** A built-in feature is something the listing HAS: "Built-in Serial ELRS RX/VTX", "Integrated 5.8G VTX". */
const FEATURE_CLAUSE = /\b(?:built[\s-]?in|integrated|on[\s-]?board|embedded)\s+(?:[\w./+-]+\s+){0,2}[\w./+-]+/gi;

/** Brand names that contain a part noun: "T-Motor" also sells ESCs and props. */
const BRAND_NOISE = /\bt-?motor\b/gi;

export interface PartTypeReading {
  /** The kind the title is mostly about, or null when it names no part confidently. */
  kind: PartKind | null;
  /** The kind whose product noun comes FIRST — the head of the title. */
  head: PartKind | null;
  /** Per-kind score over the text that was read. */
  scores: Record<PartKind, number>;
  /** Where each kind's first product noun starts in `subject`. */
  firstNoun: Partial<Record<PartKind, number>>;
  /** The text actually scored, after compatibility and feature clauses were cut. */
  subject: string;
}

/**
 * @param keepLeadingClause When a title OPENS with "for …"/"compatible with …", keep that
 * clause's content as the subject (default): sellers often name the product there, as in
 * "Compatible For Brotherhobby 2810 900KV Motors". Pass false when the question is which exact
 * product a listing IS — there, "for DJI O3 Air Unit" is an accessory for an O3, not an O3.
 */
export function titleSubject(title: string, { keepLeadingClause = true } = {}): string {
  if (!keepLeadingClause) {
    return title
      .replace(BRAND_NOISE, " ")
      .replace(COMPATIBILITY_CLAUSE, " ")
      .replace(FEATURE_CLAUSE, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return titleSubjectKeepingLead(title);
}

function titleSubjectKeepingLead(title: string): string {
  // Compatibility clauses go before features: "Integrated AIO Module Compatible with … Frames"
  // must lose its "compatible with …" clause whole, before the feature cut can eat the word
  // "Compatible" and strand "Frames" in the subject.
  return title
    .replace(BRAND_NOISE, " ")
    .replace(LEADING_CONNECTIVE, "")
    .replace(COMPATIBILITY_CLAUSE, " ")
    .replace(FEATURE_CLAUSE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const KINDS = Object.keys(PART_KIND_LABELS) as PartKind[];

function score(text: string): { scores: Record<PartKind, number>; firstNoun: Partial<Record<PartKind, number>> } {
  const scores = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<PartKind, number>;
  const firstNoun: Partial<Record<PartKind, number>> = {};
  for (const signal of SIGNALS) {
    const match = signal.pattern.exec(text);
    if (!match) continue;
    scores[signal.kind] += signal.weight;
    if (signal.weight === 2) firstNoun[signal.kind] = Math.min(firstNoun[signal.kind] ?? Infinity, match.index);
  }
  return { scores, firstNoun };
}

export function readPartType(title: string): PartTypeReading {
  const subject = titleSubject(title);
  const { scores, firstNoun } = score(subject);

  // A subject naming both a camera and a VTX is one unit that is both — and it owns both nouns,
  // so "Camera with 600mW FPV Transmitter" heads as a combo, not as a camera.
  if (scores.camera >= 2 && scores.vtx >= 2) {
    scores.video_combo = Math.max(scores.video_combo, Math.max(scores.camera, scores.vtx) + 1);
    firstNoun.video_combo = Math.min(firstNoun.video_combo ?? Infinity, firstNoun.camera!, firstNoun.vtx!);
    delete firstNoun.camera;
    delete firstNoun.vtx;
  }

  const byPosition = (a: PartKind, b: PartKind) => (firstNoun[a] ?? Infinity) - (firstNoun[b] ?? Infinity);

  // Mostly about: highest score, ties to whichever the title names first. Below a product
  // noun's weight nothing is named confidently.
  const ranked = KINDS.filter((k) => scores[k] >= 2).sort((a, b) => scores[b] - scores[a] || byPosition(a, b));
  // Head: the first product noun. Two nouns starting at the same word are one compound — in
  // "4K Camera Drone" both "camera" and "camera drone" start at "Camera" — and the compound
  // (the stronger reading) is the head.
  const nouned = KINDS.filter((k) => firstNoun[k] !== undefined).sort((a, b) => byPosition(a, b) || scores[b] - scores[a]);

  return { kind: ranked[0] ?? null, head: nouned[0] ?? null, scores, firstNoun, subject };
}

/**
 * A title whose first phrase ENDS in an accessory noun is that accessory: "DJI O4 Air Unit Pro
 * Antenna", "Polar Vista VTX Antenna", "2-Axis FPV Camera Gimbal". English compounds put the
 * thing last and what it is for first. Not when the noun is something included — "VTX with
 * MMCX Antenna", "Frame Kit + Battery Strap".
 */
const TRAILING_ACCESSORY =
  /(?<!(?:\bwith\b|\bw\/|\bincludes?\b|\bincluding\b|\bplus\b|\band\b|\+)[^,;:|()[\]]*)\b(?:antennas?|straps?|(?:lens|nd|uv|cpl)\s?filters?|chargers?|cables?|cases?|covers?|mounts?|brackets?|holders?|canop(?:y|ies)|guards?|(?<!hall\s)gimbals?)\s*$/i;

function endsInAccessory(subject: string): boolean {
  const firstPhrase = subject.match(/^[^,;:|()[\]]*/)?.[0].trim() ?? "";
  return TRAILING_ACCESSORY.test(firstPhrase);
}

export interface PartTypeVerdict {
  ok: boolean;
  /** Set when rejected: the kind the title actually describes. */
  readAs?: PartKind;
}

/**
 * Does this listing belong in `category`?
 *
 * Two ways a listing is turned away — both require the title to NAME the other part with a
 * product noun, so a stray spec never condemns anything:
 *
 *  1. It names a different part and gives no real evidence of being the requested one.
 *     "Gemfan 51466 Tri-Blade Props" in the motor list.
 *  2. It names both, but LEADS with the other part and is mostly about it.
 *     "Blackbird V4 Brushless Motor 1960KV 5'' Drone Frame" in the frame list — while
 *     "APEX 5inch Frame + 4pcs 2205 Motors" stays, because it leads with the frame.
 *
 * Titles that name nothing clearly pass — the other gates (size class, pack quantity,
 * accessory text) still judge them — because hiding a genuine part on a guess is a worse
 * failure here than letting an ambiguous one through to a gate that can judge it.
 */
export function checkPartType(title: string, category: PartCategory): PartTypeVerdict {
  const accepts = ACCEPTS[category];
  if (!accepts) return { ok: true };

  const { kind, head, scores, firstNoun, subject } = readPartType(title);
  if (endsInAccessory(subject)) return { ok: false, readAs: "accessory" };
  const requested = Math.max(...accepts.map((k) => scores[k]));

  // The strongest competing reading; ties go to whichever the title names first, so a
  // "Brushless Whoop Quadcopter … 1102 Motors … 3-Blade Prop" reports as the drone it is.
  let other: PartKind | null = null;
  for (const k of KINDS) {
    if (accepts.includes(k)) continue;
    if (
      other === null ||
      scores[k] > scores[other] ||
      (scores[k] === scores[other] && (firstNoun[k] ?? Infinity) < (firstNoun[other] ?? Infinity))
    ) {
      other = k;
    }
  }

  if (other && scores[other] >= 2 && requested < 2 && scores[other] > requested) {
    return { ok: false, readAs: other };
  }
  if (kind && head && !accepts.includes(kind) && !accepts.includes(head)) {
    return { ok: false, readAs: kind };
  }
  return { ok: true };
}
