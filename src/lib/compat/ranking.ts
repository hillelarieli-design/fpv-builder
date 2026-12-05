import type { ResolvedPriority } from "@/lib/build/recommendation";
import { trustedRating } from "@/lib/catalog/cacheCatalog";
import type { ProductListing } from "@/types/product";
import { LINK_LABELS, type AnySheet } from "./contracts";

/**
 * Which fitting part to recommend first, for the builder's priority.
 *
 * Ranking never decides what fits — every part ranked here has already passed every interface
 * rule. It only orders the parts that fit. It used to order them by rating for every priority but
 * Budget, so Performance, Durability and Ease of Build recommended the same build. Now each
 * priority orders by a number on the part's verified spec sheet, and says which number it used:
 *
 *   Budget       — price.
 *   Performance  — the most power: motor peak current, ESC rating, battery discharge rating,
 *                  radio links.
 *   Durability   — the most margin: ESC headroom, the lowest motor peak draw (less heat), the
 *                  biggest battery (each flight uses less of it).
 *   Ease / none  — the best rated, by a rating weighted for how many people gave it.
 *
 * Where a priority has nothing to say about a category (no spec separates two frames on
 * performance), it falls back to the best rated, and says so.
 */

type Listed = AnySheet & { listing: ProductListing };

interface Order {
  /** Compared left to right, larger first. */
  key: number[];
  /** Why it ranks where it does, in words the builder can check against the spec line. */
  why: string;
  headline: string;
}

const ratingWhy = (l: ProductListing) =>
  l.rating ? `${l.rating}★ from ${l.ratingsCount ?? 0} reviews` : "no reviews yet";

function bestRated(p: Listed): Order {
  return { key: [], why: `Best rated part that fits — ${ratingWhy(p.listing)}`, headline: "Best rated part that fits" };
}

function performance(p: Listed): Order {
  switch (p.category) {
    case "motor":
      return { key: [p.maxCurrentA, p.kv], why: `Most power: ${p.maxCurrentA}A peak at ${p.kv}KV`, headline: "Most powerful motors that fit" };
    case "aio_fc_esc":
      return { key: [p.escContinuousA], why: `Biggest ESC: ${p.escContinuousA}A continuous per motor`, headline: "Strongest stack that fits" };
    case "battery":
      return {
        key: [p.dischargeC, -p.mah],
        why: `Highest discharge: ${p.dischargeC}C at ${p.mah}mAh — the least voltage sag on a punch-out`,
        headline: "Punchiest battery that fits",
      };
    case "radio":
      return {
        key: [p.links.length],
        why: p.links.length > 1 ? `Speaks ${p.links.map((l) => LINK_LABELS[l]).join(" and ")}` : `Best rated radio — ${ratingWhy(p.listing)}`,
        headline: "Most capable radio that fits",
      };
    default:
      return bestRated(p);
  }
}

function durability(p: Listed): Order {
  switch (p.category) {
    case "motor":
      return {
        key: [-p.maxCurrentA],
        why: `Lowest peak draw: ${p.maxCurrentA}A — less heat in the windings and the ESC`,
        headline: "Coolest-running motors that fit",
      };
    case "aio_fc_esc":
      return {
        key: [p.escContinuousA],
        why: `Most ESC headroom: ${p.escContinuousA}A continuous — runs cooler under load`,
        headline: "Stack with the most headroom",
      };
    case "battery":
      return {
        key: [p.mah, p.dischargeC],
        why: `Biggest pack: ${p.mah}mAh — each flight uses less of it, so it lasts more cycles`,
        headline: "Longest-lasting battery that fits",
      };
    default:
      return bestRated(p);
  }
}

function budget(p: Listed): Order {
  return { key: [-p.listing.price.amount], why: `Cheapest part that fits — $${p.listing.price.amount.toFixed(2)}`, headline: "Cheapest part that fits" };
}

function orderFor(p: Listed, priority: ResolvedPriority): Order {
  switch (priority) {
    case "budget":
      return budget(p);
    case "performance":
      return performance(p);
    case "durability":
      return durability(p);
    default:
      return bestRated(p);
  }
}

export interface RankedPart<P extends AnySheet> {
  part: P;
  why: string;
  headline: string;
}

/** The parts in recommendation order for this priority; ties go to the best rated, then the cheapest. */
export function rankForPriority<P extends AnySheet>(parts: readonly P[], priority: ResolvedPriority): RankedPart<P>[] {
  const scored = parts
    .filter((p): p is P & Listed => p.listing !== null)
    .map((part) => ({ part, order: orderFor(part, priority) }));
  scored.sort((a, b) => {
    for (let i = 0; i < Math.max(a.order.key.length, b.order.key.length); i++) {
      const d = (b.order.key[i] ?? 0) - (a.order.key[i] ?? 0);
      if (d !== 0) return d;
    }
    return (
      trustedRating(b.part.listing) - trustedRating(a.part.listing) || a.part.listing.price.amount - b.part.listing.price.amount
    );
  });
  return scored.map(({ part, order }) => ({ part, why: order.why, headline: order.headline }));
}
