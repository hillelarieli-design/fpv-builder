import type { CellRange, Connector, HolePattern, HoleSpacing, RadioLink, Shaft, Thread, VideoLink } from "@/lib/compat/contracts";
import { norm } from "./text";

/**
 * VALUE PARSERS for the catalogue harvest — one line of a maker's or shop's spec text in, the
 * contract value it states out (or nothing). A harvested fact is only ever a parser's reading of a
 * line that is on the page; nothing is taken on a model's word. Each parser refuses what it cannot
 * read exactly: a 4mm hollow shaft is not an M5 shaft, a "20x20" with no thread is not "20x20 M2".
 */

// ── Hole patterns ───────────────────────────────────────────────────────────────────────────

const SPACING: Record<string, HoleSpacing> = {
  "30.5": "30.5x30.5",
  "30": "30.5x30.5",
  "26": "26x26",
  "25.5": "25.5x25.5",
  "25": "25.5x25.5",
  "20": "20x20",
  "19": "19x19",
  "16": "16x16",
  "12": "12x12",
  "9": "9x9",
};

/** What a hole pattern's thread rests on: the line says it, the hole diameter says it, or the standard does. */
export type ThreadBasis = "stated" | "hole" | "standard";

export interface ReadPattern {
  pattern: HolePattern;
  basis: ThreadBasis;
}

/**
 * Threads every maker uses for a spacing, so a line that gives only the spacing still names one
 * pattern. Only spacings with a single thread in practice are here:
 *   - motor mounts: 16x16 and 19x19 take M3 (22xx–28xx motors), 12x12 and 9x9 take M2 (11xx–15xx);
 *   - stacks: 30.5x30.5 is always M3 — boards drilled 4mm take M3 screws through rubber grommets.
 * 20x20, 25.5x25.5, 26x26 and 16x16 boards come in more than one thread, so they must say which.
 */
const STANDARD_THREAD: Record<"motor" | "board", Partial<Record<HoleSpacing, Thread>>> = {
  motor: { "16x16": "M3", "19x19": "M3", "12x12": "M2", "9x9": "M2" },
  board: { "30.5x30.5": "M3" },
};

/** The square hole spacings a line names, thread or not: "30x30mm", "20 x 20mm". */
export function spacings(line: string): HoleSpacing[] {
  const out = new Set<HoleSpacing>();
  for (const m of norm(line).matchAll(/(\d{1,2}(?:\.5)?)\s*(?:mm)?\s*x\s*(\d{1,2}(?:\.5)?)(?!\s*(?:mm)?\s*x\s*\d)/g)) {
    const a = SPACING[m[1]];
    if (a && a === SPACING[m[2]]) out.add(a);
  }
  return [...out];
}

type Token = { at: number; spacing: HoleSpacing } | { at: number; thread: Thread | "4mm"; basis: ThreadBasis };

function threadFromHole(mm: number): Thread | "4mm" | null {
  if (mm >= 1.3 && mm <= 1.6) return "M1.4";
  if (mm >= 1.9 && mm <= 2.3) return "M2";
  if (mm >= 2.9 && mm <= 3.3) return "M3";
  if (mm >= 3.9 && mm <= 4.1) return "4mm";
  return null;
}

/**
 * Every hole pattern a mounting line states. A thread given after a group of spacings belongs to
 * that group ("16X16/25.5X25.5mm.M2 20X20mm.M3"); a lone thread anywhere belongs to all of them.
 */
export function holePatterns(line: string, kind: "motor" | "board"): ReadPattern[] {
  const n = norm(line);
  const tokens: Token[] = [];
  for (const m of n.matchAll(/(\d{1,2}(?:\.5)?)\s*(?:mm)?\s*x\s*(\d{1,2}(?:\.5)?)(?!\s*(?:mm)?\s*x\s*\d)/g)) {
    const a = SPACING[m[1]];
    const b = SPACING[m[2]];
    if (a && a === b) tokens.push({ at: m.index!, spacing: a });
  }
  // "Mounting hole: 30.5mm", a motor's "Mounting holes: 19mm M3" — a single spacing figure, only
  // when no "AxB" pair was given. Boards and motors come in different spacings, so each is read
  // only for its own kind.
  if (tokens.length === 0) {
    const single = kind === "board" ? /(?<![\d.øx])(30\.5|25\.5|20|26)\s*mm(?!\s*x)/g : /(?<![\d.øx])(16|19|12|9)\s*mm(?!\s*x)/g;
    for (const m of n.matchAll(single)) tokens.push({ at: m.index!, spacing: SPACING[m[1]] });
  }
  if (tokens.length === 0) return [];
  // "M3", "(M2)", and "4xM3" — an "x" counting the screws may stand right before the thread.
  for (const m of n.matchAll(/(?<![a-wyz])m\s?(1\.4|2|3|4)(?![\d.])/g)) {
    const t = m[1] === "1.4" ? "M1.4" : m[1] === "2" ? "M2" : m[1] === "3" ? "M3" : "4mm";
    tokens.push({ at: m.index!, thread: t, basis: "stated" });
  }
  for (const m of n.matchAll(/(?:ø|phi|dia\.?|diameter)\s?(\d(?:\.\d)?)\s*(?:mm)?/g)) {
    const t = threadFromHole(Number(m[1]));
    if (t) tokens.push({ at: m.index!, thread: t, basis: "hole" });
  }
  tokens.sort((x, y) => x.at - y.at);
  const threads = tokens.filter((t): t is Extract<Token, { thread: unknown }> => "thread" in t);
  const out: ReadPattern[] = [];
  for (const t of tokens) {
    if (!("spacing" in t)) continue;
    const thread = threads.length === 1 ? threads[0] : (threads.find((th) => th.at > t.at) ?? threads.findLast((th) => th.at < t.at));
    let read: { thread: Thread; basis: ThreadBasis } | null = null;
    if (thread && thread.thread !== "4mm") read = { thread: thread.thread, basis: thread.basis };
    // 4mm holes on a 30.5 board are grommet holes for M3 screws; anywhere else they say nothing.
    else if (thread && thread.thread === "4mm" && t.spacing === "30.5x30.5" && kind === "board") read = { thread: "M3", basis: thread.basis };
    else if (!thread) {
      const std = STANDARD_THREAD[kind][t.spacing];
      if (std) read = { thread: std, basis: "standard" };
    }
    if (!read) continue;
    const pattern = `${t.spacing} ${read.thread}` as HolePattern;
    if (!out.some((o) => o.pattern === pattern)) out.push({ pattern, basis: read.basis });
  }
  return out;
}

/**
 * BetaFPV's way of writing a motor mount: screws, thread and the circle they sit on —
 * "3-M1.4-φ6.6mm", "3*M1.4 EQS ø6.6", "4-M2-φ9mm". Three M1.4 screws on a 6.6mm circle is the
 * whoop pattern; four on 9 or 12mm is the 9x9 / 12x12 pattern the hand-verified catalogue already
 * records for these motors and frames (BetaFPV's LAVA 1104 and Pavo20 Pro II both say "4-M2-φ9mm").
 */
export function circlePattern(line: string): HolePattern | null {
  const n = norm(line);
  const m = n.match(/(?<![\d.])([34])\s*(?:x|-)?\s*-?\s*m\s?(1\.4|2|3)\s*(?:x\s*\d+(?:\.\d)?\s*)?(?:eqs|-|\s)*\s*ø?\s*(\d{1,2}(?:\.\d)?)\s*mm/);
  if (!m) return null;
  const [count, thread, circle] = [Number(m[1]), m[2], Number(m[3])];
  if (count === 3 && thread === "1.4" && circle === 6.6) return "3-hole ø6.6 M1.4";
  if (count === 4 && (circle === 9 || circle === 12)) return `${circle}x${circle} M${thread}` as HolePattern;
  return null;
}

/**
 * The screw thread a board's own mounting text names: "enlarged 1.2mm FC holes allow 1.4mm screws
 * to fit", "4 * M1.4*5 Self-tapping Screws", "M2 grommets". Null when it names none, or two.
 */
export function boardScrewThread(lines: string[]): { thread: Thread; quote: string } | null {
  const found = new Map<Thread, string>();
  for (const l of lines) {
    const n = norm(l);
    if (!/(screw|grommet|standoff|bolt|fc hole|mounting hole)/.test(n) || /(motor|prop|camera|antenna|vtx|canopy)/.test(n)) continue;
    for (const m of n.matchAll(/(?<![a-wyz\d.])m\s?(1\.4|2|3)(?![\d.])|(?<![\d.])(1\.4|2|3)\s*mm\s*screws?/g)) {
      const v = (m[1] ?? m[2]) as "1.4" | "2" | "3";
      const t: Thread = v === "1.4" ? "M1.4" : v === "2" ? "M2" : "M3";
      if (!found.has(t)) found.set(t, l);
    }
  }
  if (found.size !== 1) return null;
  const [[thread, quote]] = [...found.entries()];
  return { thread, quote };
}

// ── Cells and voltage ───────────────────────────────────────────────────────────────────────

const NOMINAL_VOLTS: Array<[number, number, number]> = [
  [3.7, 3.85, 1],
  [7.4, 7.7, 2],
  [11.1, 11.55, 3],
  [14.8, 15.4, 4],
  [18.5, 19.25, 5],
  [22.2, 23.1, 6],
];

/** A cell-count range a line states: "3-6S", "2S~4S", "4S/6S", "6S", or an input-voltage range. */
export function cellRange(line: string): CellRange | null {
  const n = norm(line).replace(/\d+\s*s\s*\d+\s*p/g, " ").replace(/\d+n\d+p/g, " ");
  const range = n.match(/(?<![\d.])(\d{1,2})\s*s?\s*(?:-|to)\s*(\d{1,2})\s*s(?![a-z])/);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    if (lo >= 1 && hi <= 12 && lo <= hi) return [lo, hi];
  }
  const singles = [...n.matchAll(/(?<![\d.a-z])(\d{1,2})\s*s(?:\s*lipo|\s*li-?ion|\s*battery|\s*hv)?(?![a-z\d])/g)]
    .map((m) => Number(m[1]))
    .filter((c) => c >= 1 && c <= 12);
  if (singles.length) return [Math.min(...singles), Math.max(...singles)];
  const volts = n.match(/(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s*v?\s*-\s*(\d{1,2}(?:\.\d{1,2})?)\s*v(?![a-z])/);
  if (volts) {
    const lo = Math.ceil(Number(volts[1]) / 4.2 - 0.02);
    const hi = Math.floor(Number(volts[2]) / 4.2 + 0.02);
    if (lo >= 1 && hi >= lo && hi <= 12) return [lo, hi];
  }
  return null;
}

/** A battery's own cell count, from "6S" or a nominal voltage ("22.2V"). */
export function batteryCells(line: string): number | null {
  const range = cellRange(line);
  if (range && range[0] === range[1]) return range[0];
  const n = norm(line);
  for (const m of n.matchAll(/(?<![\d.])(\d{1,2}\.\d{1,2})\s*v(?![a-z])/g)) {
    const v = Number(m[1]);
    const hit = NOMINAL_VOLTS.find(([lo, hi]) => v >= lo && v <= hi);
    if (hit) return hit[2];
  }
  return null;
}

// ── Numbers with units ──────────────────────────────────────────────────────────────────────

/** Every KV figure on a line: "1950KV", "KV: 2160", "1750/1950KV". */
export function kvValues(line: string): number[] {
  const n = norm(line);
  const out = new Set<number>();
  for (const m of n.matchAll(/(?<![\d.])(\d{3,5})\s*kv(?![a-z])/g)) out.add(Number(m[1]));
  for (const m of n.matchAll(/(?<![a-z])kv\s*(?:value)?\s*[:=|]?\s*(\d{3,5})(?![\d.])/g)) out.add(Number(m[1]));
  // "1750/1950/2450KV": every number joined to the KV figure by slashes
  for (const m of n.matchAll(/((?:\d{3,5}\s*\/\s*)+\d{3,5})\s*kv/g)) for (const v of m[1].split("/")) out.add(Number(v.trim()));
  return [...out].filter((v) => v >= 300 && v <= 60000);
}

/** Every current figure on a line, in amps: "55A", "Continuous Current: 70A", "45A(10s)". */
export function ampValues(line: string): number[] {
  const n = norm(line);
  return [...n.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d{1,2})?)\s*a(?![a-z])/g)].map((m) => Number(m[1])).filter((a) => a > 0 && a < 400);
}

/** Capacity in mAh: "1300mAh". */
export function mahValue(line: string): number | null {
  const m = norm(line).match(/(?<![\d.])(\d{2,5})\s*mah/);
  return m ? Number(m[1]) : null;
}

/** Discharge rating: "120C" (not "60°C"). */
export function dischargeC(line: string): number | null {
  const m = norm(line).match(/(?<![\d.°])(\d{2,3})\s*c(?![a-z\d])/);
  return m ? Number(m[1]) : null;
}

/** A motor shaft or prop bore: M5 (5mm), 2mm, 1.5mm or 1mm. A 4mm hollow shaft is none of them. */
export function shaftValue(line: string): Shaft | null {
  const n = norm(line);
  if (/(?<![\d.])1\.5\s*mm/.test(n)) return "1.5mm";
  if (/(?<![a-z])m5(?![\d.])|(?<![\d.])5(?:\.0)?\s*mm/.test(n)) return "M5";
  if (/(?<![\d.])2(?:\.0)?\s*mm/.test(n)) return "2mm";
  if (/(?<![\d.])1(?:\.0)?\s*mm/.test(n)) return "1mm";
  return null;
}

/** The battery plug a line names. */
export function connectorValue(line: string): Connector | null {
  const n = norm(line);
  if (/xt-?60/.test(n)) return "XT60";
  if (/xt-?30/.test(n)) return "XT30";
  if (/xt-?90/.test(n)) return "XT90";
  if (/(?<![a-z])ec5(?![\d])/.test(n)) return "EC5";
  if (/bt\s?2\.0/.test(n)) return "BT2.0";
  if (/ph\s?2\.0/.test(n)) return "PH2.0";
  return null;
}

/** Propeller or airframe size in inches: '5.1"', "5 inch", "5-inch", "up to 7in". */
export function inchValues(line: string): number[] {
  const n = norm(line);
  return [...n.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s*-?\s*(?:"|''|inch(?:es)?|in(?![a-z]))/g)]
    .map((m) => Number(m[1]))
    .filter((v) => v >= 1 && v <= 13);
}

/**
 * The prop size a frame line gives, read only next to the word "prop": "Propeller Size: up to 5.1
 * inch", "supports 7" props", "props: 3-3.6 inches" (the largest). A line about 6" ARMS or a 5" frame
 * elsewhere in the sentence says nothing about the props.
 */
export function propInchNear(line: string): number | null {
  const n = norm(line);
  const vals: number[] = [];
  for (const m of n.matchAll(/prop(?:eller)?s?(?:\s*(?:size|diameter|compatib\w*|support\w*|max\w*|up to|fit\w*|recommended|clearance|:|-|\(|\|))*\s*:?\s*(?:up to\s*|max\.?\s*|\d(?:\.\d+)?\s*-\s*)?(\d{1,2}(?:\.\d{1,2})?)\s*(?:"|''|inch(?:es)?|in(?![a-z])|-inch)/g)) vals.push(Number(m[1]));
  for (const m of n.matchAll(/(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s*(?:"|''|-?\s*inch(?:es)?|in(?![a-z]))\s*(?:props?|propellers?)/g)) vals.push(Number(m[1]));
  const ok = vals.filter((v) => v >= 1 && v <= 13);
  if (ok.length) return Math.max(...ok);
  const mm = n.match(/prop(?:eller)?s?[^.]{0,30}?(?<![\d.])(\d{2,3}(?:\.\d)?)\s*mm/);
  if (mm) {
    const inch = Number(mm[1]) / 25.4;
    if (inch >= 1 && inch <= 13) return Math.round(inch * 100) / 100;
  }
  return null;
}

/** A propeller diameter given in millimetres ("Prop Diameter: 130.3mm", "45mm"), in inches. */
export function propMmToInch(line: string): number | null {
  const m = norm(line).match(/(?<![\d.])(\d{2,3}(?:\.\d+)?)\s*mm/);
  if (!m) return null;
  const inch = Number(m[1]) / 25.4;
  return inch >= 1 && inch <= 13 ? Math.round(inch * 100) / 100 : null;
}

/** Blade count: "3-Blade", "tri-blade", "5x4.3x3", Gemfan's "4935-3". */
export function bladeCount(line: string): number | null {
  const n = norm(line);
  const m = n.match(/(?<![\d.])([2-8])\s*-?\s*blade/) ?? n.match(/blades?\s*(?:count|number|qty)?\s*[:|]\s*([2-8])(?![\d.])/) ?? n.match(/\d{2,3}\s*mm\s*x\s*([2-8])\s*blades?/);
  if (m) return Number(m[1]);
  if (/\btri-?blade|three-?blade|triblade/.test(n)) return 3;
  if (/\bbi-?blade|two-?blade|biblade/.test(n)) return 2;
  if (/\bquad-?blade|four-?blade/.test(n)) return 4;
  const x = n.match(/(?<![\d.])\d(?:\.\d+)?\s*x\s*\d(?:\.\d+)?\s*x\s*([2-6])(?![\d.])/);
  if (x) return Number(x[1]);
  return null;
}

/** Camera face widths a line gives in millimetres, among the sizes FPV cameras come in. */
export function cameraWidths(line: string): number[] {
  const n = norm(line);
  const out = new Set<number>();
  for (const m of n.matchAll(/(?<![\d.])(14|19|20|21|21\.8|22|28)\s*(?:mm)?(?=\s*(?:mm|\/|,|or|and|-|x|$|\)|\s))/g)) out.add(Number(m[1]));
  return [...out];
}

// ── Links ───────────────────────────────────────────────────────────────────────────────────

/** Digital and analog video systems a line names. */
export function videoLinks(line: string): VideoLink[] {
  const n = norm(line);
  const out: VideoLink[] = [];
  // "O4 Pro", "O4 Air Unit Pro" — Pyrodrone's "DJI O4 Air Unit Pro - Digital Transmission System"
  // was being read as the 1S–3S plain O4.
  const PRO = /o4\s*(?:air\s*unit\s*)?pro|air\s*unit\s*pro/g;
  if (PRO.test(n)) out.push("dji_o4_pro");
  if (/(?<![a-z])o4(?!\s*pro)(?![a-z\d])/.test(n.replace(PRO, ""))) out.push("dji_o4");
  if (/(?<![a-z\d])o3(?![a-z\d])/.test(n)) out.push("dji_o3");
  if (/walksnail|avatar/.test(n)) out.push("walksnail");
  if (/hd\s?zero/.test(n)) out.push("hdzero");
  if (/(?<![a-z])analog(?:ue)?(?![a-z])/.test(n)) out.push("analog");
  return out;
}

/** Radio control links a line names. A "4-in-1" multi-protocol module speaks FrSky D16 and FlySky AFHDS 2A. */
export function radioLinks(line: string): RadioLink[] {
  const n = norm(line);
  const out = new Set<RadioLink>();
  const elrs = /elrs|expresslrs|express lrs/.test(n);
  if (elrs && /2\.4\s*g|2400|2\.4ghz|2\.4 ghz/.test(n)) out.add("elrs_2_4");
  if (elrs && /915|900\s*m|868|900mhz/.test(n)) out.add("elrs_900");
  if (elrs && /dual[-\s]?band|gemini/.test(n)) out.add("elrs_2_4");
  if (/crossfire|tbs\s*cf(?![a-z])/.test(n)) out.add("crossfire");
  if (/4\s*-?\s*in\s*-?\s*1|multi-?protocol|cc2500.*a7105/.test(n) && !elrs) {
    out.add("frsky_d16");
    out.add("flysky_afhds");
  }
  if (/frsky/.test(n) && /d16|accst/.test(n)) out.add("frsky_d16");
  // A CC2500 radio module speaks FrSky D8/D16 (and Futaba, Corona), not ExpressLRS.
  if (/cc2500/.test(n) && !elrs) out.add("frsky_d16");
  if (/afhds\s*-?\s*2a/.test(n)) out.add("flysky_afhds");
  return [...out];
}
