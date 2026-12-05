import fs from "fs";
import path from "path";
import type { PartCategory } from "@/types/taxonomy";
import type { ProductListing, ProductQuery } from "@/types/product";
import type { CuratedPick, CuratedPicks, PhotoCheck } from "@/types/review";
import { listKeyFor, profileFor, videoFamilyFor } from "./buildProfiles";

/**
 * The precomputed catalog: five verified, mutually compatible products per part, per build
 * class, generated offline by scripts/generate_catalog.ts and committed to the repo.
 *
 * Serving from here costs nothing and takes no time — the Gemini calls and Amazon searches were
 * spent once, when the list was generated, not on every step view.
 */

/**
 * Read per call, not once at import: the verification script points FPV_CATALOG_DIR at a
 * fixture directory after this module is already loaded.
 */
function catalogDir(): string {
  return process.env.FPV_CATALOG_DIR ?? path.join(process.cwd(), "data", "catalog");
}

export interface CatalogEntry {
  rank: number;
  model: string;
  why: string;
  listing: ProductListing;
  photoCheck: PhotoCheck | null;
}

export interface CatalogList {
  category: PartCategory;
  key: string;
  /** What every product in this list was required to fit (the airframe profile, in words). */
  requirements: string[];
  entries: CatalogEntry[];
  /** ISO 8601 UTC, e.g. "2026-09-26T10:00:00.000Z" — shown as "checked 26 Sep". */
  generatedAt: string;
  model: string;
  /**
   * How this list was built. "gemini" is scripts/generate_catalog.ts — Gemini named the products
   * and checked their photos. "cache" is scripts/build_catalog_from_cache.ts — matched out of
   * saved listings by the app's own rules with no Gemini call, so its entries carry no photo check
   * and the page says that rather than crediting Gemini. Treated as "gemini" when absent, for
   * lists written before this field existed.
   */
  source?: "gemini" | "curated" | "cache";
}

/**
 * Parsed lists, keyed by file, with the mtime each was read at.
 *
 * The mtime is what makes regenerating the catalog visible without restarting the server. The
 * cache exists to avoid re-parsing JSON on every request, but with no invalidation a freshly
 * generated list kept losing to the copy read at boot — the file on disk was right and the page
 * was wrong. One stat() per request is nothing next to the Gemini call this file exists to avoid.
 */
const memory = new Map<string, { list: CatalogList | null; mtimeMs: number }>();

/** Drops the in-process cache — only needed when a test writes a fixture after a read. */
export function forgetCatalogCache(): void {
  memory.clear();
}

export function catalogPath(category: PartCategory, key: string): string {
  return path.join(catalogDir(), category, `${key}.json`);
}

export function readCatalogList(category: PartCategory, key: string): CatalogList | null {
  const cacheKey = `${category}/${key}`;
  const file = catalogPath(category, key);

  // -1 stands for "no file": a list that has not been generated is a cacheable answer too, and
  // re-reading a missing file on every request of every ungenerated step is the common case.
  let mtimeMs = -1;
  try {
    mtimeMs = fs.statSync(file).mtimeMs;
  } catch {
    // Left at -1.
  }

  const cached = memory.get(cacheKey);
  if (cached !== undefined && cached.mtimeMs === mtimeMs) return cached.list;

  let list: CatalogList | null = null;
  if (mtimeMs !== -1) {
    try {
      list = JSON.parse(fs.readFileSync(file, "utf8")) as CatalogList;
    } catch {
      list = null; // Corrupt or half-written — the caller falls back to the live pipeline.
    }
  }
  memory.set(cacheKey, { list, mtimeMs });
  return list;
}

/** Which list serves this query, from the build's own answers. */
export function listKeyForQuery(query: ProductQuery): string | null {
  const frameClass = query.constraints.frameSizeClass;
  const cells = query.constraints.cellCounts?.[0];
  const profile = frameClass ? profileFor(frameClass, cells ?? "6S") : undefined;
  const videoFamily = query.videoSystem ? videoFamilyFor(query.videoSystem, query.constraints.goggleEcosystem) : undefined;
  return listKeyFor(query.category, { profile, videoFamily, protocol: query.constraints.protocol });
}

/**
 * Stars weighed by how many people gave them — the same measure the live pipeline ranks by, so
 * a catalog list and a live list order themselves the same way.
 */
function trustedRating(l: ProductListing): number {
  const n = l.ratingsCount ?? 0;
  return ((l.rating ?? 0) * n + 4.0 * 10) / (n + 10);
}

/**
 * The list as the page expects it. One catalog list serves every build priority: `priceFirst`
 * reorders it cheapest-first rather than needing a list of its own, and rank 1 of the stored
 * order stays the recommendation when it is not a price build.
 */
export function catalogPicksFor(query: ProductQuery, priceFirst: boolean): CuratedPicks | null {
  const key = listKeyForQuery(query);
  if (!key) return null;
  const list = readCatalogList(query.category, key);
  if (!list || list.entries.length === 0) return null;

  const ordered = priceFirst
    ? [...list.entries].sort(
        (a, b) => a.listing.price.amount - b.listing.price.amount || trustedRating(b.listing) - trustedRating(a.listing)
      )
    : [...list.entries].sort((a, b) => a.rank - b.rank);

  const picks: CuratedPick[] = ordered.map((entry, i) => ({
    rank: i + 1,
    model: entry.model,
    searchQuery: entry.model,
    matchTerms: [],
    why: entry.why,
    listing: entry.listing,
    photoCheck: entry.photoCheck,
    listingsCompared: 0,
  }));

  return {
    requirements: list.requirements,
    picks,
    recommendedListingId: picks[0]?.listing?.id ?? null,
    ranking: priceFirst ? "price" : "rating",
    model: list.model,
    // Only a Gemini-built list is served as "catalog"; the others were never photo-checked and
    // the page has to say which it is.
    source: list.source === "cache" ? "cache" : list.source === "curated" ? "curated" : "catalog",
    checkedAt: list.generatedAt,
  };
}
