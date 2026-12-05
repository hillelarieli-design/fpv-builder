import type { BuildPriority, PartCategory } from "@/types/taxonomy";
import { BUILD_PRIORITY_LABELS } from "@/types/taxonomy";
import type { ProductListing } from "@/types/product";
import { findPreferredBrandListing, BRAND_LABELS } from "@/lib/catalog/brandPreference";

/**
 * The priority the recommendation engine actually scores against. "other" is not itself
 * scorable — resolveEffectivePriority maps free text onto one of the four real priorities,
 * or to "neutral" when nothing matches (see below).
 */
export type ResolvedPriority = Exclude<BuildPriority, "other"> | "neutral";

interface CustomTextKeyword {
  pattern: RegExp;
  priority: Exclude<BuildPriority, "other">;
}

/** Lightweight, transparent keyword matching — no AI call, matching this project's
 * established preference for local/deterministic logic over an external model dependency. */
// Word-boundary at the START only (no trailing \b) so this matches suffixed forms too —
// "cheapest", "affordable", "beginners", "crashes" — not just the exact bare word.
const CUSTOM_TEXT_KEYWORDS: CustomTextKeyword[] = [
  { pattern: /\b(cheap|budget|price|afford|cost|inexpensive)\w*/i, priority: "budget" },
  { pattern: /\b(fast|speed|power|performan|agil|rac(e|ing)|punch|thrust)\w*/i, priority: "performance" },
  { pattern: /\b(easy|easi|beginner|simple|first[\s-]?time|newbie|novice|learn)\w*/i, priority: "ease_of_build" },
  { pattern: /\b(durab|strong|crash|tough|rugged|surviv|resilien|reinforc)\w*/i, priority: "durability" },
];

export interface EffectivePriority {
  resolved: ResolvedPriority;
  /** How we got here — drives the wording of the recommendation explanation. */
  source: "direct" | "keyword-matched" | "unmatched-custom" | "not-set";
  customText?: string;
  matchedKeyword?: string;
}

/** Turns the user's stored priority (+ free text, if "other") into something scorable. */
export function resolveEffectivePriority(priority: BuildPriority | undefined, customText: string | undefined): EffectivePriority {
  if (!priority) return { resolved: "neutral", source: "not-set" };
  if (priority !== "other") return { resolved: priority, source: "direct" };

  const text = (customText ?? "").trim();
  if (!text) return { resolved: "neutral", source: "not-set" };

  for (const { pattern, priority: mapped } of CUSTOM_TEXT_KEYWORDS) {
    const match = text.match(pattern);
    if (match) return { resolved: mapped, source: "keyword-matched", customText: text, matchedKeyword: match[0] };
  }
  return { resolved: "neutral", source: "unmatched-custom", customText: text };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Scores one listing for one priority. Higher wins. Every branch is documented with what it
 * actually measures — objective spec data where the catalogue has it, an explicitly-labelled
 * heuristic proxy where it doesn't. Never fabricates a false-precision number.
 */
function score(listing: ProductListing, priority: ResolvedPriority, allPrices: number[]): number {
  const spec = listing.matchedSpec;
  const price = listing.price.amount;

  switch (priority) {
    case "budget":
      // Exact and objective: real price data, nothing inferred.
      return -price;

    case "performance": {
      let s = 0;
      // Objective signal when present: continuous current headroom on an ESC/stack.
      if (spec?.currentRatingA != null) s += spec.currentRatingA * 100;
      // Proxy signal, always applied: within this hobby, price commonly tracks how a
      // maker positions a part in its performance tier. Weak on its own, so it is scaled
      // far below the objective signal above.
      s += price;
      return s;
    }

    case "ease_of_build": {
      let s = 0;
      if (spec?.buildComplexity === "beginner") s += 1000;
      else if (spec?.buildComplexity === "standard") s += 500;
      // Weak proxy tiebreak: cheaper parts tend to be simpler, more commonly-stocked
      // units with fewer configuration options to get wrong.
      s -= price * 0.1;
      return s;
    }

    case "durability": {
      let s = 0;
      if (spec?.durabilityTier === "reinforced") s += 1000;
      // Weak proxy tiebreak: reinforced stock/hardware typically costs a little more.
      s += price * 0.1;
      return s;
    }

    case "neutral":
    default:
      // No stated priority (or free text we couldn't map): pick the option closest to
      // the median price among compatible choices — a deliberately unbiased "solid
      // all-arounder" rather than silently defaulting to cheapest or priciest.
      return -Math.abs(price - median(allPrices));
  }
}

export interface Recommendation {
  listingId: string;
  headline: string;
  explanation: string;
}

/**
 * Picks the single best listing for the effective priority among already-compatible
 * candidates, plus the copy for the "why" accordion. Returns null when there is nothing
 * to recommend (empty list).
 */
export function recommend(
  compatibleListings: ProductListing[],
  effective: EffectivePriority,
  category: PartCategory
): Recommendation | null {
  if (compatibleListings.length === 0) return null;

  const prices = compatibleListings.map((l) => l.price.amount);

  // A preferred brand wins its category outright — the house pick for that step (see
  // brandPreference.ts). A genuine listing always outranks a merely-compatible one, and the
  // copy below states plainly which of the two this is: a third-party board built to the
  // brand's form factor is never described as if the brand made it.
  const preferred = findPreferredBrandListing(compatibleListings, category);
  if (preferred) {
    const brandLabel = BRAND_LABELS[preferred.brand] ?? preferred.brand;
    const lead =
      preferred.match === "genuine"
        ? `${brandLabel} is our house pick for this step — widely documented, with a guided app setup that makes a first build far easier to get flying.`
        : `Built to the ${brandLabel} stack footprint by a third-party maker — ${brandLabel} doesn't sell this stack on Amazon directly, so this is the ${brandLabel}-compatible board rather than their own. It takes the same mounting and wiring.`;
    // explain() returns a lowercase fragment designed to follow "…this is", so it needs its
    // first letter lifted when it becomes its own sentence after the brand lead.
    const tail = explain(preferred.listing, effective, category);
    return {
      listingId: preferred.listing.id,
      headline: headlineFor(effective),
      explanation: `${lead} ${tail.charAt(0).toUpperCase()}${tail.slice(1)}`,
    };
  }

  const best = compatibleListings.reduce((top, candidate) =>
    score(candidate, effective.resolved, prices) > score(top, effective.resolved, prices) ? candidate : top
  );

  return {
    listingId: best.id,
    headline: headlineFor(effective),
    explanation: explain(best, effective, category),
  };
}

/**
 * Display order for a step's part grid:
 *   1. the recommended pick, pinned to index 0;
 *   2. every other compatible part, by the same composite score, descending;
 *   3. physically incompatible parts last (the card greys them out and disables selection).
 *
 * Sorting by the *same* `score()` the recommendation is chosen with is the point — it means
 * the list below the pinned card reads as "next best, next best after that" by the user's
 * own stated priority, rather than by an unrelated yardstick that would make the pinned
 * pick look arbitrary.
 */
export function sortListingsForDisplay(
  listings: ProductListing[],
  options: {
    effective: EffectivePriority;
    recommendedListingId?: string | null;
    isIncompatible?: (listing: ProductListing) => boolean;
  }
): ProductListing[] {
  const { effective, recommendedListingId = null, isIncompatible } = options;
  if (listings.length === 0) return [];

  const compatible: ProductListing[] = [];
  const incompatible: ProductListing[] = [];
  for (const listing of listings) {
    (isIncompatible?.(listing) ? incompatible : compatible).push(listing);
  }

  // The "neutral" score is relative to a median price, so the basis matters: use the
  // compatible set, which is exactly what recommend() scores against. Falling back to the
  // full list keeps the median real (not NaN) in the edge case where nothing is compatible.
  const basis = (compatible.length > 0 ? compatible : listings).map((l) => l.price.amount);
  const byScoreDesc = (a: ProductListing, b: ProductListing) =>
    score(b, effective.resolved, basis) - score(a, effective.resolved, basis);

  // Array.prototype.sort is stable, so equal-scoring parts keep the order the provider
  // returned them in rather than shuffling between renders.
  compatible.sort(byScoreDesc);
  incompatible.sort(byScoreDesc);

  const pinnedIndex = recommendedListingId ? compatible.findIndex((l) => l.id === recommendedListingId) : -1;
  if (pinnedIndex > 0) {
    const [pinned] = compatible.splice(pinnedIndex, 1);
    compatible.unshift(pinned);
  }

  return [...compatible, ...incompatible];
}

function headlineFor(effective: EffectivePriority): string {
  if (effective.resolved === "neutral") return "Recommended";
  return `Recommended for ${BUILD_PRIORITY_LABELS[effective.resolved]}`;
}

function explain(listing: ProductListing, effective: EffectivePriority, category: PartCategory): string {
  const spec = listing.matchedSpec;
  const price = listing.price.amount;
  const prefix =
    effective.source === "keyword-matched"
      ? `Based on your priority ("${effective.customText}"), matched to ${BUILD_PRIORITY_LABELS[effective.resolved as BuildPriority]}: `
      : "";

  switch (effective.resolved) {
    case "budget":
      return `${prefix}the lowest price ($${price.toFixed(2)}) among the options that fully match your build.`;

    case "performance":
      if (spec?.currentRatingA != null) {
        return `${prefix}rated for ${spec.currentRatingA}A continuous — the highest current headroom of the compatible ${category} options, giving your setup the most power to draw on before throttling back.`;
      }
      return `${prefix}the most premium-positioned option among the compatible choices by price tier — this catalogue has no independent bench/dyno data, so price is used as a proxy for performance tier, not a measured result.`;

    case "ease_of_build":
      if (spec?.buildComplexity === "beginner") {
        return `${prefix}known for clearly-labelled solder pads and a guided setup process, making assembly straightforward if you're new to building.`;
      }
      return `${prefix}no build-difficulty data is available for the compatible options, so this is the most affordable, lowest-stakes pick — less to lose if a first solder joint doesn't go perfectly.`;

    case "durability":
      if (spec?.durabilityTier === "reinforced") {
        return `${prefix}built with reinforced hardware designed to take harder impacts than the standard alternative.`;
      }
      return `${prefix}no durability rating is available for the compatible options — this catalogue doesn't track material thickness, so treat this pick as provisional and check reviews before a crash-prone build.`;

    case "neutral":
    default:
      if (effective.source === "unmatched-custom") {
        return `We couldn't match "${effective.customText}" to a specific build goal, so here's a balanced, fully-compatible pick — not the cheapest or priciest, just solid all around.`;
      }
      return `A solid, fully-compatible pick — set a build priority on the first step for a recommendation tailored to what matters most to you.`;
  }
}
