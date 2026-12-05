/**
 * Shared types for the multi-stage FPV listing search pipeline.
 *
 * The pipeline runs in a strict, non-reorderable sequence:
 *   1. keyword match  → 2. confidence gate → 3. secondary validation → 4. best-in-class selection
 *
 * Every stage is a pure function over its input candidates so each can be tested in
 * isolation, and every rejection carries a machine-readable reason so the whole run is
 * explainable (see PipelineReport).
 */

/** A listing entering the pipeline. Deliberately minimal so any provider can feed it. */
export interface SearchCandidate {
  id: string;
  /** Exact listing title as published by the marketplace. */
  title: string;
  category: string;
  price: number;
  imageUrl: string;
  url: string;
  backupUrls?: string[];
  /**
   * Star rating 0–5, when the source can actually supply one.
   * Static/curated data leaves this undefined — see ratingSource.
   */
  rating?: number;
  /** Where `rating` came from. Undefined rating MUST NOT be treated as a low rating. */
  ratingSource?: "affiliate-api" | "manual-snapshot";
}

export type StageId = "keyword" | "confidence" | "secondary" | "selection";

export type RejectionCode =
  // Stage 1
  | "NO_MODEL_TOKEN_MATCH"
  | "NO_KEYWORD_OVERLAP"
  // Stage 2
  | "LOOKS_LIKE_ACCESSORY"
  | "MISSING_EXPECTED_COMPONENT_NOUN"
  // Stage 3
  | "IMAGE_MISSING"
  | "IMAGE_PLACEHOLDER"
  | "IMAGE_NOT_AN_IMAGE_URL"
  | "RATING_OUT_OF_RANGE"
  | "LINK_NOT_DIRECT_ITEM_URL";

export interface Rejection {
  stage: StageId;
  code: RejectionCode;
  detail: string;
}

/** Why a candidate's image could / could not be trusted. */
export type ImageStatus =
  | "ok-format"        // structurally a real product image URL
  | "placeholder"      // a generated stand-in, not real product photography
  | "missing"
  | "not-an-image-url";

/** Whether a usable star rating is present. `unrated` is explicitly NOT a failure. */
export type RatingStatus = "valid" | "unrated" | "out-of-range";

export interface ScoredCandidate {
  candidate: SearchCandidate;
  /** Stage 1 output: higher = more specific keyword match. */
  keywordScore: number;
  matchedModelTokens: string[];
  /** Stage 3 outputs, populated only once stages 1–2 have passed. */
  imageStatus?: ImageStatus;
  ratingStatus?: RatingStatus;
}

export interface PipelineReport {
  /** The single best listing, per the stage-4 tie-breaker. Null when nothing survived. */
  best: ScoredCandidate | null;
  /** All survivors, already ordered best-first by the same rule that picked `best`. */
  ranked: ScoredCandidate[];
  /** Every candidate dropped, with the stage and reason — makes a run fully explainable. */
  rejected: Array<{ candidate: SearchCandidate; rejection: Rejection }>;
  /** Count of candidates entering each stage, for diagnostics. */
  stageCounts: Record<StageId, number>;
}
