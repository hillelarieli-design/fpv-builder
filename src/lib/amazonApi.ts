import {
  freshCachedValues,
  getCached,
  getStaleCached,
  isCreditBudgetLow,
  recordCreditsRemaining,
  savedValues,
  setCached,
} from "@/lib/amazonCache";

/**
 * Rainforest API client (rainforestapi.com) — live Amazon search data.
 *
 * Verified against the real API before writing this file (not guessed from docs): a live
 * search for "iflight 5 inch fpv drone frame" returned 48 real results including genuine
 * FPV brand listings (iFlight, real price, real image), confirming Amazon actually carries
 * relevant stock for this catalogue. The shapes below (AmazonSearchResult fields, the
 * `price` vs `prices[]` duplication, `rating`/`ratings_total` being present on SOME items
 * and absent on others) are taken directly from that response, not assumed.
 *
 * Credits: the configured key is on a trial plan (~99 credits observed). One search call
 * costs 1 credit regardless of result count; a `type=product` detail call (needed for a
 * full description) costs a separate credit per item. That is why this module never fetches
 * descriptions in bulk — see getAmazonProductDescription and its lazy, one-item-at-a-time
 * call site in the /api/products/description route.
 */

const API_BASE = "https://api.rainforestapi.com/request";
// Rainforest scrapes Amazon live, and a search regularly takes longer than 8s — the old limit
// aborted the motors-step searches every time. An aborted call still costs a credit and its
// result is thrown away, so a generous limit is cheaper as well as more reliable.
const REQUEST_TIMEOUT_MS = 30_000;
const SEARCH_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const DESCRIPTION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // descriptions change far less often than price/stock

export interface AmazonSearchOptions {
  page?: number;
}

export interface AmazonProduct {
  asin: string;
  title: string;
  brand?: string;
  imageUrl: string;
  price?: { amount: number; currency: string };
  rating?: number;
  ratingsTotal?: number;
  /** Clean canonical Amazon link, with the affiliate tag applied if one is configured. */
  affiliateUrl: string;
  inStock: boolean;
}

interface RainforestRequestInfo {
  success: boolean;
  message?: string;
  credits_used?: number;
  credits_remaining?: number;
}

interface RainforestPrice {
  value: number;
  currency: string;
}

interface RainforestSearchResult {
  asin: string;
  title: string;
  brand?: string;
  image?: string;
  rating?: number;
  ratings_total?: number;
  price?: RainforestPrice;
  availability?: { raw?: string | null };
}

interface RainforestSearchResponse {
  request_info: RainforestRequestInfo;
  search_results?: RainforestSearchResult[];
}

interface RainforestProductResponse {
  request_info: RainforestRequestInfo;
  product?: {
    description?: string;
    feature_bullets?: string[];
  };
}

export class AmazonApiError extends Error {}
export class AmazonCreditsLowError extends AmazonApiError {}

function amazonDomain(): string {
  return process.env.AMAZON_DOMAIN?.trim() || "amazon.com";
}

/** Canonical, clean Amazon product link built from the ASIN — not the raw (often
 * tracking-parameter-laden, sometimes sponsored-redirect) `link` field Rainforest returns. */
export function buildAmazonAffiliateUrl(asin: string): string {
  const tag = process.env.AMAZON_ASSOCIATE_TAG?.trim();
  const url = `https://www.${amazonDomain()}/dp/${asin}`;
  return tag ? `${url}?tag=${encodeURIComponent(tag)}` : url;
}

async function callRainforest<T extends { request_info: RainforestRequestInfo }>(
  params: Record<string, string>
): Promise<T> {
  const apiKey = process.env.RAINFOREST_API_KEY;
  if (!apiKey) throw new AmazonApiError("RAINFOREST_API_KEY is not configured");
  if (isCreditBudgetLow()) {
    throw new AmazonCreditsLowError("Rainforest API credit budget is low — skipping live call to preserve it");
  }

  const url = new URL(API_BASE);
  url.searchParams.set("api_key", apiKey);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url.toString(), { signal: controller.signal });
  } catch (err) {
    throw new AmazonApiError(`Rainforest API request failed: ${err instanceof Error ? err.message : err}`);
  } finally {
    clearTimeout(timeout);
  }

  const body = (await response.json()) as T;
  if (typeof body.request_info?.credits_remaining === "number") {
    recordCreditsRemaining(body.request_info.credits_remaining);
  }

  if (!response.ok || !body.request_info?.success) {
    const reason = body.request_info?.message ?? `HTTP ${response.status}`;
    throw new AmazonApiError(`Rainforest API error: ${reason}`);
  }

  return body;
}

function toAmazonProduct(result: RainforestSearchResult): AmazonProduct | null {
  if (!result.asin || !result.title || !result.image) return null;
  return {
    asin: result.asin,
    title: result.title,
    brand: result.brand,
    imageUrl: result.image,
    price: result.price ? { amount: result.price.value, currency: result.price.currency } : undefined,
    rating: result.rating,
    ratingsTotal: result.ratings_total,
    affiliateUrl: buildAmazonAffiliateUrl(result.asin),
    inStock: result.availability?.raw !== "Currently unavailable.",
  };
}

/**
 * Live Amazon search. Cached to disk for SEARCH_TTL_MS so repeat queries (very common
 * during development, and across users searching the same category) don't re-spend credits.
 * Throws on any failure — missing key, network error, non-success response, or a
 * proactively-low credit budget — so the caller (AmazonProvider) can catch and fall back.
 */
function searchCacheKey(searchTerm: string, page: number): string {
  return `search:${amazonDomain()}:${searchTerm.toLowerCase()}:${page}`;
}

export async function searchAmazonProducts(searchTerm: string, options: AmazonSearchOptions = {}): Promise<AmazonProduct[]> {
  const page = options.page ?? 1;
  const cacheKey = searchCacheKey(searchTerm, page);

  const cached = getCached<AmazonProduct[]>(cacheKey);
  if (cached) return cached;

  const body = await callRainforest<RainforestSearchResponse>({
    type: "search",
    amazon_domain: amazonDomain(),
    search_term: searchTerm,
    page: String(page),
  });

  const products = (body.search_results ?? [])
    .map(toAmazonProduct)
    .filter((p): p is AmazonProduct => p !== null);

  setCached(cacheKey, products, SEARCH_TTL_MS);
  return products;
}

/**
 * Every product from every fresh cached search, deduplicated — the free pool a specific product
 * is looked for in before a targeted (paid) search. Costs no credit.
 */
export function cachedSearchProducts({ includeExpired = false } = {}): AmazonProduct[] {
  const prefix = `search:${amazonDomain()}:`;
  const byAsin = new Map<string, AmazonProduct>();
  // Expired entries are included only for the catalog generators, which stamp the file with the
  // date they read each price. A page view must never quote an expired price as if it were current.
  const pages = includeExpired ? savedValues<AmazonProduct[]>(prefix) : freshCachedValues<AmazonProduct[]>(prefix);
  for (const products of pages) {
    for (const p of products) if (!byAsin.has(p.asin)) byAsin.set(p.asin, p);
  }
  return [...byAsin.values()];
}

/**
 * searchAmazonProducts, but a failed live call falls back to the last real results saved for
 * the same search, however old — flagged `stale` so the page can say so. Only throws when
 * there is nothing saved at all. Real Amazon listings from last week beat the curated
 * fallback tier, whose placeholder rows the hardware gates reject wholesale.
 */
export async function searchAmazonProductsOrStale(
  searchTerm: string,
  options: AmazonSearchOptions = {}
): Promise<{ products: AmazonProduct[]; stale: boolean }> {
  try {
    return { products: await searchAmazonProducts(searchTerm, options), stale: false };
  } catch (err) {
    const saved = getStaleCached<AmazonProduct[]>(searchCacheKey(searchTerm, options.page ?? 1));
    if (!saved) throw err;
    console.warn(
      `[amazonApi] live search "${searchTerm}" failed (${err instanceof Error ? err.message : err}); serving saved results`
    );
    return { products: saved, stale: true };
  }
}

/**
 * Full product description — a SEPARATE, per-item API credit. Intentionally not called for
 * every search result; see the module comment. Returns null (never throws) on failure, since
 * a missing description should just mean "no description available", not break the page.
 */
export async function getAmazonProductDescription(asin: string): Promise<string | null> {
  const cacheKey = `description:${amazonDomain()}:${asin}`;
  const cached = getCached<string | null>(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const body = await callRainforest<RainforestProductResponse>({
      type: "product",
      amazon_domain: amazonDomain(),
      asin,
    });
    const description =
      body.product?.description?.trim() ||
      (body.product?.feature_bullets?.length ? body.product.feature_bullets.join(" • ") : null);
    setCached(cacheKey, description, DESCRIPTION_TTL_MS);
    return description;
  } catch (err) {
    console.error(`[amazonApi] description fetch failed for ${asin}:`, err instanceof Error ? err.message : err);
    return null;
  }
}
