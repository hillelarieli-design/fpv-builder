import type { ProductListing } from "./product";

/**
 * An AI review of one step's product list: for every listing, does it fit THIS build, and which
 * single one is the best pick for the builder's priority. Produced server-side by Gemini (see
 * lib/ai/partReview.ts) from the build described below and the listings on screen.
 */

/** Everything Gemini is told about the build, as plain sentences-ready values. */
export interface ReviewContext {
  /** What this step shops for, e.g. "DJI air unit (camera and video transmitter in one)". */
  partLabel: string;
  frameSize?: string;
  cellCount?: string;
  flightStyle?: string;
  videoSystem?: string;
  goggles?: string;
  radio?: string;
  priority?: string;
  /** Parts already chosen on other steps, e.g. "Motors: iFlight XING2 2207 1855KV (4pcs)". */
  chosenParts: string[];
  /**
   * The hard numbers the new part must fit, pulled from what is already chosen: "Frame mounting
   * pattern: 30.5x30.5", "Motor shaft: 5mm", "Battery voltage: 6S (22.2V nominal)".
   */
  knownSpecs?: string[];
}

/** One of the five models Gemini recommends for a step, before it is looked up on Amazon. */
export interface ModelPick {
  rank: number;
  /** The product, as a model name: "iFlight XING2 2207 1855KV". */
  model: string;
  /** What to search Amazon for. */
  searchQuery: string;
  /** Words a genuine listing's title must contain — brand and model, e.g. ["iflight", "xing2", "2207"]. */
  matchTerms: string[];
  why: string;
}

/** Gemini's photo-and-title check of the listing chosen for a pick. */
export interface PhotoCheck {
  genuine: boolean;
  /** 1–10: how good a buy this listing looks. */
  score: number;
  note: string;
}

export interface CuratedPick extends ModelPick {
  /** The best Amazon listing found for this model (by price or stars, per the priority), or null. */
  listing: ProductListing | null;
  photoCheck: PhotoCheck | null;
  /** How many genuine listings of this model were found — the one shown beat the rest. */
  listingsCompared: number;
}

/**
 * Who chose this list — which decides what the page is allowed to claim about it:
 *
 *   gemini  — chosen live by Gemini for this build, photos checked.
 *   catalog — a stored list Gemini chose and photo-checked when it was generated.
 *   curated — the products were named by a reviewed parts list from outside the app, and each was
 *             then matched to a real listing here. Stronger evidence than `cache` (a product
 *             someone chose, not a guess read off a title) but still NO photo check.
 *   cache   — matched out of saved Amazon listings by the app's own compatibility rules, with no
 *             Gemini involvement and therefore NO photo check. The page must not credit Gemini
 *             for these or say their photos were checked.
 */
export type PicksSource = "gemini" | "catalog" | "curated" | "cache";

export interface CuratedPicks {
  /** What every candidate was checked against. */
  requirements: string[];
  picks: CuratedPick[];
  /** The top-ranked pick that has a listing — rank 1 unless it could not be found. */
  recommendedListingId: string | null;
  /** Whether listings were chosen cheapest-first (budget priority) or best-rated-first. */
  ranking: "price" | "rating";
  model: string;
  source: PicksSource;
  /** ISO 8601 UTC, e.g. "2026-09-26T10:00:00.000Z" — when a stored list was built. */
  checkedAt?: string;
}

export interface ReviewCandidate {
  id: string;
  title: string;
  price?: number;
  rating?: number;
  ratingsCount?: number;
}

export interface ReviewVerdict {
  compatible: boolean;
  /** One short sentence — shown on the card. */
  reason: string;
}

export interface ListingReview {
  verdicts: Record<string, ReviewVerdict>;
  /** A compatible candidate's id, or null when none fits. */
  recommendedId: string | null;
  recommendationReason: string;
  model: string;
}
