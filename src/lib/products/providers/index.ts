import type { ProductFilters, ProductPage, ProductProvider, ProductQuery } from "@/types/product";
import { SIZE_CLASS_BY_FRAME_CLASS } from "@/types/parts";
import { filterParts } from "@/lib/filters";
import { sanitizeHardware } from "@/lib/catalog/hardwareSanitizer";
import { matchesVideoSystem, VIDEO_CATEGORIES } from "@/lib/catalog/videoSystem";
import { AmazonProvider } from "./amazonProvider";
import { CuratedProvider } from "./curatedProvider";
import { AliExpressAffiliateApiProvider } from "./aliexpressAffiliateProvider";
import { CuratedDatasetProvider } from "./curatedDatasetProvider";

// AmazonProvider (live Rainforest API data) is tried first when RAINFOREST_API_KEY is
// configured; it throws on any failure — missing key, network error, non-success response,
// or its own credit-budget guard tripping (see amazonCache.ts) — so the chain falls through
// automatically. Everything after it is local/static: CuratedProvider (parts.json) is the
// primary fallback; AliExpressAffiliateApiProvider is a legitimate opt-in paid API that stays
// inert unless the user supplies real credentials; CuratedDatasetProvider (data/curated/*.json)
// is a second local fallback covering categories parts.json doesn't (AIO stacks, VTX/camera
// combos, accessories).
export const PROVIDER_CHAIN: ProductProvider[] = [
  new AmazonProvider(),
  new CuratedProvider(),
  new AliExpressAffiliateApiProvider(),
  new CuratedDatasetProvider(),
];

// AmazonProvider makes a real network call; everything else in the chain resolves locally.
// Sized ABOVE the per-request limit in amazonApi.ts (30s) — twice, since the stack step can
// make a supplementary brand search after the main one. If this fired first, the provider's
// own fallback to saved results would never get the chance to answer.
const PROVIDER_TIMEOUT_MS = 65_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("provider timeout")), ms)),
  ]);
}

export async function resolveProviderChain(
  query: ProductQuery,
  filters: ProductFilters,
  cursor: string | null
): Promise<ProductPage> {
  // The build's locked size class, derived from the frame size the wizard already carries in
  // the query constraints. Null until the user picks a build size, which is exactly when no
  // isolation should apply yet.
  const sizeClass = query.constraints.frameSizeClass
    ? SIZE_CLASS_BY_FRAME_CLASS[query.constraints.frameSizeClass]
    : null;

  for (const provider of PROVIDER_CHAIN) {
    try {
      if (!(await provider.isAvailable())) continue;
      const raw = await withTimeout(provider.search(query, filters, cursor), PROVIDER_TIMEOUT_MS);

      // Size isolation and hardware sanitization are applied HERE rather than inside each
      // provider so every tier — live Amazon, curated JSON, affiliate API — passes through the
      // identical gates, and neither out-of-class parts nor TPU accessories ever reach the
      // client to be "hidden" in the UI. Filtering before the emptiness check below means a
      // page that is entirely rejected correctly falls through to the next provider instead of
      // rendering an empty grid.
      const sized = filterParts(raw.items, { sizeClass, category: query.category });
      const { kept } = sanitizeHardware(sized, query.category);

      // Digital builds see only their digital system's video parts; analog builds see no
      // digital ones. A search engine is not strict about it, so this is.
      const { videoSystem } = query;
      const onSystem =
        videoSystem && VIDEO_CATEGORIES.has(query.category)
          ? kept.filter((l) => matchesVideoSystem(l.title, videoSystem, query.constraints.goggleEcosystem))
          : kept;

      const page: ProductPage = { ...raw, items: onSystem };

      if (page.items.length > 0) return page;
    } catch (err) {
      console.error(`[products] provider "${provider.id}" failed, falling back:`, err instanceof Error ? err.message : err);
      continue;
    }
  }
  return { items: [], nextCursor: null, sourceProviderId: "none", degraded: true };
}
