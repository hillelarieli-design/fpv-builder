import type { ProductFilters, ProductListing } from "@/types/product";

export function applyFilters(listings: ProductListing[], filters: ProductFilters): ProductListing[] {
  let result = listings;
  if (filters.brand) {
    const brand = filters.brand.toLowerCase();
    result = result.filter((l) => l.title.toLowerCase().includes(brand));
  }
  if (filters.minSellerRating != null) {
    result = result.filter((l) => (l.rating ?? 0) >= filters.minSellerRating!);
  }
  if (filters.verifiedSellerOnly) {
    result = result.filter((l) => l.seller.verified);
  }
  switch (filters.sort) {
    case "price_asc":
      result = [...result].sort((a, b) => a.price.amount - b.price.amount);
      break;
    case "price_desc":
      result = [...result].sort((a, b) => b.price.amount - a.price.amount);
      break;
    case "rating_desc":
      result = [...result].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      break;
    case "orders_desc":
      result = [...result].sort((a, b) => (b.orderCount ?? 0) - (a.orderCount ?? 0));
      break;
  }
  return result;
}

/** Offset-based pagination shared by providers that return their full result set at once. */
export function paginate(listings: ProductListing[], cursor: string | null, pageSize: number) {
  const offset = cursor ? parseInt(cursor, 10) || 0 : 0;
  const items = listings.slice(offset, offset + pageSize);
  const nextOffset = offset + pageSize;
  const nextCursor = nextOffset < listings.length ? String(nextOffset) : null;
  return { items, nextCursor };
}
