import type { BuildTarget, ContractCategory } from "@/lib/compat/contracts";
import type { ProductListing } from "@/types/product";

/**
 * What the describe page shows, whichever engine built it: Gemini (designs around the parts the
 * builder named, any product in the world) or the offline verified catalogue (when Gemini is not
 * configured or every model is down).
 */

/** One fact about a part, and where it came from. */
export interface Fact {
  label: string;
  value: string;
}

export interface Source {
  url: string;
  /** A short quote from that page, word for word. */
  says?: string;
}

export interface BuiltPart {
  slot: ContractCategory;
  brand: string;
  model: string;
  /** The builder asked for this part (by name), so it is never swapped for another. */
  named: boolean;
  /** The builder already has it; shown, not bought. */
  owned: boolean;
  /** The builder's own words for it, when named or owned. */
  said?: string;
  why: string;
  /** Present when the part is in the verified catalogue — its spec sheet is then checked fact by fact. */
  verifiedId?: string;
  /**
   * Where the specs came from: our verified sheet, the maker's own page (read during this build),
   * or Gemini's knowledge alone.
   */
  specSource: "verified" | "maker" | "gemini";
  facts: Fact[];
  sources: Source[];
  /** Interfaces no source stated, so they could not be checked: "motor screw thread". */
  unconfirmed: string[];
  listing: ProductListing | null;
  /** Where the listing came from — never a guessed one. */
  listingSource: "verified" | "saved" | "shop" | "none";
  /** Other places selling this exact part, cheapest first after the main one. */
  offers?: Array<{ seller: string; title: string; url: string; price: number; quantity: number; inStock: boolean; live: boolean }>;
  /** Who chose a part the builder didn't name: the checked catalogue, or Gemini when nothing there fit. */
  filledBy?: "catalogue" | "gemini";
  /** Shops are still being searched for this part (an early result). */
  pending?: boolean;
  /** How many to buy: 4 when motors are only sold one at a time. */
  quantity: number;
  /** Amazon search for this exact product, for a row with no listing or to compare. */
  searchUrl: string;
}

export interface Reading {
  /** The builder's words, exactly as they appear in their sentence. */
  said: string;
  /** What those words were taken to mean. */
  readAs: string;
  slot?: ContractCategory;
  /** "guess" when the words did not name a product unambiguously ("neon motors"). */
  confidence: "sure" | "guess";
  status: "kept" | "owned" | "conflict" | "unknown" | "dropped";
}

export interface PartConflict {
  /** The builder's words for each part involved. */
  said: string[];
  reason: string;
}

export type BuildStatus = "built" | "conflict" | "unbuildable" | "empty";

export interface DescribedBuild {
  status: BuildStatus;
  engine: "gemini" | "catalogue";
  /** Which Gemini model answered, for the record. */
  model?: string;
  text: string;
  reading: Reading[];
  target?: Pick<BuildTarget, "frameClass" | "cells" | "video">;
  priority?: "budget" | "performance" | "durability" | "ease_of_build" | "neutral";
  parts: BuiltPart[];
  conflicts: PartConflict[];
  notes: string[];
  /** Parts to buy, at their listed prices; parts with no listing are not in it. */
  totalUsd: number;
  /**
   * The canopy that holds the air unit, when the frame doesn't ship with one: a part of the build,
   * listed under the frame and in the total. `listing` is null when none is verified yet.
   */
  mount?: { name: string; why: string; listing: ProductListing | null };
  /**
   * Parts this build needs that another part already is or includes (the receiver inside a whoop
   * board): shown as rows under the part that has them, never bought.
   */
  builtIn?: Array<{ slot: ContractCategory; bySlot: ContractCategory; why: string }>;
  /** Fits checked between parts whose facts are all known, and how many came back clean. */
  checks: { pairs: number; clean: number };
  /** Every slot this kind of build needs, and whether it has a part — so a gap can't hide. */
  slots?: Array<{ slot: ContractCategory; filled: boolean; reason?: string }>;
  /** A spend limit the builder said ("under $500"), in USD. */
  budgetUsd?: number;
  /** An early result: parts are chosen, shops and maker pages are still being read. */
  pending?: boolean;
}

/** Progress lines the API streams while Gemini works, an early build, then the final build. */
export type DescribeEvent =
  | { type: "progress"; stage: "reading" | "designing" | "confirming" | "checking" | "redesigning" | "listing"; message: string }
  | { type: "partial"; build: DescribedBuild }
  | { type: "result"; build: DescribedBuild };

export function amazonSearchUrl(brand: string, model: string): string {
  return `https://www.amazon.com/s?k=${encodeURIComponent(`${brand} ${model}`.replace(/\s+/g, " ").trim())}`;
}
