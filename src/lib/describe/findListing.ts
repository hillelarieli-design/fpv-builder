import { cachedSearchProducts } from "@/lib/amazonApi";
import { isListingOf, rankListings } from "@/lib/ai/partPicks";
import { VERIFIED_PARTS } from "@/lib/compat/catalog";
import type { ContractCategory } from "@/lib/compat/contracts";
import { sanitizeHardware } from "@/lib/catalog/hardwareSanitizer";
import { titleSubject } from "@/lib/catalog/partType";
import { searchShops } from "./shops";
import savedShopOffers from "@/data/shopOffers.json";
import { toListing } from "@/lib/products/providers/amazonProvider";
import type { ProductListing } from "@/types/product";
import type { PartCategory } from "@/types/taxonomy";

/**
 * The Amazon listing for one part a design names — the exact product or nothing.
 *
 *   1. A verified catalogue part: its own checked listing.
 *   2. The saved Amazon pool (every product from past searches, ~2,300, no credit spent): a
 *      listing whose SUBJECT is this product (`isListingOf` — brand and every model identifier,
 *      so "F405 V5" never matches a V4 or a "Compatible for SpeedyBee" clone), that is the part
 *      itself and not an accessory for it (`sanitizeHardware`), and, for motors, the KV asked for.
 *   3. Nothing: the row says so and links an Amazon search. A guessed ASIN is never shown.
 *
 * Live search plugs in here (Rainforest credits, or Gemini's Google Search on a billed key).
 */

export interface ListingFind {
  listing: ProductListing | null;
  source: "verified" | "saved" | "none";
  /** 4 when the only listings sell one motor each. */
  quantity: number;
}

let pool: ProductListing[] | null = null;
function savedListings(): ProductListing[] {
  pool ??= cachedSearchProducts({ includeExpired: true })
    .map(toListing)
    .filter((l): l is ProductListing => l !== null);
  return pool;
}

/** Brand first, then the words that name the model: what `isListingOf` requires of a title. */
export function matchTermsFor(brand: string, model: string, given: string[] = []): string[] {
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim();
  const brandTerm = squash(brand).replace(/\s+/g, "");
  const words = squash(model)
    .split(" ")
    .filter((w) => w && w !== brandTerm && !/^(set|of|for|fpv|drone|the|and|with|pcs?)$/.test(w));
  const out = [brandTerm, ...given.map(squash).filter(Boolean), ...words];
  return [...new Set(out)].filter(Boolean);
}

/**
 * Things sold FOR a part, named in a title's subject: "DJI O4 Air Unit Pro Antenna" is not the air
 * unit. Read on the subject only ("… Air Unit Pro for FPV Drone, with mount" is the unit), and a
 * word the model itself contains is allowed — then the builder asked for that thing.
 */
const ACCESSORY_WORDS = /\b(antennas?|cables?|brackets?|mounts?|holders?|case|bag|covers?|protectors?|guards?|screws?|spares?|replacements?|adapters?|lens|straps?|stickers?|filters?|pigtails?|heatsink|fan|modules?|bells?)\b/gi;
function soldFor(title: string, model: string): boolean {
  const subject = titleSubject(title).toLowerCase();
  const allowed = model.toLowerCase();
  return [...subject.matchAll(ACCESSORY_WORDS)].some((m) => !allowed.includes(m[1].toLowerCase()));
}

/**
 * Variant words separate products that share every other word: "O4 Air Unit Pro" is not the
 * "O4 Air Unit" (Pyrodrone sells both). Each variant word must be in both names or in neither.
 */
const VARIANT_WORDS = /\b(pro|lite|mini|nano|micro|max|plus|ultra|se|hd|wide|v\d+(?:\.\d+)?)\b/gi;
function variantsAgree(title: string, model: string): boolean {
  const words = (s: string) => new Set([...s.toLowerCase().matchAll(VARIANT_WORDS)].map((m) => m[1]));
  const want = words(model);
  const have = words(titleSubject(title));
  return [...want].every((w) => have.has(w)) && [...have].every((w) => want.has(w));
}

/**
 * A listing that names another KIND of part is not this one, however many words it shares: the
 * Boxer radio was offered as "RadioMaster RP4TD ELRS 2.4GHz Diversity Receiver" because both say
 * "RadioMaster … ELRS". The words a title must not have, per kind (unless the model has them too).
 */
const OTHER_KIND: Partial<Record<ContractCategory, RegExp>> = {
  radio: /\b(receivers?|rx|modules?|antennas?)\b/i,
  rx: /\b(transmitters?|radios?|remote|controllers?|tx)\b/i,
  goggles: /\b(modules?|vrx|receiver module|batter(?:y|ies)|straps?|foam|face ?plates?)\b/i,
  motor: /\b(esc|stack|props?|propellers?|frame)\b/i,
  props: /\b(motors?|frame|guards?)\b/i,
  frame: /\b(motors?|arms?|plates?)\b/i,
  aio_fc_esc: /\b(brushed)\b/i,
  battery: /\b(chargers?|straps?|bags?|checkers?)\b/i,
};
function otherKind(title: string, slot: ContractCategory, model: string): boolean {
  const re = OTHER_KIND[slot];
  if (!re) return false;
  const m = titleSubject(title).match(re);
  return Boolean(m) && !new RegExp(`\\b${m![0]}\\b`, "i").test(model);
}

/** A finished drone that includes the part ("CL2-AIR … Built & Tuned Drone - DJI O4 Pro") is not the part. */
const WHOLE_DRONE = /\b(bnf|pnp|rtf|ready to fly|built\s*(?:&|and)\s*tuned|drones?|quadcopters?)\b/i;
function wholeDrone(title: string, model: string): boolean {
  const subject = titleSubject(title);
  return WHOLE_DRONE.test(subject) && !WHOLE_DRONE.test(model);
}

/** "1855KV" in the model → the listing must offer 1855KV, if it names any KV at all. */
function kvAgrees(title: string, model: string): boolean {
  const want = model.match(/(\d{3,5})\s*kv/i)?.[1];
  if (!want) return true;
  // "(1700KV/1900KV/2400KV) - 2400kv": the variant after the dash is the one this listing sells.
  const selected = title.match(/[-–]\s*(\d{3,5})\s*kv\s*$/i)?.[1];
  if (selected) return selected === want;
  const offered = [...title.matchAll(/(\d{3,5})\s*kv/gi)].map((m) => m[1]);
  return offered.length === 0 || offered.includes(want);
}

type PartQuery = { slot: ContractCategory; brand: string; model: string; verifiedId?: string; matchTerms?: string[]; shaft?: string };

/** The shaft (motor) or hub (props) this part has, from its verified sheet or Gemini's facts. */
function shaftOf(part: PartQuery): string | undefined {
  const sheet = part.verifiedId ? VERIFIED_PARTS.find((p) => p.id === part.verifiedId) : undefined;
  if (sheet?.category === "motor") return sheet.shaft;
  if (sheet?.category === "props") return sheet.hub;
  return part.shaft;
}

/**
 * Props sold in two bores on one name: "Gemfan 2015 … 1.5mm shaft" and "… 1mm shaft". A title
 * that states a different bore from the part's is a different product.
 */
function shaftAgrees(title: string, shaft: string | undefined): boolean {
  if (!shaft) return true;
  const said = title.match(/(\d(?:\.\d)?)\s*mm\s*(?:shaft|hub|bore|hole)/i)?.[1];
  if (!said) return true;
  const want = shaft === "M5" ? "5" : shaft.replace("mm", "");
  return Number(said) === Number(want);
}

/**
 * The listings that ARE this part: full sets, and (motors only) single units to buy four of.
 * Same gates for every source — the saved Amazon pool and the shops alike.
 */
function matching(all: ProductListing[], part: PartQuery): { full: ProductListing[]; singles: ProductListing[] } {
  const fullName = `${part.brand} ${part.model}`;
  const terms = matchTermsFor(part.brand, part.model, part.matchTerms);
  const shaft = shaftOf(part);
  const fits = (l: ProductListing, model: string, t: string[]) =>
    isListingOf(l.title, model, t) &&
    kvAgrees(l.title, part.model) &&
    shaftAgrees(l.title, shaft) &&
    variantsAgree(l.title, part.model) &&
    !soldFor(l.title, part.model) &&
    !otherKind(l.title, part.slot, part.model) &&
    !wholeDrone(l.title, part.model);
  let named = all.filter((l) => fits(l, fullName, terms));
  // A model name longer than any listing title ("F405 V5 OX32 55A 30x30 Stack") adds identifiers
  // sellers leave out. Then the core identifiers Gemini gave are what must match — brand and
  // every one of them, so this is never looser than "SpeedyBee F405 V5".
  if (named.length === 0 && part.matchTerms && part.matchTerms.length >= 2) {
    const core = matchTermsFor(part.brand, part.matchTerms.join(" "));
    named = all.filter((l) => fits(l, core.join(" "), core));
  }
  if (named.length === 0) return { full: [], singles: [] };

  const { kept, rejected } = sanitizeHardware(named, part.slot as PartCategory);
  // An FPV shop's titles don't say "for FPV drone" — everything there is for one.
  const shopKept = rejected.filter((r) => r.listing.providerId === "shop" && r.code === "NOT_DRONE_RELATED").map((r) => r.listing);
  const singles = part.slot === "motor" ? rejected.filter((r) => r.code === "INCOMPLETE_SET").map((r) => r.listing) : [];
  return { full: [...kept, ...shopKept], singles };
}

/** Is this product name the part described? Same rules as a listing title: brand, every model code, the variant. */
export function isSameProduct(name: string, part: PartQuery): boolean {
  const fullName = `${part.brand} ${part.model}`;
  const terms = matchTermsFor(part.brand, part.model, part.matchTerms);
  const agrees = kvAgrees(name, part.model) && variantsAgree(name, part.model);
  if (isListingOf(name, fullName, terms) && agrees) return true;
  if (!part.matchTerms || part.matchTerms.length < 2) return false;
  const core = matchTermsFor(part.brand, part.matchTerms.join(" "));
  return isListingOf(name, core.join(" "), core) && agrees;
}

export function findListing(part: PartQuery, priceFirst: boolean, listings: () => ProductListing[] = savedListings): ListingFind {
  if (part.verifiedId) {
    const verified = VERIFIED_PARTS.find((p) => p.id === part.verifiedId);
    if (verified?.listing) return { listing: verified.listing, source: "verified", quantity: 1 };
  }
  const { full, singles } = matching(listings(), part);
  if (full.length > 0) return { listing: rankListings(full, priceFirst)[0], source: "saved", quantity: 1 };
  // Motors sold one at a time are still the motor — buy four.
  if (singles.length > 0) return { listing: rankListings(singles, priceFirst)[0], source: "saved", quantity: 4 };
  return { listing: null, source: "none", quantity: 1 };
}

export interface Offer {
  listing: ProductListing;
  quantity: number;
  source: "verified" | "saved" | "shop";
}

/**
 * Shop searches to try, most specific first. A shop's search needs EVERY word in the product's
 * title — "radiomaster boxer elrs" finds nothing, "radiomaster boxer" finds it — so spec words
 * ("5x4x3", "1855KV", "set of 4") are left out, and a shorter search follows if the first is empty.
 * Matching afterwards is as strict as ever; this only decides what the shops are asked.
 */
function shopQueries(part: PartQuery): string[] {
  const cleaned = part.model
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(set of \d+|\d+\s*pcs?|\d+(?:\.\d+)?x\d+(?:\.\d+)?(?:x\d+)?|\d+\s*(?:kv|mah|c|s|a|mm))\b/gi, " ")
    .split(/\s+/)
    .filter(Boolean);
  const withBrand = (words: string[]) => {
    const q = words.join(" ");
    return q.toLowerCase().includes(part.brand.toLowerCase().split(" ")[0]) ? q : `${part.brand} ${q}`;
  };
  const tries = [
    part.matchTerms?.length ? withBrand(part.matchTerms) : "",
    withBrand(cleaned.slice(0, 4)),
    withBrand(cleaned.slice(0, 2)),
  ].filter(Boolean);
  return [...new Set(tries.map((q) => q.toLowerCase()))];
}

/** Shop prices saved by `npm run shops:refresh`, by verified part id. */
interface SavedShopOffers {
  parts: Record<string, { checkedAt: string; listings: ProductListing[] }>;
}
const SAVED_SHOP_OFFERS = savedShopOffers as unknown as SavedShopOffers;

/** Live shop search for a part: the shop listings that ARE it (empty when none). */
export async function searchShopsFor(part: PartQuery, search: (query: string) => Promise<ProductListing[]> = searchShops): Promise<ProductListing[]> {
  for (const q of shopQueries(part)) {
    const found = await search(q).catch(() => [] as ProductListing[]);
    // Stop at the first search that turns up the part itself, not just anything.
    const { full, singles } = matching(found, part);
    if (full.length + singles.length > 0) return [...full, ...singles];
  }
  return [];
}

/**
 * Every place to buy this exact part — its verified Amazon listing, the saved Amazon pool, and
 * each globally-shipping shop — best first: in stock, then live prices over saved ones, then the
 * lowest total for a full set.
 */
export async function findOffers(
  part: PartQuery,
  deps: { shops?: (query: string) => Promise<ProductListing[]>; saved?: () => ProductListing[] } = {}
): Promise<Offer[]> {
  const offers: Offer[] = [];
  if (part.verifiedId) {
    const verified = VERIFIED_PARTS.find((p) => p.id === part.verifiedId);
    if (verified?.listing) offers.push({ listing: verified.listing, quantity: 1, source: "verified" });
  }
  // A catalogue part's shop prices come from the saved refresh (npm run shops:refresh), so a
  // build doesn't search shops for parts whose answer is already known; live search is for the
  // parts the builder names that the catalogue doesn't carry.
  const known = part.verifiedId && !deps.shops ? SAVED_SHOP_OFFERS.parts[part.verifiedId] : undefined;
  const shopListings = known ? known.listings : await searchShopsFor(part, deps.shops ?? searchShops);
  const savedPool = (deps.saved ?? savedListings)();
  for (const [pool, source] of [[savedPool, "saved"], [shopListings, "shop"]] as const) {
    const { full, singles } = matching(pool, part);
    for (const l of full) offers.push({ listing: l, quantity: 1, source });
    if (full.length === 0) for (const l of singles) offers.push({ listing: l, quantity: 4, source });
  }
  const total = (o: Offer) => o.listing.price.amount * o.quantity;
  const rank = (o: Offer) => [o.listing.inStock ? 0 : 1, o.source === "saved" ? 1 : 0, total(o)];
  offers.sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  // One offer per seller: its best.
  const seen = new Set<string>();
  return offers.filter((o) => {
    const seller = o.source === "shop" ? o.listing.seller.name : "Amazon";
    if (seen.has(seller)) return false;
    seen.add(seller);
    return true;
  });
}
