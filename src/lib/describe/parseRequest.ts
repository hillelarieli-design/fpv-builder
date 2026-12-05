import type { AnySheet, BuildTarget, ContractCategory } from "@/lib/compat/contracts";
import { FRAME_SIZE_LABELS, type CellCount, type FrameSizeClass } from "@/types/taxonomy";
import { VALID_CELL_COUNTS_BY_FRAME_SIZE } from "@/lib/compatibility/lookupTables";
import type { ResolvedPriority } from "@/lib/build/recommendation";
import { CATEGORY_WORDS, STOP_WORDS, fixTypos, isKnownBrand, normalize, tokenize } from "./vocabulary";

/**
 * A builder's sentence — typed, or spoken and transcribed — read into what the assembler needs:
 * the airframe, cells and video they asked for, how to rank, and every part they named.
 *
 * The one rule that matters: a named part maps ONLY to a catalogue part of the same brand whose
 * model words were said. "SpeedyBee F405 stack" never quietly becomes the SoloGood F405 stack —
 * if the catalogue has no SpeedyBee, the mention comes back `unknown` and the builder is told so.
 */

export interface Mention {
  /** The words the builder used, as they appear in their sentence. */
  text: string;
  /** Character range in the original sentence, for highlighting. */
  start: number;
  end: number;
  category?: ContractCategory;
  /** Catalogue parts this mention could be — all equally good matches. Empty when unknown. */
  parts: AnySheet[];
  /** "I have a Boxer" — gear they already own, so it shapes the build but isn't bought. */
  owned: boolean;
  status: "matched" | "unknown";
}

export interface Request {
  text: string;
  frameClass?: FrameSizeClass;
  cells?: CellCount;
  video?: BuildTarget["video"];
  priority: ResolvedPriority;
  mentions: Mention[];
  /** Things the parser understood but could not honour, said plainly. */
  notes: string[];
}

/** Other names people use for a catalogue brand. */
const BRAND_ALIASES: Record<string, string[]> = {
  flyfishrc: ["flyfish"],
  hqprop: ["hq"],
  fatshark: ["fat"],
  walksnail: ["caddx", "caddxfpv", "avatar"],
  tbs: ["crossfire"],
  betafpv: ["beta"],
  radiomaster: [],
  sologood: [],
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function brandTokens(brand: string): string[] {
  const base = squash(brand);
  return [base, ...(BRAND_ALIASES[base] ?? [])];
}

/** Spec-only tokens never identify a part on their own: "5inch", "6s", "30mm". */
const isSpecToken = (t: string) => /^\d+(?:\.\d+)?(?:inch|s|mm|a)$/.test(t);
/**
 * Size and cell words are build answers, read from the whole sentence — never part names. Left in
 * the index, "5 inch 6S" would match every 6S battery and '3"' props.
 */
const isAnswerToken = (t: string) => /^\d+(?:\.\d+)?(?:inch|s)$/.test(t);
/** A token specific enough that, if it matches nothing, the builder named something we lack. */
const isSpecific = (t: string) => (/[a-z]/.test(t) && /\d/.test(t)) || /^\d{3,}$/.test(t);
/**
 * A video system said on its own — "5 inch, walksnail", "dji" — is the build's video, read from the
 * whole sentence, not a part they named and we lack. With a part noun ("walksnail goggles") it is.
 */
const VIDEO_SYSTEM_WORDS = new Set(["walksnail", "avatar", "hdzero", "dji"]);
/** Words that size the airframe, as tokens: "whoop", "cinewhoop", "toothpick", "ducted", "3inch". */
const SIZE_WORD = /^(?:whoops?|cinewhoops?|toothpicks?|ducted|\d+(?:\.\d+)?inch)$/;

/** Whether a cell or size word said with a part ("6s", "5inch") agrees with that part's sheet. */
function saysFits(p: AnySheet, token: string): boolean {
  const cells = token.match(/^(\d)s$/);
  if (cells) {
    const n = Number(cells[1]);
    if (p.category === "battery") return p.cells === n;
    if (p.category === "motor" || p.category === "aio_fc_esc" || p.category === "vtx_cam_combo") return n >= p.cells[0] && n <= p.cells[1];
    return true;
  }
  const inch = token.match(/^(\d+(?:\.\d+)?)inch$/);
  if (inch) {
    const size = Number(inch[1]);
    if (p.category === "props") return Math.abs(p.diameterInch - size) < 0.6;
    if (p.category === "frame") return readFrameClass(token) === p.frameClass;
  }
  return true;
}

interface Indexed {
  part: AnySheet;
  brand: Set<string>;
  model: Set<string>;
}

function modelTokens(p: AnySheet): string[] {
  let m = p.model.replace(/\([^)]*\)/g, " ");
  // A frame's name carries the air unit it fits ("Volador II VD5 O4 Pro") — saying "O4 Pro" means
  // the air unit, not that frame.
  if (p.category === "frame") m = m.replace(/\bO[34](?:\s*(?:Pro|Wide))?\b/gi, " ");
  const words = tokenize(m).filter(
    (t) => !STOP_WORDS.has(t) && !isAnswerToken(t) && !CATEGORY_WORDS.some((c) => c.words.includes(t))
  );
  const extra: string[] = [];
  if (p.category === "motor") extra.push(`${p.kv}kv`, p.stator.toLowerCase());
  if (p.category === "battery") extra.push(`${p.mah}mah`);
  return [...words, ...extra];
}

function buildIndex(db: readonly AnySheet[]) {
  const parts: Indexed[] = db.map((part) => {
    const brand = brandTokens(part.brand);
    return { part, brand: new Set(brand), model: new Set(modelTokens(part).filter((t) => !brand.includes(t))) };
  });
  const df = new Map<string, number>();
  for (const x of parts) for (const t of x.model) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log(1 + parts.length / (df.get(t) ?? parts.length));
  const brands = new Set(parts.flatMap((x) => [...x.brand]));
  return { parts, idf, brands };
}

// ── Clauses ─────────────────────────────────────────────────────────────────────────────────

const CLAUSE_SPLIT = /,|;|\+|&|\band\b|\bwith\b|\bplus\b|\balso\b|\bbut\b|\bthen\b|\.(?=\s|$)/gi;
const OWNING = /\b(i have|i've got|ive got|i got|i own|already have|i already|i'm using|im using)\b|\bmy\b/i;
const WANTING = /\b(want|need|build|buy|give me|make|get me|looking for)\b/i;

interface Span {
  text: string;
  start: number;
  end: number;
}

function clausesOf(text: string): Span[] {
  const out: Span[] = [];
  let last = 0;
  for (const m of text.matchAll(CLAUSE_SPLIT)) {
    out.push({ text: text.slice(last, m.index), start: last, end: m.index });
    last = m.index + m[0].length;
  }
  out.push({ text: text.slice(last), start: last, end: text.length });
  return out.map(trimSpan).filter((c) => c.text.length > 0);
}

function trimSpan(c: Span): Span {
  const lead = c.text.length - c.text.trimStart().length;
  const t = c.text.trim();
  return { text: t, start: c.start + lead, end: c.start + lead + t.length };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function categoryOf(clause: string): ContractCategory | undefined {
  const n = normalize(clause);
  let best: { category: ContractCategory; at: number } | undefined;
  for (const { category, words } of CATEGORY_WORDS) {
    for (const w of words) {
      const at = n.search(new RegExp(`\\b${escapeRe(w)}\\b`));
      // The noun comes last in how people name parts — "F405 stack", "O4 Pro air unit" — so the
      // last category word in the clause decides.
      if (at >= 0 && (!best || at > best.at)) best = { category, at };
    }
  }
  return best?.category;
}

/** Filler at the edges of a clause, so the highlighted text is the part's name and nothing else. */
const LEADING_FILLER =
  /^(?:(?:i|want|wanna|need|would|like|a|an|the|some|my|uh|um|have|got|own|already|it|use|using|i'm|im|i've|ive|to|build|me|give|get|make|please|so|okay|ok|and|also|plus)\b[\s,]*)+/i;
const TRAILING_FILLER = /(?:[\s,.!?]+|\b(?:please|uh|um|too)\b)+$/i;

function trimFiller(c: Span): Span {
  const lead = c.text.match(LEADING_FILLER)?.[0].length ?? 0;
  const rest = c.text.slice(lead);
  const tail = rest.match(TRAILING_FILLER)?.[0].length ?? 0;
  const t = rest.slice(0, rest.length - tail);
  return t ? { text: t, start: c.start + lead, end: c.start + lead + t.length } : c;
}

// ── Build answers read from the whole sentence ──────────────────────────────────────────────

/** A size word in front of an airframe word: "mini whoop", "micro quad", "baby toothpick". */
const AIRFRAME_SIZE_WORDS = /\b(mini|tiny|micro|baby|little|small)\s+(whoops?|cinewhoops?|toothpicks?|quads?|drones?|quadcopters?)\b/gi;

function readFrameClass(n: string): FrameSizeClass | undefined {
  if (/\b(cinewhoop|cine whoop|ducted|duct)\b/.test(n)) return "cinewhoop";
  if (/\b(tiny ?whoop|whoop|65mm|75mm)\b/.test(n)) return "whoop";
  if (/\b(toothpick|3inch|3\.5inch)\b/.test(n)) return "toothpick_3";
  if (/\b(7inch|7\.5inch|long range|lr)\b/.test(n)) return "long_range_7";
  if (/\b(5inch|5\.1inch)\b/.test(n)) return "freestyle_5";
  if (/\b2(?:\.\d)?inch\b/.test(n)) return "cinewhoop";
  return undefined;
}

function readVideo(n: string): BuildTarget["video"] | undefined {
  // No "line of sight": that kind of build was removed, every build here is flown FPV.
  if (/\b(walksnail|avatar)\b/.test(n)) return "walksnail";
  if (/\bhdzero\b/.test(n)) return "hdzero";
  if (/\banalog(?:ue)?\b/.test(n)) return "analog";
  if (/\b(dji|o4|o3|digital|air unit|airunit)\b/.test(n)) return "dji";
  return undefined;
}

function readPriority(n: string): ResolvedPriority {
  if (/\b(cheap|cheapest|budget|affordable|inexpensive|low cost|save money)\b/.test(n)) return "budget";
  if (/\b(fast|fastest|punchy|powerful|performance|race|racing|speed)\b/.test(n)) return "performance";
  if (/\b(durable|tough|crash|bash|bashing|sturdy|indestructible)\b/.test(n)) return "durability";
  if (/\b(easy|beginner|beginners|first|simple|learn|learning)\b/.test(n)) return "ease_of_build";
  return "neutral";
}

const SUPPORTED_CELLS: CellCount[] = ["1S", "2S", "4S", "6S"];

// ── The parser ──────────────────────────────────────────────────────────────────────────────

export function parseRequest(text: string, db: readonly AnySheet[]): Request {
  // Every word read past a typo is said, so a wrong guess shows instead of quietly shaping the build.
  const notes: string[] = fixTypos(text.toLowerCase()).fixes.map((f) => `Read “${f.said}” as “${f.readAs}”.`);
  if (/\b(line of sight|no camera|no fpv)\b/.test(text.toLowerCase())) notes.push("Every build here is flown FPV, so this one has a camera and goggles.");
  const { parts, idf, brands } = buildIndex(db);

  const mentions: Mention[] = [];
  // Size words said inside a part's mention that aren't that part's own words: "o4 pro whoop" is an
  // O4 Pro AND a whoop. Blanked with the mention, the whoop was lost and a 5" was built.
  const sizeWordsInMentions: string[] = [];
  let owning = false;
  const pieces = clausesOf(text);
  for (let i = 0; i < pieces.length; i++) {
    const clause = pieces[i];
    // Ownership carries across "and"/"with" ("I have a Boxer and DJI goggles") but stops at a new
    // sentence or at a want ("…but I want an O4 Pro").
    const separator = i > 0 ? text.slice(pieces[i - 1].end, clause.start) : "";
    if (/[.;]/.test(separator) || WANTING.test(clause.text)) owning = false;
    if (OWNING.test(clause.text)) owning = true;

    const category = categoryOf(clause.text);
    // "mini whoop", "tiny whoop", "a little toothpick": the size word describes the airframe, it
    // is not part of a product's name. Left in, "mini" matched a shop part with Mini in its name and
    // the whoop they asked for became a 5" build.
    // Typos fixed first, so "mini whop" is caught too.
    const spoken = fixTypos(clause.text.toLowerCase()).text.replace(AIRFRAME_SIZE_WORDS, "$2");
    const content = tokenize(spoken).filter(
      (t) => !STOP_WORDS.has(t) && !isAnswerToken(t) && !CATEGORY_WORDS.some((c) => c.words.includes(t))
    );
    if (content.length === 0) continue;
    const namedBrands = content.filter((t) => brands.has(t) || isKnownBrand(t));

    // Score every part: model words said, weighted by how rare they are, plus a little for brand.
    let best = 0;
    let top: Indexed[] = [];
    for (const x of parts) {
      if (category && x.part.category !== category) continue;
      // A named brand must be this part's brand — never another maker's look-alike.
      if (namedBrands.length > 0 && !namedBrands.some((b) => x.brand.has(b))) continue;
      const modelHits = content.filter((t) => x.model.has(t));
      const brandHit = content.some((t) => x.brand.has(t));
      if (modelHits.length === 0 && !(brandHit && category)) continue;
      const score = modelHits.reduce((s, t) => s + idf(t), 0) + (brandHit ? 0.5 : 0);
      if (score > best + 1e-9) {
        best = score;
        top = [x];
      } else if (Math.abs(score - best) <= 1e-9) top.push(x);
    }

    // "Zeee 6S 1500mAh" names the 6S pack, not the 4S one with the same name and capacity. Cells
    // and sizes said inside a part's name narrow it; if nothing is left, we don't carry that one.
    const said = tokenize(clause.text).filter(isAnswerToken);
    const narrowed = top.filter((x) => said.every((t) => saysFits(x.part, t)));
    const lost = top.length > 0 && narrowed.length === 0;
    top = narrowed;

    // A specific word ("V5", "F405", a brand) the best match doesn't account for means the builder
    // asked for a part we don't carry — say so rather than hand them a near miss.
    const accounted = new Set(top.flatMap((x) => [...x.model, ...x.brand]));
    const unplaced = content.filter(
      (t) =>
        !accounted.has(t) && !isSpecToken(t) && t !== "o3" && t !== "o4" && !(!category && VIDEO_SYSTEM_WORDS.has(t)) &&
        (isSpecific(t) || isKnownBrand(t) || brands.has(t))
    );
    // With a part noun and nothing matched, the remaining words are the name of a part we don't
    // know at all ("neon motors").
    const named = content.filter((t) => !isSpecToken(t) && !/^\d+$/.test(t));

    const span = trimFiller(clause);
    if (top.length > 0 && unplaced.length === 0) {
      mentions.push({ ...span, category: category ?? top[0].part.category, parts: top.map((x) => x.part), owned: owning, status: "matched" });
      sizeWordsInMentions.push(...tokenize(clause.text).filter((t) => !accounted.has(t) && SIZE_WORD.test(t)));
    } else if (lost || unplaced.length > 0 || (category && named.length > 0)) {
      mentions.push({ ...span, category, parts: [], owned: owning, status: "unknown" });
    }
  }

  // The build's answers come from the words OUTSIDE the parts they named: the "6S" in "Zeee 6S
  // 1500mAh" belongs to that battery, so if the battery can't fly with their motors, the conflict
  // names the battery — not a "6S build" they never asked for.
  let rest = text;
  for (const m of mentions) if (m.status === "matched") rest = rest.slice(0, m.start) + " ".repeat(m.end - m.start) + rest.slice(m.end);
  const n = normalize(`${rest} ${sizeWordsInMentions.join(" ")}`);

  let cells: CellCount | undefined;
  const cellMatch = n.match(/\b([1-8])s\b/);
  if (cellMatch) {
    const c = `${cellMatch[1]}S` as CellCount;
    if (SUPPORTED_CELLS.includes(c)) cells = c;
    else notes.push(`${cellMatch[1]}S isn't a battery size the verified catalogue builds. It covers 1S, 2S, 4S and 6S.`);
  }
  const frameClass = readFrameClass(n);
  if (frameClass && cells && !VALID_CELL_COUNTS_BY_FRAME_SIZE[frameClass].includes(cells)) {
    notes.push(
      `A ${FRAME_SIZE_LABELS[frameClass]} runs ${VALID_CELL_COUNTS_BY_FRAME_SIZE[frameClass].join(" or ")}, not ${cells}, so the ${cells} was set aside.`
    );
    cells = undefined;
  }

  return {
    text,
    frameClass,
    cells,
    video: readVideo(n),
    priority: readPriority(n),
    // Only a radio or goggles can be "already owned" in a way that changes the build.
    mentions: mentions.map((m) => (m.owned && m.category !== "radio" && m.category !== "goggles" ? { ...m, owned: false } : m)),
    notes,
  };
}
