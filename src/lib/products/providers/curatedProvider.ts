import type { ProductFilters, ProductListing, ProductPage, ProductProvider, ProductQuery } from "@/types/product";
import type { PartCategory } from "@/types/taxonomy";
import type { PartSpec } from "@/types/input";
import { applyFilters, paginate } from "@/lib/products/listingFilters";
import { resolvePartUrl } from "@/lib/products/resolvePartUrl";
import { runSearchPipeline } from "@/lib/search/pipeline";
import type { SearchCandidate } from "@/lib/search/types";
import partsData from "@/data/parts.json";

const PAGE_SIZE = 6;

interface PartsCatalogEntry {
  id: string;
  name: string;
  category: string;
  price: number;
  imageUrl: string;
  url: string;
  backupUrls?: string[];
  specs?: PartSpec;
  rating?: number;
  ratingSource?: "affiliate-api" | "manual-snapshot";
}

const PARTS = partsData as PartsCatalogEntry[];

/** Maps the internal PartCategory enum to the category labels used in parts.json. */
const CATEGORY_LABEL: Partial<Record<PartCategory, string>> = {
  frame: "Frame",
  fc: "FC",
  esc: "ESC",
  vtx: "VTX",
  camera: "Camera",
  motor: "Motors",
  rx: "Receiver",
  props: "Props",
};

/**
 * Builds the search text the pipeline matches on: the user's query plus the structured
 * build constraints, so specific model tokens (KV, mounting pattern, cell count) participate
 * in stage-1 keyword matching rather than being discarded.
 */
function buildSearchText(query: ProductQuery): string {
  const parts = [query.freeTextQuery];
  const spec: PartSpec = query.constraints;
  if (spec.kv != null) parts.push(`${spec.kv}KV`);
  if (spec.mountingPattern && spec.mountingPattern !== "unknown") parts.push(spec.mountingPattern);
  if (spec.cellCounts?.length) parts.push(spec.cellCounts.join(" "));
  return parts.filter(Boolean).join(" ");
}

function toCandidate(entry: PartsCatalogEntry): SearchCandidate {
  return {
    id: entry.id,
    title: entry.name,
    category: entry.category,
    price: entry.price,
    imageUrl: entry.imageUrl,
    url: entry.url,
    backupUrls: entry.backupUrls,
    rating: entry.rating,
    ratingSource: entry.ratingSource,
  };
}

function toListing(entry: PartsCatalogEntry, rating: number | undefined): ProductListing {
  const { url } = resolvePartUrl(entry.name, entry.url, entry.backupUrls ?? []);
  return {
    id: entry.id,
    providerId: "curated",
    title: entry.name,
    imageUrl: entry.imageUrl,
    price: { amount: entry.price, currency: "USD" },
    purchaseUrl: url,
    rating,
    seller: { name: "AliExpress", verified: true },
    inStock: true,
    matchedSpec: entry.specs,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Local product provider driven by the four-stage search pipeline (see lib/search/pipeline).
 *
 * Candidates come from src/data/parts.json and are run through keyword matching →
 * confidence gate → secondary validation → best-in-class ranking. The pipeline returns
 * survivors already ordered best-first, so the page this provider serves leads with the
 * pipeline's winning listing.
 *
 * Categories outside parts.json (AIO stacks, VTX/camera combos, accessories) return nothing
 * here so the provider chain falls through to the data/curated/*.json tier that covers them.
 */
export class CuratedProvider implements ProductProvider {
  id = "curated";

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async search(query: ProductQuery, filters: ProductFilters, cursor: string | null): Promise<ProductPage> {
    const categoryLabel = CATEGORY_LABEL[query.category];
    if (!categoryLabel) {
      return { items: [], nextCursor: null, sourceProviderId: this.id, degraded: true };
    }

    const inCategory = PARTS.filter((p) => p.category === categoryLabel);
    const report = runSearchPipeline(inCategory.map(toCandidate), buildSearchText(query), categoryLabel, {
      // Keeps the step UI populated when a build's phrasing matches nothing in a category;
      // stage 2 (accessory rejection) and stage 3 still apply strictly on the way through.
      allowEmptyStageFallthrough: true,
    });

    const byId = new Map(inCategory.map((p) => [p.id, p]));
    const rankedListings = report.ranked
      .map((entry) => {
        const source = byId.get(entry.candidate.id);
        return source ? toListing(source, entry.candidate.rating) : null;
      })
      .filter((l): l is ProductListing => l !== null);

    // User-facing sort/filter controls act on the pipeline's ranked output.
    const listings = applyFilters(rankedListings, filters);
    const { items, nextCursor } = paginate(listings, cursor, PAGE_SIZE);

    return {
      items,
      nextCursor,
      sourceProviderId: this.id,
      degraded: report.ranked.length === 0,
    };
  }
}
