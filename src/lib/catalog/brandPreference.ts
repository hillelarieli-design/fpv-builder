import type { PartCategory } from "@/types/taxonomy";
import type { ProductListing } from "@/types/product";

/**
 * Preferred brands for a category.
 *
 * SpeedyBee stacks are the house pick for the flight stack step: their boards are widely
 * documented, ship with a guided phone-app setup, and are the standard recommendation for a
 * first build. This is the same reputation the `buildComplexity: "beginner"` tag in
 * types/input.ts already leans on.
 */
export const PREFERRED_BRANDS: Partial<Record<PartCategory, string[]>> = {
  aio_fc_esc: ["speedybee"],
};

/** How many listings from one preferred brand may appear in a step. */
export const MAX_PER_PREFERRED_BRAND = 1;

/** Display spelling for brand keys, which are lowercase and unspaced for matching. */
export const BRAND_LABELS: Record<string, string> = {
  speedybee: "SpeedyBee",
};

/**
 * Is this listing actually MADE by the brand, rather than merely compatible with it?
 *
 * This distinction is the whole point. A live Amazon search for "SpeedyBee F405 V4 stack"
 * returns 48 results and not one is SpeedyBee's own product — they are all third-party boards
 * titled "for Speedybee F405 V4", "Compatible For Speedybee", "Drone Parts for SpeedyBee".
 * Treating those as the brand would recommend a clone under a trusted name, which is worse
 * than recommending nothing.
 */
/**
 * How a listing relates to a brand.
 *
 * "compatible" is a first-class result rather than a rejection: SpeedyBee does not appear to
 * sell stacks on Amazon US (a live search for their F405 V4 returned 48 results, none of them
 * SpeedyBee's own), so third-party boards built to their form factor are the only way to offer
 * that pick at all. They are real, buyable stacks — they are just not made by SpeedyBee, and
 * everything downstream must say so rather than implying the brand.
 */
export type BrandMatch = "genuine" | "compatible" | null;

/** Qualifiers that frame the brand as a compatibility target, not the maker. */
const COMPAT_FRAMING =
  /\b(for|compatible|compatibility|fit|fits|fitting|parts?|replacement|spare|suit|suitable|designed|works?|used?)\b(\s+(with|for|to|on|in))?[\s,:;-]*$/;

export function matchBrand(title: string, brand: string): BrandMatch {
  // Tolerate "SpeedyBee" / "Speedy Bee" / "SPEEDYBEE".
  const brandRe = new RegExp(brand.split("").join("\\s*"), "i");
  const match = title.match(brandRe);
  if (!match || match.index === undefined) return null;

  // The optional connector matters: "Compatible with Speedybee" and "Fit For Speedybee" put a
  // word between the qualifier and the brand, and without allowing for it those read as genuine.
  const before = title.slice(Math.max(0, match.index - 40), match.index).toLowerCase();
  return COMPAT_FRAMING.test(before) ? "compatible" : "genuine";
}

/** Made BY the brand, as opposed to merely built to fit it. */
export function isGenuineBrand(title: string, brand: string): boolean {
  return matchBrand(title, brand) === "genuine";
}

/** The preferred-brand names for a category, or an empty list. */
export function preferredBrandsFor(category: PartCategory): string[] {
  return PREFERRED_BRANDS[category] ?? [];
}

/**
 * Keep at most `max` listings from each preferred brand, preserving order.
 *
 * Without this a step can fill with near-identical variants of one brand's board, crowding out
 * the alternatives the user is meant to be choosing between.
 */
export function limitPerPreferredBrand(
  listings: ProductListing[],
  category: PartCategory,
  max = MAX_PER_PREFERRED_BRAND
): ProductListing[] {
  const brands = preferredBrandsFor(category);
  if (brands.length === 0) return listings;

  const seen = new Map<string, number>();
  return listings.filter((listing) => {
    // Genuine and compatible both count toward the cap: the point is that one SpeedyBee-ish
    // board appears, not that one of each flavour does.
    const brand = brands.find((b) => matchBrand(listing.title, b) !== null);
    if (!brand) return true;
    const count = (seen.get(brand) ?? 0) + 1;
    seen.set(brand, count);
    return count <= max;
  });
}

export interface PreferredBrandHit {
  listing: ProductListing;
  brand: string;
  match: Exclude<BrandMatch, null>;
}

/**
 * The listing to promote for a preferred brand, if any.
 *
 * A genuine listing always outranks a compatible one, so the moment the real product appears it
 * takes over automatically. The `match` field travels with the result so the recommendation copy
 * can describe a third-party board accurately instead of passing it off as the brand.
 */
export function findPreferredBrandListing(
  listings: ProductListing[],
  category: PartCategory
): PreferredBrandHit | null {
  for (const brand of preferredBrandsFor(category)) {
    const genuine = listings.find((l) => matchBrand(l.title, brand) === "genuine");
    if (genuine) return { listing: genuine, brand, match: "genuine" };

    const compatible = listings.find((l) => matchBrand(l.title, brand) === "compatible");
    if (compatible) return { listing: compatible, brand, match: "compatible" };
  }
  return null;
}
