import { separateMount } from "@/lib/build/necessaryParts";
import type { DescribedBuild } from "./types";
import {
  categoriesFor,
  completable,
  coveredCategories,
  fitsTarget,
  LINK_LABELS,
  offersFor,
  pairVerdict,
  type AnySheet,
  type BuildTarget,
  type ContractCategory,
  type GogglesSheet,
  type RadioLink,
  type RadioSheet,
} from "@/lib/compat/contracts";
import { rankForPriority } from "@/lib/compat/ranking";
import { VALID_CELL_COUNTS_BY_FRAME_SIZE } from "@/lib/compatibility/lookupTables";
import { FRAME_SIZE_LABELS, type CellCount, type FrameSizeClass } from "@/types/taxonomy";
import { parseRequest, type Request } from "./parseRequest";

/**
 * From a parsed sentence to a complete build — every part verified to fit every other, the same
 * guarantee as the step-by-step builder, because it runs on the same engine (`offersFor` and
 * `completable` from contracts.ts) over the same catalogue.
 *
 * What the builder named is held fixed; everything they didn't name is filled in, ranked for
 * their priority. If the parts they named can't share a build, nothing is filled in and they're
 * told which of THEIR parts disagree and why. Filled-in parts are never blamed: those are ours to
 * choose, and there is always a choice that fits or the build isn't offered.
 */

export type Origin = "named" | "owned" | "filled";

export interface BuildRow {
  category: ContractCategory;
  part: AnySheet;
  origin: Origin;
  /** Why this part: "You asked for this", or the ranking's reason. */
  why: string;
  /** Index into `request.mentions` for named/owned parts. */
  mention?: number;
  /** Other parts that fit this slot given everything else in the build — what a swap can offer. */
  alternatives: AnySheet[];
}

export interface Conflict {
  /** Indexes into `request.mentions`: the parts the builder named that disagree. */
  mentions: number[];
  reason: string;
}

export type DescribeStatus = "built" | "conflict" | "unbuildable" | "empty";

export interface DescribeResult {
  status: DescribeStatus;
  request: Request;
  target?: BuildTarget;
  rows: BuildRow[];
  owned: BuildRow[];
  conflicts: Conflict[];
  /** Plain statements for the builder: unknown parts, answers chosen for them, what's closed. */
  notes: string[];
  totalUsd: number;
  /** The canopy the frame needs for its air unit and doesn't ship with — a part, in the total. */
  mount?: DescribedBuild["mount"];
}

export interface AssembleOptions {
  /** Mention indexes to leave out — "build it without the Neon motors". */
  ignore?: number[];
  /** Parts the builder swapped in from the alternatives, by category. */
  pins?: Partial<Record<ContractCategory, string>>;
}

type Answers = Pick<BuildTarget, "frameClass" | "cells" | "video">;

const CLASS_ORDER: FrameSizeClass[] = ["freestyle_5", "toothpick_3", "cinewhoop", "long_range_7", "whoop"];
const CELL_ORDER: CellCount[] = ["6S", "4S", "2S", "1S"];
const VIDEO_ORDER: BuildTarget["video"][] = ["dji", "analog", "walksnail"];
const VIDEO_WORDS: Record<BuildTarget["video"], string> = {
  dji: "DJI digital",
  walksnail: "Walksnail digital",
  hdzero: "HDZero digital",
  analog: "analog",
  none: "line of sight",
};
const SLOT_WORDS: Partial<Record<ContractCategory, string>> = {
  aio_fc_esc: "flight stacks",
  vtx_cam_combo: "air units",
  props: "sets of props",
  motor: "sets of motors",
  battery: "batteries",
  goggles: "goggles",
};

const nameOf = (p: AnySheet) => `${p.brand} ${p.model}`;
const answerKey = (t: Answers) => `${t.frameClass}|${t.cells}|${t.video}`;
const describeTarget = (t: Answers) => `${FRAME_SIZE_LABELS[t.frameClass]} on ${t.cells}, ${VIDEO_WORDS[t.video]}`;

function videoFamilies(goggles: GogglesSheet): Set<BuildTarget["video"]> {
  return new Set(
    goggles.links.map((l) => (l === "analog" ? "analog" : l === "walksnail" ? "walksnail" : l === "hdzero" ? "hdzero" : "dji"))
  );
}

/** Every frame/cells/video combination the builder's words leave open, most likely first. */
function answerSpace(req: Pick<Request, "frameClass" | "cells" | "video">, ownedGoggles?: GogglesSheet): Answers[] {
  const classes = req.frameClass ? [req.frameClass] : CLASS_ORDER;
  let videos: BuildTarget["video"][] = req.video ? [req.video] : VIDEO_ORDER;
  // Goggles they own decide the video family when they didn't say one.
  if (!req.video && ownedGoggles) {
    const fams = videoFamilies(ownedGoggles);
    videos = VIDEO_ORDER.filter((v) => fams.has(v));
  }
  const out: Answers[] = [];
  for (const frameClass of classes) {
    const valid = VALID_CELL_COUNTS_BY_FRAME_SIZE[frameClass];
    const cells = (req.cells ? [req.cells] : CELL_ORDER).filter((c) => valid.includes(c));
    for (const c of cells) for (const video of videos) out.push({ frameClass, cells: c, video });
  }
  return out;
}

/** The links an owned radio can fly on (a dual-band radio speaks two), each a separate try. */
function ownedVariants(radio?: RadioSheet, goggles?: GogglesSheet): Array<Omit<BuildTarget, keyof Answers>> {
  const links: Array<RadioLink | undefined> = radio ? radio.links : [undefined];
  return links.map((ownedRadio) => ({
    ownedRadio,
    ownedGoggles: goggles?.links,
    ownedGoggleRemotes: goggles?.remotes,
  }));
}

interface Requirement {
  /** -1 for a part pinned by a swap rather than named in the sentence. */
  mention: number;
  category: ContractCategory;
  parts: AnySheet[];
}

/** Why no part of `a` can share a build with any part of `b`, or null when some pair can. */
function pairClash(a: AnySheet[], b: AnySheet[]): string | null {
  let reason: string | null = null;
  for (const x of a) {
    for (const y of b) {
      const v = pairVerdict(x, y);
      if (v.ok) return null;
      reason ??= v.reason;
    }
  }
  return reason;
}

/**
 * Why two parts that each fit some quad never fit the same one, said along the one axis where
 * they part ways: video system, then battery, then airframe. "O4 Pro is DJI digital; the Phoenix 2
 * is an analog camera" says it; a list of every size each one fits buries it.
 */
function whyApart(nx: string, fx: Set<string>, ny: string, fy: Set<string>): string {
  const axis = (keys: Set<string>, i: number) => new Set([...keys].map((k) => k.split("|")[i]));
  const disjoint = (a: Set<string>, b: Set<string>) => ![...a].some((v) => b.has(v));
  const list = (s: Set<string>, word: (v: string) => string) => [...s].map(word).join(" or ");
  const video = (v: string) => VIDEO_WORDS[v as BuildTarget["video"]];
  const size = (v: string) => FRAME_SIZE_LABELS[v as FrameSizeClass];

  if (disjoint(axis(fx, 2), axis(fy, 2))) {
    return `${nx} is for ${list(axis(fx, 2), video)} video and ${ny} is for ${list(axis(fy, 2), video)}. A quad flies one video system.`;
  }
  if (disjoint(axis(fx, 1), axis(fy, 1))) {
    return `${nx} runs on ${list(axis(fx, 1), String)} and ${ny} is ${list(axis(fy, 1), String)}. One battery powers both, so they have to agree.`;
  }
  if (disjoint(axis(fx, 0), axis(fy, 0))) {
    return `${nx} is for a ${list(axis(fx, 0), size)} and ${ny} is for a ${list(axis(fy, 0), size)}.`;
  }
  const where = (keys: Set<string>) =>
    [...keys].map((k) => {
      const [c, cells, v] = k.split("|");
      return `${size(c)} on ${cells} ${video(v)}`;
    });
  return `${nx} fits ${where(fx).join(", ")}; ${ny} fits ${where(fy).join(", ")}. No single build has both.`;
}

export function assemble(
  text: string,
  db: readonly AnySheet[],
  unlisted: readonly AnySheet[] = [],
  options: AssembleOptions = {}
): DescribeResult {
  const everything = [...db, ...unlisted];
  const request = parseRequest(text, everything);
  const notes = [...request.notes];
  const ignore = new Set(options.ignore ?? []);
  const result = (status: DescribeStatus, more: Partial<DescribeResult> = {}): DescribeResult => ({
    status,
    request,
    rows: [],
    owned: [],
    conflicts: [],
    notes,
    totalUsd: 0,
    ...more,
  });

  if (!text.trim()) return result("empty");

  // ── What they named ──────────────────────────────────────────────────────────────────────
  const live =request.mentions.map((m, i) => ({ m, i })).filter(({ i }) => !ignore.has(i));
  for (const { m } of live) {
    if (m.status === "unknown") {
      notes.push(`"${m.text}" isn't in the verified catalogue, so it was left out. Nothing else was swapped in under its name.`);
    }
  }
  const matched = live.filter(({ m }) => m.status === "matched" && m.category);
  const ownedRadioMention = matched.find(({ m }) => m.owned && m.category === "radio");
  const ownedGogglesMention = matched.find(({ m }) => m.owned && m.category === "goggles");
  const ownedRadio = ownedRadioMention?.m.parts[0] as RadioSheet | undefined;
  const ownedGoggles = ownedGogglesMention?.m.parts[0] as GogglesSheet | undefined;

  const named: Requirement[] = matched
    .filter(({ m }) => !m.owned)
    .map(({ m, i }) => ({ mention: i, category: m.category!, parts: m.parts }));
  const ownedSheets: Array<{ mention: number; part: AnySheet }> = [];
  if (ownedRadioMention && ownedRadio) ownedSheets.push({ mention: ownedRadioMention.i, part: ownedRadio });
  if (ownedGogglesMention && ownedGoggles) ownedSheets.push({ mention: ownedGogglesMention.i, part: ownedGoggles });

  // ── Conflicts between the builder's own parts — the only conflicts ever reported ─────────
  const conflicts: Conflict[] = [];

  // Two different parts for one slot.
  for (let a = 0; a < named.length; a++) {
    for (let b = a + 1; b < named.length; b++) {
      const [x, y] = [named[a], named[b]];
      if (x.category !== y.category || x.parts.some((p) => y.parts.includes(p))) continue;
      conflicts.push({
        mentions: [x.mention, y.mention],
        reason: `Both of these are ${SLOT_WORDS[x.category] ?? `${x.category}s`}, and a quad takes one. Keep one of them.`,
      });
    }
  }

  // Pair by pair: an interface the two parts share that doesn't line up.
  const everyone = [
    ...named.map((r) => ({ mention: r.mention, parts: r.parts })),
    ...ownedSheets.map((o) => ({ mention: o.mention, parts: [o.part] })),
  ];
  for (let a = 0; a < everyone.length; a++) {
    for (let b = a + 1; b < everyone.length; b++) {
      const [x, y] = [everyone[a], everyone[b]];
      if (x.parts[0].category === y.parts[0].category) continue;
      const clash = pairClash(x.parts, y.parts);
      if (clash) conflicts.push({ mentions: [x.mention, y.mention], reason: `${clash}.` });
    }
  }

  // Against the build itself: each named part must fit the build they described, and all of
  // them must fit the SAME build — "1404 motors and a 6S battery" each fit some quad, never one.
  const space = answerSpace(request, ownedGoggles);
  const variants = ownedVariants(ownedRadio, ownedGoggles);
  const fitsBy = new Map<number, Set<string>>();
  const firstMiss = new Map<number, string>();
  for (const r of named) {
    const keys = new Set<string>();
    for (const answers of space) {
      for (const v of variants) {
        for (const p of r.parts) {
          const verdict = fitsTarget(p, { ...answers, ...v });
          if (verdict.ok) keys.add(answerKey(answers));
          else if (!firstMiss.has(r.mention)) firstMiss.set(r.mention, verdict.reason);
        }
      }
    }
    fitsBy.set(r.mention, keys);
  }
  const stated = [request.frameClass && FRAME_SIZE_LABELS[request.frameClass], request.cells, request.video && VIDEO_WORDS[request.video]]
    .filter(Boolean)
    .join(", ");
  for (const r of named) {
    if (fitsBy.get(r.mention)!.size > 0) continue;
    const why = firstMiss.get(r.mention) ?? "it fits no build in the catalogue";
    conflicts.push({
      mentions: [r.mention, ...ownedSheets.map((o) => o.mention)],
      reason: stated ? `It doesn't fit the ${stated} build you described: ${why}.` : `${why}.`,
    });
  }
  // A phrase that matched several parts ("XING2 1404 motors") is named in the builder's words.
  const label = (r: Requirement) => (r.parts.length === 1 ? nameOf(r.parts[0]) : `"${request.mentions[r.mention].text}"`);
  if (conflicts.length === 0) {
    for (let a = 0; a < named.length; a++) {
      for (let b = a + 1; b < named.length; b++) {
        const [x, y] = [named[a], named[b]];
        const fx = fitsBy.get(x.mention)!;
        const fy = fitsBy.get(y.mention)!;
        if ([...fx].some((k) => fy.has(k))) continue;
        conflicts.push({ mentions: [x.mention, y.mention], reason: whyApart(label(x), fx, label(y), fy) });
      }
    }
  }
  if (conflicts.length > 0) return result("conflict", { conflicts: dedupe(conflicts) });

  // ── Fill in everything else ──────────────────────────────────────────────────────────────
  const requirements = [...named];
  for (const [category, id] of Object.entries(options.pins ?? {})) {
    const part = everything.find((p) => p.id === id && p.category === category);
    if (part && !requirements.some((r) => r.category === category)) requirements.push({ mention: -1, category: part.category, parts: [part] });
  }
  // Each named slot holds only what they named; every other slot holds the whole shop.
  const restricted = [
    ...db.filter((p) => !requirements.some((r) => r.category === p.category)),
    ...requirements.flatMap((r) => r.parts),
  ];

  for (const answers of space) {
    for (const v of variants) {
      const t: BuildTarget = { ...answers, ...v };
      const order = categoriesFor(t);
      if (requirements.some((r) => !order.includes(r.category))) continue;
      if (!completable([], order, restricted, t)) continue;

      const chosen: AnySheet[] = [];
      const why = new Map<string, string>();
      for (const category of order) {
        if (coveredCategories(chosen).has(category)) continue;
        const open = offersFor(category, chosen, restricted, t)
          .filter((o) => o.blocked === null)
          .map((o) => o.product);
        const ranked = rankForPriority(open, request.priority);
        const pick = ranked[0]?.part ?? open[0];
        chosen.push(pick);
        if (ranked[0]) why.set(pick.id, ranked[0].why);
      }
      // `offersFor` keeps every pick completable, so this holds by construction — checked anyway.
      const clean = chosen.every((p, i) => chosen.slice(i + 1).every((q) => pairVerdict(p, q).ok) && fitsTarget(p, t).ok);
      if (!clean || !requirements.every((r) => chosen.some((p) => r.parts.includes(p)))) continue;

      const rows: BuildRow[] = chosen.map((part) => {
        const req = requirements.find((r) => r.parts.includes(part));
        const isNamed = Boolean(req && req.mention >= 0);
        const others = chosen.filter((p) => p !== part);
        const alternatives = isNamed
          ? []
          : offersFor(part.category, others, db, t)
              .filter((o) => o.blocked === null && o.product !== part && o.product.listing)
              .map((o) => o.product);
        return {
          category: part.category,
          part,
          origin: isNamed ? "named" : "filled",
          why: isNamed ? "You asked for this" : req ? "You swapped this in" : (why.get(part.id) ?? "Fits everything else in the build"),
          mention: isNamed ? req!.mention : undefined,
          alternatives,
        };
      });
      const owned: BuildRow[] = ownedSheets.map((o) => ({
        category: o.part.category,
        part: o.part,
        origin: "owned",
        why: "You already have this",
        mention: o.mention,
        alternatives: [],
      }));

      const namedSlot = (...cs: ContractCategory[]) => named.some((r) => cs.includes(r.category));
      if (!request.frameClass && !namedSlot("frame")) notes.push(`You didn't give a size, so this is a ${FRAME_SIZE_LABELS[t.frameClass]}.`);
      if (!request.cells && !namedSlot("battery") && t.frameClass !== "whoop") notes.push(`Built for ${t.cells} batteries.`);
      if (!request.video && !namedSlot("vtx_cam_combo", "camera", "vtx") && t.video !== "none") {
        notes.push(`Video is ${VIDEO_WORDS[t.video]}${ownedGoggles ? ", which your goggles show" : ""}.`);
      }
      if (ownedRadio && t.ownedRadio && ownedRadio.links.length > 1) {
        notes.push(`Your ${ownedRadio.model} flies this on ${LINK_LABELS[t.ownedRadio]}.`);
      }
      const unlistedNamed = rows.filter((r) => !r.part.listing);
      for (const r of unlistedNamed) notes.push(`${nameOf(r.part)} fits, but there's no fair new listing for it to link to.`);

      // A frame that holds its air unit only in a separately sold canopy: the canopy is a part of
      // the build, listed under the frame and counted. As a note below the list it was missed.
      const need = separateMount(chosen);
      const mount = need
        ? { name: need.mount?.title ?? `A mount for the ${need.airUnit}`, why: `Your ${need.frame} holds the ${need.airUnit} only with this.`, listing: need.mount }
        : undefined;
      if (need && !need.mount) notes.push(`Also needed: your ${need.frame} holds the ${need.airUnit} only with a separately sold mount, and none is verified yet.`);

      const totalUsd = rows.reduce((s, r) => s + (r.part.listing?.price.amount ?? 0), 0) + (need?.mount?.price.amount ?? 0);
      return result("built", { target: t, rows, owned, totalUsd: Math.round(totalUsd * 100) / 100, mount });
    }
  }

  // ── Nothing fits ─────────────────────────────────────────────────────────────────────────
  // Their parts agree with each other (or they named none), so this is the catalogue's gap, not
  // their mistake. Say what's missing, then the nearest build that does exist.
  const gear = gearReason(space, variants, restricted);
  const theirs = named.length > 0;
  const lead = gear
    ? `That can't be built: ${gear}`
    : theirs
      ? "The parts you named fit each other, but the verified catalogue doesn't have the rest of a build around them yet"
      : `There's no verified build for ${stated || "that"} yet`;
  const nearby = buildsThatExist(request, ownedGoggles, variants, restricted, requirements);
  const keep = theirs ? " with what you named" : "";
  notes.push(`${lead}.${nearby.length ? ` Verified builds that do exist${keep}: ${nearby.join("; ")}.` : ""}`);
  return result("unbuildable");
}

/**
 * When gear the builder owns is what closes the build — "your goggles cannot show analog", "the
 * whoop board's receiver is ELRS, your radio is FlySky" — that is the reason worth giving. A slot
 * where every candidate fails and one of them fails because of THEIR gear names it. Anything else
 * is the catalogue's gap, which `buildsThatExist` answers better than a part-by-part reason.
 */
function gearReason(space: Answers[], variants: Array<Omit<BuildTarget, keyof Answers>>, pool: readonly AnySheet[]): string | null {
  for (const answers of space) {
    for (const v of variants) {
      if (!v.ownedRadio && !v.ownedGoggles) return null;
      const t: BuildTarget = { ...answers, ...v };
      for (const category of categoriesFor(t)) {
        const verdicts = pool.filter((p) => p.category === category).map((p) => fitsTarget(p, t));
        if (verdicts.length === 0 || verdicts.some((x) => x.ok)) continue;
        const mine = verdicts.find((x): x is { ok: false; reason: string } => !x.ok && /\byour\b/i.test(x.reason));
        if (mine) return mine.reason;
      }
    }
  }
  // Every part fits their gear on its own, yet no complete build does — a FlySky radio and whoop
  // boards that are not ELRS still need a frame that takes them. If the same answers build without
  // the gear, the gear is the reason, and the builder should hear it.
  for (const answers of space) {
    for (const v of variants) {
      const t: BuildTarget = { ...answers, ...v };
      if (completable([], categoriesFor(t), pool, t) || !completable([], categoriesFor(answers), pool, answers)) continue;
      const size = FRAME_SIZE_LABELS[answers.frameClass];
      if (v.ownedRadio) return `No verified ${size} build works with your ${LINK_LABELS[v.ownedRadio]} radio`;
      return `No verified ${size} build works with your goggles`;
    }
  }
  return null;
}

/**
 * Where the builder CAN go from here, keeping every part they named: the nearest answers with a
 * complete build, loosening video, then cells, then size — one line per airframe.
 */
function buildsThatExist(
  req: Request,
  ownedGoggles: GogglesSheet | undefined,
  variants: Array<Omit<BuildTarget, keyof Answers>>,
  pool: readonly AnySheet[],
  requirements: Requirement[]
): string[] {
  const loosenings: Array<Partial<Request>> = [{ video: undefined }, { cells: undefined }, { frameClass: undefined, cells: undefined }];
  for (const loosen of loosenings) {
    const found = new Map<FrameSizeClass, string>();
    for (const answers of answerSpace({ ...req, ...loosen }, ownedGoggles)) {
      if (found.has(answers.frameClass)) continue;
      for (const v of variants) {
        const t: BuildTarget = { ...answers, ...v };
        const order = categoriesFor(t);
        if (requirements.some((r) => !order.includes(r.category))) continue;
        if (completable([], order, pool, t)) {
          found.set(answers.frameClass, describeTarget(answers));
          break;
        }
      }
    }
    if (found.size > 0) return [...found.values()];
  }
  return [];
}

function dedupe(conflicts: Conflict[]): Conflict[] {
  const seen = new Set<string>();
  return conflicts.filter((c) => {
    const key = `${[...c.mentions].sort().join(",")}|${c.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
