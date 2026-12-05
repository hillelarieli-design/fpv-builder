import { LRUCache } from "lru-cache";
import type { ProductFilters, ProductPage, ProductQuery } from "@/types/product";

const cache = new LRUCache<string, ProductPage>({
  max: 500,
  ttl: 1000 * 60 * 15,
});

export function buildCacheKey(query: ProductQuery, filters: ProductFilters, cursor: string | null): string {
  return JSON.stringify({ query, filters, cursor });
}

export function getCachedPage(key: string): ProductPage | undefined {
  return cache.get(key);
}

export function setCachedPage(key: string, page: ProductPage): void {
  if (page.sourceProviderId === "curated" || page.sourceProviderId === "none") return;
  cache.set(key, page);
}
