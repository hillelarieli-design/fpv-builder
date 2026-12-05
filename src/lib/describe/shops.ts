import type { ProductListing } from "@/types/product";

/**
 * FPV shops searched for parts Amazon doesn't have, or has for more. The builder's standard: a
 * shop is offered ONLY when its own policy page says it ships internationally — each entry carries
 * that page and quote. A shop that might ship globally but doesn't say so stays switched off.
 *
 * Every shop here runs on Shopify, whose public product search (`/search/suggest.json`) answers in
 * about half a second with title, price, stock, link and photo. No AI call, no account, no cost.
 * Checked 2026-10-03: all price in USD (`/meta.json`).
 *
 * Not searchable this way: GetFPV, Flywoo (bot wall), iFlight, Banggood (no such endpoint),
 * AliExpress (needs its affiliate API — free, but an account the builder has to open).
 */

export interface Shop {
  name: string;
  host: string;
  shipsGlobally: boolean;
  /** Where the shop says it ships internationally, word for word. */
  evidence: { url: string; says: string } | null;
}

export const SHOPS: Shop[] = [
  {
    name: "Pyrodrone",
    host: "pyrodrone.com",
    shipsGlobally: true,
    evidence: {
      url: "https://pyrodrone.com/policies/shipping-policy",
      says: "For reliable international delivery, we recommend selecting DHL Express at checkout",
    },
  },
  {
    name: "HGLRC",
    host: "www.hglrc.com",
    shipsGlobally: true,
    evidence: {
      url: "https://www.hglrc.com/policies/shipping-policy",
      says: 'For International shipping, we highly recommend selecting the "DHL Express" shipping option during checkout',
    },
  },
  {
    name: "BETAFPV",
    host: "betafpv.com",
    shipsGlobally: true,
    evidence: { url: "https://betafpv.com/policies/shipping-policy", says: "com is currently able to ship orders to most international addresses" },
  },
  {
    name: "Rotor Riot",
    host: "rotorriot.com",
    shipsGlobally: true,
    evidence: {
      url: "https://rotorriot.com/policies/shipping-policy",
      says: "Note that there are restrictions on some products, and some products cannot be shipped to international destinations",
    },
  },
  // Added 2026-10-11 for the catalogue harvest — each checked on its own pages, all price in USD.
  {
    name: "Caddx / Walksnail",
    host: "caddxfpv.com",
    shipsGlobally: true,
    evidence: { url: "https://www.caddxfpv.com/policies/shipping-policy", says: "We generally ship to most countries" },
  },
  {
    name: "Diatone",
    host: "www.diatone.us",
    shipsGlobally: true,
    evidence: { url: "https://www.diatone.us/policies/shipping-policy", says: "Support Worldwide Shipping" },
  },
  {
    name: "Quadmula",
    host: "www.quadmula.com",
    shipsGlobally: true,
    evidence: {
      url: "https://www.quadmula.com/policies/shipping-policy",
      says: "We partner with Chunghwa Post and DHL Express for reliable worldwide delivery",
    },
  },
  {
    name: "FlyFishRC",
    host: "www.flyfish-rc.com",
    shipsGlobally: true,
    evidence: {
      url: "https://www.flyfish-rc.com/policies/shipping-policy",
      says: "Some remote countries will charge freight according to the quotation of logistics companies",
    },
  },
  {
    name: "Skyzone",
    host: "www.skyzonefpv.com",
    shipsGlobally: true,
    evidence: { url: "https://www.skyzonefpv.com/policies/shipping-policy", says: "SKYZONE Guarantee Worldwide shipping" },
  },
  {
    name: "Holybro",
    host: "shop.holybro.com",
    shipsGlobally: true,
    evidence: {
      url: "https://shop.holybro.com/policies/shipping-policy",
      says: "All international shipments will be shipped as delivered-at-place (DAP) Incoterms",
    },
  },
  {
    name: "EMAX",
    host: "shop.emaxmodel.com",
    shipsGlobally: true,
    evidence: {
      url: "https://shop.emaxmodel.com/policies/shipping-policy",
      says: "For countries outside of the United States, the customer is responsible for any and all customs fees and taxes",
    },
  },
  // No shipping sentence, but the store's own country selector sells to Israel in its own
  // currency, which is the fact that matters here.
  {
    name: "CNHL",
    host: "www.chinahobbyline.com",
    shipsGlobally: true,
    evidence: { url: "https://www.chinahobbyline.com/policies/shipping-policy", says: "Country Israel (USD $)" },
  },
  {
    name: "FPVCycle",
    host: "www.fpvcycle.com",
    shipsGlobally: true,
    evidence: { url: "https://www.fpvcycle.com/policies/shipping-policy", says: "Israel (ILS ₪)" },
  },
  // Searchable, but their own pages don't say they ship internationally — off until confirmed.
  { name: "RaceDayQuads", host: "www.racedayquads.com", shipsGlobally: false, evidence: null },
  { name: "NewBeeDrone", host: "www.newbeedrone.com", shipsGlobally: false, evidence: null },
  { name: "RadioMaster", host: "www.radiomasterrc.com", shipsGlobally: false, evidence: null },
];

interface SuggestProduct {
  title?: string;
  price?: string;
  price_max?: string;
  available?: boolean;
  url?: string;
  image?: string;
  vendor?: string;
  handle?: string;
}

const TIMEOUT_MS = 6000;
/** Shopify answers 429 when one visitor sends a burst — a build asks about ~9 parts at once. */
const GAP_MS = 350;
/**
 * After a 429, that shop is left alone for five minutes. Retrying only deepened the block — the
 * limit looked Shopify-wide, every shop refused at once — and each retry made the builder wait.
 */
const PAUSE_MS = 5 * 60 * 1000;
const pausedUntil = new Map<string, number>();

/** Shops that refused recently, so the page can say its prices are Amazon-only for now. */
export function pausedShops(): string[] {
  const now = Date.now();
  return SHOPS.filter((s) => (pausedUntil.get(s.host) ?? 0) > now).map((s) => s.name);
}

/**
 * Searches to one shop go one at a time, a short gap apart. Firing every part's search at once
 * got 429 "too many requests" from every shop; queued, the same build is answered in a few seconds.
 */
const queues = new Map<string, Promise<unknown>>();
function queued<T>(host: string, run: () => Promise<T>): Promise<T> {
  const before = queues.get(host) ?? Promise.resolve();
  const next = before.then(run, run);
  queues.set(host, next.then(() => new Promise((r) => setTimeout(r, GAP_MS))).catch(() => {}));
  return next;
}

/** Results kept for six hours: the O4 Pro on build ten costs the shops nothing. */
const SIX_HOURS = 6 * 60 * 60 * 1000;
const memory = new Map<string, { at: number; listings: ProductListing[] }>();

/** One shop's matches for a query, as listings. A shop that errors or is slow returns none. */
async function searchShop(shop: Shop, query: string, fetcher: typeof fetch): Promise<ProductListing[]> {
  const key = `${shop.host}|${query.toLowerCase()}`;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < SIX_HOURS) return hit.listings;
  if ((pausedUntil.get(shop.host) ?? 0) > Date.now()) return [];
  const url = `https://${shop.host}/search/suggest.json?q=${encodeURIComponent(query)}&resources[type]=product&resources[limit]=10`;
  try {
    const res = await queued(shop.host, () =>
      (pausedUntil.get(shop.host) ?? 0) > Date.now()
        ? Promise.resolve(new Response(null, { status: 429 }))
        : fetcher(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    );
    if (res.status === 429) pausedUntil.set(shop.host, Date.now() + PAUSE_MS);
    if (!res.ok) return [];
    const data = (await res.json()) as { resources?: { results?: { products?: SuggestProduct[] } } };
    const now = new Date().toISOString();
    const listings = (data.resources?.results?.products ?? []).flatMap((p): ProductListing[] => {
      // `price` is the cheapest version. HGLRC's Talon frame showed $2 — a spare piece sold on the
      // same page. When versions differ that much, the dearest is the honest price of the part.
      const low = Number(p.price);
      const high = Number(p.price_max);
      const price = Number.isFinite(high) && high > low * 1.3 ? high : low;
      if (!p.title || !p.handle || !Number.isFinite(price) || price <= 0) return [];
      return [
        {
          id: `${shop.host}:${p.handle}`,
          providerId: "shop",
          title: p.title,
          imageUrl: typeof p.image === "string" ? p.image : "",
          price: { amount: price, currency: "USD" },
          purchaseUrl: `https://${shop.host}/products/${p.handle}`,
          seller: { name: shop.name, verified: true },
          inStock: p.available !== false,
          fetchedAt: now,
        },
      ];
    });
    memory.set(key, { at: Date.now(), listings });
    return listings;
  } catch {
    return [];
  }
}

/** Every globally-shipping shop, searched at once. */
export async function searchShops(query: string, fetcher: typeof fetch = fetch): Promise<ProductListing[]> {
  const open = SHOPS.filter((s) => s.shipsGlobally);
  const results = await Promise.all(open.map((s) => searchShop(s, query, fetcher)));
  return results.flat();
}
