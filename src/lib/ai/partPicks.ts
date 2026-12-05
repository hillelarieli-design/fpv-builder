import { z } from "zod";
import type { ProductListing, ProductQuery } from "@/types/product";
import type { CuratedPick, CuratedPicks, ModelPick, PhotoCheck, ReviewContext } from "@/types/review";
import { generateJson, geminiModel, type GeminiPart } from "./gemini";
import { createJsonCache, hashKey } from "./jsonCache";
import { describeBuild } from "./partReview";
import { cachedSearchProducts, searchAmazonProductsOrStale } from "@/lib/amazonApi";
import { toListing } from "@/lib/products/providers/amazonProvider";
import { sanitizeHardware } from "@/lib/catalog/hardwareSanitizer";
import { titleSubject } from "@/lib/catalog/partType";
import { matchesVideoSystem, VIDEO_CATEGORIES } from "@/lib/catalog/videoSystem";

/**
 * Gemini-first shopping for one build step:
 *
 *   1. Gemini names the requirements a part must meet on THIS build (mounting, voltage, shaft,
 *      protocol…) and recommends five real products that meet them, ranked — #1 is its pick.
 *   2. Each product is found on Amazon, and the best listing of it wins: cheapest when the
 *      builder's priority is price, best-rated (stars weighed by how many ratings) otherwise.
 *   3. Gemini looks at each winning listing's photo and title, confirms it is genuinely that
 *      product in the form a quad needs, and scores it. A listing that fails is replaced by the
 *      next-best listing of the same product.
 *
 * Credits: step 2 first looks through every fresh cached search (free) and only runs a new
 * Amazon search for a product not already seen — the Rainforest trial is small, and five
 * searches per step would spend most of it on one build.
 */

/**
 * A cap on live Amazon searches, for the catalog generator: it resolves hundreds of products,
 * and the Rainforest plan is small. null (the app's default) means no cap — a step view makes at
 * most five searches anyway. At zero, only already-cached listings are used, so a whole
 * generation run can be rehearsed for free.
 */
let searchBudget: number | null = null;
let searchesUsed = 0;

export function setSearchBudget(budget: number | null): void {
  searchBudget = budget;
  searchesUsed = 0;
}

export function searchesSpent(): number {
  return searchesUsed;
}

function maySearch(): boolean {
  return searchBudget === null || searchesUsed < searchBudget;
}

const DAY = 24 * 60 * 60 * 1000;
// Which products suit a build does not change daily; listings and prices do.
const modelPicks = createJsonCache<{ requirements: string[]; picks: ModelPick[]; model: string }>("model-picks.json", 7 * DAY);
const curated = createJsonCache<CuratedPicks>("curated-picks.json", DAY);

// ── 1. Gemini's five products ───────────────────────────────────────────────────────────────

const PICKS_SYSTEM = `You are an expert FPV drone builder choosing parts for one specific quadcopter build.

First list the requirements a part for this step must meet on THIS build — mounting pattern, voltage / cell count, size class, shaft or bore, current rating, connector, radio protocol, video system, and anything else that matters here — each one short line with its value, e.g. "Mounting: 30.5x30.5mm to match the frame".

Then recommend exactly 5 different real products that meet every requirement and are currently sold, preferring ones likely to be listed on Amazon US. Rank them: rank 1 is the best choice for the builder's priority. Never recommend a complete drone, an accessory, a spare part, or a single motor or prop when the build needs a set.

When the step names a brand — "DJI air unit" — every one of the five must be that brand's own product (DJI O4, O4 Pro, O3 …), never a third-party unit that merely works with that system.

The five must be five DIFFERENT products, not variants of one: never a warranty or care plan bundle, a refurbished or used version, a colour, or the same product in another pack size. Prefer the current generation — recommend a superseded model only when it is still the better buy for this build, and say so.

For each product give:
- model: the exact brand and model with its key spec, e.g. "iFlight XING2 2207 1855KV"
- searchQuery: an Amazon search that finds that exact product — brand, model, key spec and product type; for motors and props include the pack, e.g. "4pcs"
- matchTerms: 2 to 4 short lowercase identifiers that every genuine listing title contains — the brand and the model name or number, e.g. ["iflight", "xing2", "2207"]. Never generic words such as "fpv", "drone", "motor" or "brushless".
- why: at most 30 words on why it suits this build and why it ranks where it does.`;

const PICKS_SCHEMA = {
  type: "object",
  properties: {
    requirements: { type: "array", items: { type: "string" } },
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          rank: { type: "integer" },
          model: { type: "string" },
          searchQuery: { type: "string" },
          matchTerms: { type: "array", items: { type: "string" } },
          why: { type: "string" },
        },
        required: ["rank", "model", "searchQuery", "matchTerms", "why"],
      },
    },
  },
  required: ["requirements", "picks"],
};

const picksReply = z.object({
  requirements: z.array(z.string()),
  picks: z.array(
    z.object({ rank: z.number(), model: z.string(), searchQuery: z.string(), matchTerms: z.array(z.string()), why: z.string() })
  ),
});

/** Generic words that identify nothing — dropped if Gemini slips one into matchTerms anyway. */
const GENERIC_TERMS = new Set(["fpv", "drone", "drones", "motor", "motors", "brushless", "quad", "rc", "racing", "freestyle", "kit"]);

/** Brands a step can be locked to: the video steps name one, and only its own products belong there. */
const BRAND_LOCKS = ["dji", "walksnail", "hdzero"];

/**
 * When the step shops one brand's system ("DJI air unit"), drop picks that are not that brand.
 * Caddx Vista and RunCam Link run on DJI's system but are not DJI air units, and showing them
 * on a step that says DJI is exactly the mismatch the builder complained about.
 */
export function lockedBrand(partLabel: string): string | null {
  const label = partLabel.toLowerCase();
  return BRAND_LOCKS.find((brand) => label.includes(brand)) ?? null;
}

/** Keeps only that brand's own products — unless nothing is left, which would empty the step. */
export function keepOnBrand<T extends { model: string; matchTerms: string[] }>(picks: T[], partLabel: string): T[] {
  const brand = lockedBrand(partLabel);
  if (!brand) return picks;
  const onBrand = picks.filter((p) => `${p.model} ${p.matchTerms.join(" ")}`.toLowerCase().includes(brand));
  return onBrand.length > 0 ? onBrand : picks;
}

async function recommendModels(context: ReviewContext, query: ProductQuery) {
  const key = hashKey({ model: geminiModel(), context, category: query.category, video: query.videoSystem });
  return modelPicks.once(key, async () => {
    const { data, model } = await generateJson({
      system: PICKS_SYSTEM,
      prompt: `THE BUILD\n${describeBuild(context)}\n\nTHIS STEP: choose the ${context.partLabel}.`,
      schema: PICKS_SCHEMA,
      // 3.8 → 3.7 → 3.6 only. If none of them is free, the page falls back to the plain search
      // list, which beats five variants of one product chosen by a weaker model.
      maxFallbacks: 2,
    });
    const reply = picksReply.parse(data);
    const picks = keepOnBrand(reply.picks, context.partLabel)
      .map((p) => ({
        ...p,
        model: p.model.trim(),
        searchQuery: p.searchQuery.trim(),
        matchTerms: p.matchTerms.map((t) => t.toLowerCase().trim()).filter((t) => t && !GENERIC_TERMS.has(t)),
        why: p.why.trim(),
      }))
      .filter((p) => p.model && p.searchQuery && p.matchTerms.length > 0)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 5)
      .map((p, i) => ({ ...p, rank: i + 1 }));
    if (picks.length === 0) throw new Error("Gemini returned no usable picks");
    return { requirements: reply.requirements.map((r) => r.trim()).filter(Boolean), picks, model };
  });
}

// ── 2. The best Amazon listing of each product ──────────────────────────────────────────────

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Which words a genuine listing of this product must contain.
 *
 * Taken from the model name as well as Gemini's match terms, because the terms alone let the
 * wrong thing through: "TBS Source One V5" with terms ["tbs","source"] matched a Source One V4,
 * and "GEPRC MARK5" with ["geprc","mark5"] matched an unbranded Mark5 copy.
 *
 *   brand        — the first term, always required: a knockoff is not the product.
 *   identifiers  — model numbers and versions ("rp1", "2207", "mark5", "v5"), all required.
 *   words        — plain descriptive words; one may be missing, since sellers word them freely.
 *
 * Deliberately NOT required: pack counts ("4pcs" — the listing may say "Set of 4"), bare one or
 * two digit numbers (a "5" matches every 5-inch listing), and KV ratings (one listing often
 * covers several KV variants: "1700/1900/2400KV").
 */
function requiredTokens(model: string, terms: string[]): { brand: string; identifiers: string[]; words: string[] } {
  /**
   * A measurement, not a name: "55a", "30x30", "6s", "1855kv", "225mm", "4pcs". Listings quote
   * these inconsistently — a real SpeedyBee F405 V4 listing may never say "30x30" — so they are
   * never required. A bare one or two digit number ("5") matches half the catalogue and is out too.
   */
  const isSpec = (token: string) =>
    /^\d+(\.\d+)?(a|s|v|w|g|mm|mah|kv|pcs?|x\d+)$/.test(token) || /^\d+x\d+$/.test(token) || /^\d{1,2}$/.test(token);
  /** A name: a model code ("f405", "xl5", "rp1", "2207") or a version ("v4"). */
  const isIdentifier = (token: string) => /\d/.test(token) && !isSpec(token);

  const modelTokens = model.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean);
  const identifiers = new Set<string>();
  for (const token of [...terms, ...modelTokens]) if (isIdentifier(token)) identifiers.add(token);

  const brand = terms[0] ?? modelTokens[0] ?? "";
  const words = terms.slice(1).filter((term) => !/\d/.test(term));
  return { brand, identifiers: [...identifiers], words };
}

/**
 * Is this listing that product? Spacing and punctuation are ignored, so "XING 2" matches "xing2".
 *
 * Read on the title's SUBJECT, not the whole title: "for DJI O3 Air Unit for Compatibility" is a
 * $50 accessory FOR an O3, and matching it as an O3 put a $50 part where a $200 air unit belongs.
 */
export function isListingOf(title: string, model: string, terms: string[], { direct = true } = {}): boolean {
  const t = squash(titleSubject(title, { keepLeadingClause: direct ? false : true }));
  const hit = (term: string) => t.includes(squash(term));
  const { brand, identifiers, words } = requiredTokens(model, terms);
  if (brand && !hit(brand)) return false;
  if (!identifiers.every(hit)) return false;
  // A single descriptive word is what separates variants — "Pro" in "O4 Air Unit Pro" — so it
  // must match. Only when several are given may one be worded differently.
  return words.filter((w) => !hit(w)).length <= (words.length >= 2 ? 1 : 0);
}

/** Stars weighed by how many people gave them: a 5.0 from 2 ratings does not beat a 4.7 from 900. */
function trustedRating(l: ProductListing): number {
  const n = l.ratingsCount ?? 0;
  return ((l.rating ?? 0) * n + 4.0 * 10) / (n + 10);
}

export function rankListings(listings: ProductListing[], priceFirst: boolean): ProductListing[] {
  const inStock = listings.filter((l) => l.inStock);
  const pool = inStock.length ? inStock : listings;
  if (priceFirst) {
    // Cheapest first — but not a poorly rated listing just because it is cheap.
    const decent = pool.filter((l) => l.rating == null || (l.ratingsCount ?? 0) < 5 || l.rating >= 3.5);
    return [...(decent.length ? decent : pool)].sort(
      (a, b) => a.price.amount - b.price.amount || trustedRating(b) - trustedRating(a)
    );
  }
  return [...pool].sort((a, b) => trustedRating(b) - trustedRating(a) || a.price.amount - b.price.amount);
}

/** The hard gates every listing passes regardless of who picked it: right kind of part, full set, right video system. */
function passesGates(listings: ProductListing[], query: ProductQuery): ProductListing[] {
  const { kept } = sanitizeHardware(listings, query.category);
  const { videoSystem } = query;
  return videoSystem && VIDEO_CATEGORIES.has(query.category)
    ? kept.filter((l) => matchesVideoSystem(l.title, videoSystem, query.constraints.goggleEcosystem))
    : kept;
}

async function findListings(pick: ModelPick, query: ProductQuery, priceFirst: boolean): Promise<ProductListing[]> {
  /**
   * Two tiers. A listing whose subject IS the product ("SpeedyBee F405 V4 Stack") is the real
   * thing; one that only mentions it as what it fits ("Compatible For Speedybee, F405 V4") may
   * be a reseller or a clone, so it is used only when nothing direct exists.
   */
  const sift = (products: Parameters<typeof toListing>[0][]) => {
    const listings = products.map(toListing).filter((l): l is ProductListing => l !== null);
    const direct = passesGates(listings.filter((l) => isListingOf(l.title, pick.model, pick.matchTerms)), query);
    if (direct.length > 0) return direct;
    return passesGates(
      listings.filter((l) => isListingOf(l.title, pick.model, pick.matchTerms, { direct: false })),
      query
    );
  };

  // Free first: every product from every fresh cached search.
  let found = sift(cachedSearchProducts());
  if (found.length === 0 && maySearch()) {
    try {
      searchesUsed++;
      const { products } = await searchAmazonProductsOrStale(pick.searchQuery);
      found = sift(products);
    } catch (err) {
      console.warn(`[picks] Amazon search for "${pick.model}" failed:`, err instanceof Error ? err.message : err);
    }
  }
  return rankListings(found, priceFirst);
}

// ── 3. Gemini's photo check ─────────────────────────────────────────────────────────────────

const PHOTO_SYSTEM = `You check Amazon listings for someone building an FPV drone. For each listing you get the product the builder wants, the listing title, price and rating, and the listing's main photo.

Decide whether the listing is genuinely that product, in the form a quad needs: a set of 4 motors rather than one, the whole unit rather than a spare part, case or accessory, the real brand rather than a knockoff. A different model of the same brand is NOT genuine, and neither is a price far above what that product sells for. Score 1 to 10 how good a buy it looks from the photo, title, price and rating. Note in at most 15 words what you saw.

Return exactly one check for every listing id you are given.`;

const PHOTO_SCHEMA = {
  type: "object",
  properties: {
    checks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          genuine: { type: "boolean" },
          score: { type: "integer" },
          note: { type: "string" },
        },
        required: ["id", "genuine", "score", "note"],
      },
    },
  },
  required: ["checks"],
};

const photoReply = z.object({
  checks: z.array(z.object({ id: z.string(), genuine: z.boolean(), score: z.number(), note: z.string() })),
});

async function fetchImage(url: string): Promise<GeminiPart | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const mimeType = res.headers.get("content-type")?.split(";")[0] ?? "";
    if (!res.ok || !mimeType.startsWith("image/")) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 3_000_000) return null;
    return { inlineData: { mimeType, data: bytes.toString("base64") } };
  } catch {
    return null;
  }
}

/** One Gemini call for all listings. Returns null when the check could not run — never blocks the picks. */
async function photoCheck(items: Array<{ pick: ModelPick; listing: ProductListing }>): Promise<Map<string, PhotoCheck> | null> {
  if (items.length === 0) return new Map();
  const images = await Promise.all(items.map(({ listing }) => fetchImage(listing.imageUrl)));
  const parts: GeminiPart[] = [{ text: "Check each listing below." }];
  items.forEach(({ pick, listing }, i) => {
    const rating = listing.rating != null ? `, rated ${listing.rating} (${listing.ratingsCount ?? 0} ratings)` : "";
    parts.push({
      text: `\nListing id "${listing.id}" — the builder wants: ${pick.model}\nTitle: ${listing.title}\nPrice: $${listing.price.amount.toFixed(2)}${rating}${images[i] ? "\nPhoto:" : "\n(no photo available)"}`,
    });
    const image = images[i];
    if (image) parts.push(image);
  });

  try {
    const { data } = await generateJson({ system: PHOTO_SYSTEM, prompt: parts, schema: PHOTO_SCHEMA });
    const known = new Set(items.map((i) => i.listing.id));
    const checks = new Map<string, PhotoCheck>();
    for (const c of photoReply.parse(data).checks) {
      if (known.has(c.id)) checks.set(c.id, { genuine: c.genuine, score: Math.min(10, Math.max(1, Math.round(c.score))), note: c.note.trim() });
    }
    return checks;
  } catch (err) {
    console.warn("[picks] photo check failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

// ── The whole step ──────────────────────────────────────────────────────────────────────────

export async function curatePicks(context: ReviewContext, query: ProductQuery, priceFirst: boolean): Promise<CuratedPicks> {
  const key = hashKey({ model: geminiModel(), context, query, priceFirst });
  return curated.once(key, async () => {
    const { requirements, picks, model } = await recommendModels(context, query);

    const ranked = await Promise.all(picks.map((pick) => findListings(pick, query, priceFirst)));

    // One listing per pick: five recommendations that all resolve to the same listing is one
    // recommendation wearing five hats. Higher-ranked picks choose first.
    const taken = new Set<string>();
    const chosen = picks.map((pick, i) => ({ pick, options: ranked[i], index: -1 }));
    const advance = (c: (typeof chosen)[number]) => {
      const current = c.options[c.index];
      if (current) taken.delete(current.id);
      let next = c.index + 1;
      while (c.options[next] && taken.has(c.options[next].id)) next++;
      c.index = next;
      if (c.options[next]) taken.add(c.options[next].id);
    };
    chosen.forEach(advance);

    // Photo-check each pick's best listing; a listing that is not genuinely the product is
    // replaced by that product's next-best listing, which is checked in a second round.
    const checks = new Map<string, PhotoCheck>();
    for (let round = 0; round < 2; round++) {
      const pending = chosen.filter((c) => c.options[c.index] && !checks.has(c.options[c.index].id));
      if (pending.length === 0) break;
      const result = await photoCheck(pending.map((c) => ({ pick: c.pick, listing: c.options[c.index] })));
      if (!result) break; // Gemini unavailable for photos — keep the listings unchecked.
      for (const [id, check] of result) checks.set(id, check);
      for (const c of pending) {
        if (checks.get(c.options[c.index].id)?.genuine === false) advance(c);
      }
    }

    const curatedPicks: CuratedPick[] = chosen.map(({ pick, options, index }) => {
      const listing = options[index] ?? null;
      const check = listing ? (checks.get(listing.id) ?? null) : null;
      // Both photo rounds failed: no listing of this product can be vouched for.
      const rejected = check?.genuine === false;
      return {
        ...pick,
        listing: rejected ? null : listing,
        photoCheck: rejected ? null : check,
        listingsCompared: options.length,
      };
    });

    return {
      requirements,
      picks: curatedPicks,
      // The recommendation is the highest-ranked pick Gemini actually vouched for in the photo
      // check; only if none was verified does it fall back to the highest-ranked listing.
      recommendedListingId:
        curatedPicks.find((p) => p.listing && p.photoCheck?.genuine)?.listing?.id ??
        curatedPicks.find((p) => p.listing)?.listing?.id ??
        null,
      ranking: priceFirst ? "price" : "rating",
      model,
      source: "gemini",
    };
  });
}
