import type { PartCategory, VideoSystem } from "./taxonomy";
import type { PartSpec } from "./input";

export interface ProductQuery {
  category: PartCategory;
  freeTextQuery: string;
  constraints: PartSpec;
  /**
   * The build's digital/analog answer, on video queries only. The server filters camera, VTX
   * and combo listings to that system — a search engine returning "close enough" is how analog
   * cameras ended up on a digital build.
   */
  videoSystem?: VideoSystem;
}

export type ProductSortOption = "price_asc" | "price_desc" | "rating_desc" | "orders_desc";

export interface ProductFilters {
  sort?: ProductSortOption;
  brand?: string;
  minSellerRating?: number;
  verifiedSellerOnly?: boolean;
}

export interface ProductListing {
  id: string;
  providerId: string;
  title: string;
  imageUrl: string;
  price: { amount: number; currency: string };
  purchaseUrl: string;
  rating?: number;
  orderCount?: number;
  /**
   * Number of ratings the `rating` average is based on. Kept distinct from `orderCount`
   * ("N sold") rather than reusing that field — a review count and a units-sold count are
   * different real-world numbers, and Amazon's API only ever gives us the former.
   */
  ratingsCount?: number;
  seller: { name: string; verified: boolean };
  inStock: boolean;
  matchedSpec?: PartSpec;
  /** Selectable size/spec variants reported by the source (e.g. ["20x20mm", "30.5x30.5mm"]). */
  availableVariants?: string[];
  /**
   * Full-text product description. Deliberately absent from search results even when the
   * source is Amazon — see amazonApi.ts: fetching it costs a separate, per-item API credit,
   * so it is only ever populated on demand (one item at a time) via /api/products/description,
   * never for a whole result list up front.
   */
  description?: string;
  fetchedAt: string;
}

export interface ProductPage {
  items: ProductListing[];
  nextCursor: string | null;
  sourceProviderId: string;
  degraded: boolean;
}

export interface ProductProvider {
  id: string;
  search(query: ProductQuery, filters: ProductFilters, cursor: string | null): Promise<ProductPage>;
  isAvailable(): Promise<boolean>;
}
