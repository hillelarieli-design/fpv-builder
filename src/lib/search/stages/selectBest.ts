import type { ScoredCandidate } from "../types";

/**
 * STAGE 4 — Best-in-class selection.
 *
 * Among everything that cleared stages 1–3, the highest star rating wins. Ties (including
 * the all-unrated case) fall through a deterministic chain so the winner is never arbitrary
 * and never depends on input ordering:
 *
 *   1. highest valid star rating
 *   2. a rated listing beats an unrated one (a known-good rating outranks an unknown)
 *   3. higher stage-1 keyword score  (more specific product match)
 *   4. real product image beats a placeholder
 *   5. lower price
 *   6. listing id, purely to make the result stable
 *
 * NOTE on the current dataset: no listing carries a rating today, because star ratings
 * cannot be sourced offline and are never invented here. Rules 1–2 are therefore inert
 * until a rating-capable provider (e.g. the affiliate API) supplies real values; ranking
 * currently resolves at rule 3 onward. Rules 1–2 are exercised by fixtures in
 * scripts/testPipeline.ts.
 */

function ratingOf(entry: ScoredCandidate): number | null {
  return entry.ratingStatus === "valid" && typeof entry.candidate.rating === "number" ? entry.candidate.rating : null;
}

export function compareCandidates(a: ScoredCandidate, b: ScoredCandidate): number {
  const ratingA = ratingOf(a);
  const ratingB = ratingOf(b);

  // 1 + 2: highest rating first; any rating outranks no rating.
  if (ratingA !== null && ratingB !== null && ratingA !== ratingB) return ratingB - ratingA;
  if (ratingA !== null && ratingB === null) return -1;
  if (ratingA === null && ratingB !== null) return 1;

  // 3: more specific keyword match.
  if (a.keywordScore !== b.keywordScore) return b.keywordScore - a.keywordScore;

  // 4: real imagery beats a placeholder.
  const imageRank = (e: ScoredCandidate) => (e.imageStatus === "ok-format" ? 0 : 1);
  const imageDelta = imageRank(a) - imageRank(b);
  if (imageDelta !== 0) return imageDelta;

  // 5: cheaper wins.
  if (a.candidate.price !== b.candidate.price) return a.candidate.price - b.candidate.price;

  // 6: stable tiebreak.
  return a.candidate.id.localeCompare(b.candidate.id);
}

export interface SelectionResult {
  best: ScoredCandidate | null;
  ranked: ScoredCandidate[];
}

export function runSelectBest(scored: ScoredCandidate[]): SelectionResult {
  const ranked = [...scored].sort(compareCandidates);
  return { best: ranked[0] ?? null, ranked };
}
