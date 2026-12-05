import type { ProductFilters, ProductListing, ProductPage, ProductProvider, ProductQuery } from "@/types/product";
import type { PartSpec } from "@/types/input";
import type { CuratedListingSeed } from "@/lib/products/curatedTypes";
import { getSeedsForCategory } from "@/lib/products/curatedSeeds";
import { buildAliExpressSearchUrl, buildPlaceholderImageUrl } from "@/lib/products/listingFormat";
import { applyFilters, paginate } from "@/lib/products/listingFilters";

const PAGE_SIZE = 6;
const KV_TOLERANCE = 400;

function specMatches(candidate: PartSpec, constraints: PartSpec): boolean {
  if (constraints.mountingPattern && candidate.mountingPattern) {
    const ok =
      candidate.mountingPattern === constraints.mountingPattern ||
      candidate.mountingPattern === "AIO" ||
      constraints.mountingPattern === "AIO";
    if (!ok) return false;
  }
  if (constraints.cellCounts?.length && candidate.cellCounts?.length) {
    const intersects = candidate.cellCounts.some((c) => constraints.cellCounts!.includes(c));
    if (!intersects) return false;
  }
  if (constraints.frameSizeClass && candidate.frameSizeClass) {
    if (candidate.frameSizeClass !== constraints.frameSizeClass) return false;
  }
  if (constraints.kv != null && candidate.kv != null) {
    if (Math.abs(candidate.kv - constraints.kv) > KV_TOLERANCE) return false;
  }
  if (constraints.protocol && constraints.protocol !== "none" && constraints.protocol !== "unknown" && candidate.protocol) {
    if (candidate.protocol !== constraints.protocol) return false;
  }
  if (constraints.goggleEcosystem && constraints.goggleEcosystem !== "none" && candidate.goggleEcosystem) {
    const ok =
      candidate.goggleEcosystem === constraints.goggleEcosystem ||
      (constraints.goggleEcosystem === "hdzero" && candidate.goggleEcosystem === "analog");
    if (!ok) return false;
  }
  if (constraints.shaftDiameterMm != null && candidate.shaftDiameterMm != null) {
    if (candidate.shaftDiameterMm !== constraints.shaftDiameterMm) return false;
  }
  return true;
}

function seedToListing(seed: CuratedListingSeed): ProductListing {
  return {
    id: seed.id,
    providerId: "curated",
    title: seed.title,
    imageUrl: buildPlaceholderImageUrl(seed.title),
    price: { amount: seed.priceUsd, currency: "USD" },
    purchaseUrl: buildAliExpressSearchUrl(`${seed.brand} ${seed.title}`),
    rating: seed.rating,
    orderCount: seed.orderCount,
    seller: { name: seed.sellerName, verified: seed.sellerVerified },
    inStock: seed.inStock,
    matchedSpec: seed.specs,
    fetchedAt: new Date().toISOString(),
  };
}

export class CuratedDatasetProvider implements ProductProvider {
  id = "curated";

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async search(query: ProductQuery, filters: ProductFilters, cursor: string | null): Promise<ProductPage> {
    const seeds = getSeedsForCategory(query.category);
    const matching = seeds.filter((seed) => specMatches(seed.specs, query.constraints));
    const pool = matching.length > 0 ? matching : seeds;
    const listings = applyFilters(pool.map(seedToListing), filters);
    const { items, nextCursor } = paginate(listings, cursor, PAGE_SIZE);

    return {
      items,
      nextCursor,
      sourceProviderId: this.id,
      degraded: matching.length === 0,
    };
  }
}
