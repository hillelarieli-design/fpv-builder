import type { ProductListing } from "@/types/product";

/**
 * Catalog count enforcement: each step shows a short, decidable set rather than a wall of listings.
 *
 * The cap is applied AFTER ranking (see sortListingsForDisplay in lib/build/recommendation.ts),
 * so the ten kept are the ten best for the user's stated priority — not an arbitrary ten.
 *
 * On the floor: this reports a shortfall, it never pads one away. Reaching five would otherwise
 * mean relaxing the size gate or the accessory filter and letting an out-of-class or TPU part
 * back in, which defeats the point of having them. A step with three genuine options shows
 * three and says so.
 */

export const MIN_ITEMS = 5;
export const MAX_ITEMS = 10;

export interface CountEnforcement {
  items: ProductListing[];
  /** How many short of the minimum; 0 when satisfied. Surfaced in the UI. */
  shortfall: number;
  /** Original length when the list was trimmed, else null. */
  cappedFrom: number | null;
  status: "ok" | "short";
}

export function enforceCatalogCount(
  listings: ProductListing[],
  opts: { min?: number; max?: number } = {}
): CountEnforcement {
  const min = opts.min ?? MIN_ITEMS;
  const max = opts.max ?? MAX_ITEMS;

  const capped = listings.length > max;
  const items = capped ? listings.slice(0, max) : listings;

  return {
    items,
    shortfall: Math.max(0, min - items.length),
    cappedFrom: capped ? listings.length : null,
    status: items.length < min ? "short" : "ok",
  };
}
