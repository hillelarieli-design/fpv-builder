import type { ProductFilters, ProductListing, ProductPage, ProductProvider, ProductQuery } from "@/types/product";
import type { PartCategory } from "@/types/taxonomy";
import type { AmazonProduct } from "@/lib/amazonApi";
import { searchAmazonProductsOrStale } from "@/lib/amazonApi";
import { applyFilters } from "@/lib/products/listingFilters";
import { parseFreeText } from "@/lib/parser/freeTextSpecParser";
import { sanitizeHardware, inferStackCapability } from "@/lib/catalog/hardwareSanitizer";
import { preferredBrandsFor, matchBrand, BRAND_LABELS } from "@/lib/catalog/brandPreference";

export function toListing(product: AmazonProduct): ProductListing | null {
  // A listing with no price would be actively misleading (sorts as "cheapest", scores as
  // free in the recommendation engine's budget priority) — skip it rather than fake $0.
  if (!product.price) return null;

  // Amazon's search API gives us a title and nothing else structured. Reusing the same
  // free-text parser built for user-typed spec entry lets a real title like "iFlight
  // Nazgul5 V3 ... 5inch Freestyle Drone" still participate honestly in the compatibility
  // engine (frame size extracted) instead of every Amazon result silently bypassing it.
  const parsed = parseFreeText(product.title);

  return {
    id: `amazon-${product.asin}`,
    providerId: "amazon",
    title: product.title,
    imageUrl: product.imageUrl,
    price: product.price,
    purchaseUrl: product.affiliateUrl,
    rating: product.rating,
    ratingsCount: product.ratingsTotal,
    // Amazon's search results carry no clean "verified seller" signal (unlike the curated
    // AliExpress data, which does) — default to false rather than claim something unverified.
    seller: { name: product.brand ?? "Amazon", verified: false },
    inStock: product.inStock,
    // Stack capability is derived from the title alongside the parsed specs so the compatibility
    // engine and the summary can both read it, not just the sanitizer's own gate.
    matchedSpec: { ...parsed.extracted, ...inferStackCapability(product.title) },
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Live Amazon product data via Rainforest API, with your Associates tag applied to every
 * link (src/lib/amazonApi.ts). First in the provider chain — see providers/index.ts — so it
 * is tried before any local/curated data; any failure (missing key, network error, or the
 * credit-budget guard tripping) makes this provider throw, and the chain falls through to
 * the next tier automatically.
 */
export class AmazonProvider implements ProductProvider {
  id = "amazon";

  async isAvailable(): Promise<boolean> {
    return Boolean(process.env.RAINFOREST_API_KEY);
  }

  async search(query: ProductQuery, filters: ProductFilters, cursor: string | null): Promise<ProductPage> {
    const page = cursor ? parseInt(cursor, 10) || 1 : 1;
    const searchTerm = query.freeTextQuery.trim() || `${query.category.replace(/_/g, " ")} fpv drone part`;

    const { products, stale } = await searchAmazonProductsOrStale(searchTerm, { page });
    const listings = products.map(toListing).filter((l): l is ProductListing => l !== null);

    // THE fix for accessory pollution on the live path. Until now these results went straight
    // to the grid: the accessory gate existed but was wired only into the curated fallback
    // tier, so TPU guards, mounts and canopies — and standalone ESCs in the stack step —
    // reached users unfiltered. Runs before user filters so the sort/brand controls act on
    // real hardware only.
    const { kept } = sanitizeHardware(listings, query.category);

    // The step's own search term ("6S flight controller ESC AIO stack") does not surface the
    // preferred brand's boards, so without this the brand preference has nothing to act on.
    // One supplementary search brings a single one in. First page only, and skipped entirely
    // when the main results already contain the brand — a Rainforest call costs a credit, and
    // the 24h response cache means this is paid once per query, not once per view.
    const withBrand =
      page === 1 ? await this.withPreferredBrand(kept, query.category) : kept;

    const filtered = applyFilters(withBrand, filters);

    // Rainforest doesn't cheaply expose a total-page count; treat "this page had results" as
    // "there may be more" and let an empty next page naturally stop the infinite scroll.
    const nextCursor = products.length > 0 ? String(page + 1) : null;

    // `degraded` drives the "Live prices unavailable — showing cached results" note.
    return { items: filtered, nextCursor, sourceProviderId: this.id, degraded: stale };
  }

  /** Merges in one listing for the category's preferred brand, when it isn't already present. */
  private async withPreferredBrand(listings: ProductListing[], category: PartCategory): Promise<ProductListing[]> {
    const brands = preferredBrandsFor(category);
    if (brands.length === 0) return listings;

    for (const brand of brands) {
      if (listings.some((l) => matchBrand(l.title, brand) !== null)) continue;

      try {
        const label = BRAND_LABELS[brand] ?? brand;
        const { products: brandProducts } = await searchAmazonProductsOrStale(`${label} ${category.replace(/_/g, " ")} stack`);
        const brandListings = brandProducts.map(toListing).filter((l): l is ProductListing => l !== null);
        const { kept } = sanitizeHardware(brandListings, category);
        const hit = kept.find((l) => matchBrand(l.title, brand) !== null);
        // Lead with it so it is visible even after the 5–10 cap trims the tail.
        if (hit) listings = [hit, ...listings];
      } catch (err) {
        // A failed supplementary lookup must never take down the step — the main results are
        // already in hand and are what the user actually came for.
        console.error(`[amazon] preferred-brand lookup for "${brand}" failed:`, err instanceof Error ? err.message : err);
      }
    }

    return listings;
  }
}
