import { VERIFIED_PARTS } from "@/lib/compat/catalog";
import { categoriesFor, fitsTarget, notNeeded, type AnySheet, type BuildTarget, type ContractCategory } from "@/lib/compat/contracts";
import { rankForPriority } from "@/lib/compat/ranking";
import type { ResolvedPriority } from "@/lib/build/recommendation";
import { pairOutcome, specsOfSheet, targetOutcome, type CheckedPart } from "./aiSheets";

/**
 * Every slot of the build filled — around the parts the builder named, which never move.
 *
 * A depth-first search over the verified catalogue: each slot takes the best-ranked part that fits
 * the build's answers and every part already chosen (the exact engine where both parts are
 * verified, the fact rules where one came from Gemini). A dead end backs up and tries the next
 * part, so a build that exists is always found. A slot nothing in the catalogue can fill comes
 * back named, with the reason — the caller asks Gemini for that one slot, never silently drops it.
 */

type Answers = Pick<BuildTarget, "frameClass" | "cells" | "video">;

export interface FixedSlot {
  slot: ContractCategory;
  /** The part(s) the builder's words could be — "XING2 2207 motors" is two KVs; the search picks the one that fits. */
  candidates: CheckedPart[];
  owned: boolean;
}

export interface FillResult {
  chosen: CheckedPart[];
  /** Slots no catalogue part could fill around the named parts, and why. */
  missing: Array<{ slot: ContractCategory; reason: string }>;
}

const NODE_BUDGET = 60_000;

const asChecked = (p: AnySheet): CheckedPart => ({ slot: p.category, name: `${p.brand} ${p.model}`, specs: specsOfSheet(p), sheet: p });

/** Slots a part already covers: a whoop board that is also the receiver and the VTX. */
function covered(chosen: CheckedPart[]): Set<ContractCategory> {
  const out = new Set<ContractCategory>();
  for (const p of chosen) {
    if (p.slot !== "aio_fc_esc") continue;
    if (p.specs.builtInRx) out.add("rx");
    if (p.specs.builtInAnalogVtx) out.add("vtx");
    // A DJI remote (its receiver is the air unit) or a radio that comes with a receiver.
    if (p.sheet) for (const n of notNeeded([p.sheet])) out.add(n.category);
  }
  return out;
}

function fitsAnswers(p: CheckedPart, t: Answers): boolean {
  if (p.sheet) return fitsTarget(p.sheet, t).ok;
  return targetOutcome(p, t) === null;
}

/** Fits everything chosen so far; how many interfaces it leaves unconfirmed, or null on a clash. */
function unknownsAgainst(p: CheckedPart, chosen: CheckedPart[]): number | null {
  let unknown = 0;
  for (const c of chosen) {
    const o = pairOutcome(p, c);
    if (o.clash) return null;
    unknown += o.unknown.length;
  }
  return unknown;
}

export function fillBuild(
  t: Answers,
  fixed: FixedSlot[],
  priority: ResolvedPriority,
  options: { avoid?: string[] } = {}
): FillResult {
  const avoid = new Set((options.avoid ?? []).map((a) => a.toLowerCase()));
  const ownedRadio = fixed.find((f) => f.owned && f.slot === "radio");
  const ownedGoggles = fixed.find((f) => f.owned && f.slot === "goggles");
  const slots = categoriesFor({
    ...t,
    ownedRadio: ownedRadio ? "elrs_2_4" : undefined,
    ownedGoggles: ownedGoggles ? ["analog"] : undefined,
  });
  for (const f of fixed) if (!slots.includes(f.slot)) slots.push(f.slot);

  // The builder's parts first (they constrain everything), then the rest in build order.
  const fixedBySlot = new Map(fixed.map((f) => [f.slot, f]));
  const order = [...slots.filter((s) => fixedBySlot.has(s)), ...slots.filter((s) => !fixedBySlot.has(s))];

  const pool = new Map<ContractCategory, CheckedPart[]>();
  for (const slot of order) {
    const f = fixedBySlot.get(slot);
    if (f) {
      pool.set(slot, f.candidates.filter((c) => fitsAnswers(c, t)));
      continue;
    }
    const fitting = VERIFIED_PARTS.filter((p) => p.category === slot && fitsTarget(p, t).ok && !avoid.has(`${p.brand} ${p.model}`.toLowerCase()));
    pool.set(slot, rankForPriority(fitting, priority).map((r) => asChecked(r.part)));
  }

  let nodes = 0;
  const search = (i: number, chosen: CheckedPart[]): CheckedPart[] | null => {
    if (i === order.length) return chosen;
    if (++nodes > NODE_BUDGET) return null;
    const slot = order[i];
    if (covered(chosen).has(slot)) return search(i + 1, chosen);
    // Among parts that fit, the one leaving the fewest interfaces unconfirmed first; rank breaks ties.
    const options = (pool.get(slot) ?? [])
      .map((p, rank) => ({ p, rank, unknown: unknownsAgainst(p, chosen) }))
      .filter((x): x is { p: CheckedPart; rank: number; unknown: number } => x.unknown !== null)
      .sort((a, b) => a.unknown - b.unknown || a.rank - b.rank);
    for (const { p } of options) {
      const found = search(i + 1, [...chosen, p]);
      if (found) return found;
    }
    return null;
  };

  const found = search(0, []);
  if (found) return { chosen: found, missing: [] };

  // No complete build: find which slots are empty with the builder's parts in place, and why.
  const chosen: CheckedPart[] = [];
  const missing: FillResult["missing"] = [];
  for (const slot of order) {
    if (covered(chosen).has(slot)) continue;
    const candidates = pool.get(slot) ?? [];
    const pick = candidates.find((p) => unknownsAgainst(p, chosen) !== null);
    if (pick) {
      chosen.push(pick);
      continue;
    }
    const first = candidates[0];
    const reason = !first
      ? "nothing in the checked catalogue fits this size, battery and video"
      : (chosen.map((c) => pairOutcome(first, c).clash).find(Boolean) ?? "no checked part fits with the parts you named");
    missing.push({ slot, reason });
  }
  return { chosen, missing };
}
