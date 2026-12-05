/**
 * The shop's listed parts: every in-stock part the storefront shops sell that the verified catalogue
 * doesn't already carry. These are sold as listed — not checked for builds — so the step-by-step
 * builder never offers them; the shop marks them so.
 *
 *   npm run shop:listings           → writes src/data/shopListings.json
 *   npm run shop:listings -- --dry  → prints the report only
 *
 * Balanced on purpose (the user's call, 2026-10-18): the shop grows in the parts a pilot needs to
 * choose between — goggles, cameras, video transmitters, air units, receivers, flight controllers —
 * while motors and frames are capped so they don't swamp it, and no more props, radios or batteries
 * are added (there are plenty already; radios stay the three of the lineup).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOGUED_PARTS } from "../../src/lib/compat/catalog";
import type { ContractCategory } from "../../src/lib/compat/contracts";
import { classify, type ShopProduct } from "../../src/lib/harvest/classify";
import { readPrebuilt } from "../../src/lib/prebuilt/read";
import { storeShop, type StoreShop } from "../../src/lib/shop/stores";
import type { ShopListing } from "../../src/lib/shop/types";

const CACHE = join(__dirname, "..", "..", ".cache", "harvest");
const OUT = join(__dirname, "..", "..", "src", "data", "shopListings.json");
const DRY = process.argv.includes("--dry");

/** How many listed parts each category may add on top of the verified ones. Absent = no limit. */
const ADD_AT_MOST: Partial<Record<ContractCategory, number>> = {
  frame: 110,
  motor: 105,
  props: 0,
  radio: 0,
  battery: 0,
};

/**
 * Never listed, whatever category the title reads as: pieces and accessories ("Stack Spacer Nut",
 * "Camera Cage 2-Pack", "Goggles Frame"), anything sold faulty, other hobbies ("FPV Jet"), and drones
 * sold incomplete ("DollyFly25 Without O3 Air Unit … CineWhoop") — none is the part its category says.
 */
const JUNK =
  /\b(nuts?|spacers?|standoffs?|screws?|bolts?|cages?|extension board|parts?|accessor(?:y|ies)|spares?|defective|b-?stock|open box|refurbished|pre-?owned|mounts?|holders?|covers?|cases?|straps?|cables?|pigtails?|protectors?|face ?plates?|foam|fans?|lens(?:es)?|stickers?|damping|balls?|side plates?|plates?|braces?|brackets?|shrink|tubes?|filters?|pods?|grommets?|tapes?|pads?|gaskets?|shells?|housings?|bumpers?|guards?|tools?|wrench|adapters?|chargers?|jet|plane|airplane|wing|glider|helicopter|rc car|boat|cinewhoop|quadcopter|bnf|rtf)\b|without (?:o3|o4|air unit|vtx)/i;

/** Per category, things that read as it but aren't: a goggle's video receiver is not a radio receiver. */
const NOT_THIS: Partial<Record<ContractCategory, RegExp>> = {
  rx: /\b(steadyview|vrx|video receiver|rapidfire|fusion|5\.8 ?g(?:hz)? receiver|diversity module|mushroom|receiver antennas?)\b|\bantennas?\s*$/i,
  goggles: /\b(frame|module|antenna|battery|strap|receiver|dvr)\b/i,
};

const bare = (host: string) => host.replace(/^www\./, "");
const cleanTitle = (title: string) => title.replace(/\s+-\s+(choose|select|pick)\b.*$/i, "").replace(/^[★☆\s]+/, "").trim();

/** Products the verified catalogue already sells (as "<host>:<handle>"), so none is listed twice. */
function verifiedProducts(): Set<string> {
  const keys = new Set<string>();
  for (const part of CATALOGUED_PARTS) {
    for (const l of [part.listing, ...(part.alsoAt ?? [])]) {
      if (!l) continue;
      if (l.providerId === "shop") {
        const [host, handle] = l.id.split(":");
        keys.add(`${bare(host)}:${handle}`);
      }
      const m = l.purchaseUrl.match(/^https?:\/\/([^/]+)\/products\/([^/?#]+)/);
      if (m) keys.add(`${bare(m[1])}:${m[2]}`);
    }
  }
  return keys;
}

function listingOf(p: ShopProduct, shop: StoreShop, category: ContractCategory): ShopListing | null {
  const inStock = p.variants.filter((v) => v.available && Number(v.price) > 0);
  if (inStock.length === 0) return null;
  const image = p.images[0]?.src ?? null;
  const shopifyImage = image && /cdn\.shopify\.com|\/cdn\/shop\//.test(image);
  return {
    id: `${shop.host}:${p.handle}`,
    category,
    name: cleanTitle(p.title),
    brand: p.vendor?.trim() || shop.name,
    shop: shop.name,
    host: shop.host,
    platform: shop.platform,
    currency: shop.currency,
    url: p.url ?? `https://${shop.host}/products/${p.handle}`,
    image: image ? (shopifyImage ? `${image}${image.includes("?") ? "&" : "?"}width=480` : image) : null,
    priceCents: Math.round(Math.min(...inStock.map((v) => Number(v.price))) * 100),
  };
}

/** Takes up to `n`, one shop at a time in turn, so a capped category isn't all one shop's range. */
function roundRobin(listings: ShopListing[], n: number): ShopListing[] {
  const byShop = new Map<string, ShopListing[]>();
  for (const l of listings) byShop.set(l.shop, [...(byShop.get(l.shop) ?? []), l]);
  const queues = [...byShop.values()];
  const out: ShopListing[] = [];
  while (out.length < n && queues.some((q) => q.length)) {
    for (const q of queues) {
      const next = q.shift();
      if (next && out.length < n) out.push(next);
    }
  }
  return out;
}

function main() {
  if (!existsSync(CACHE)) throw new Error(`No downloaded catalogues in ${CACHE} — run npm run harvest:fetch first.`);
  const verified = verifiedProducts();
  const candidates = new Map<ContractCategory, ShopListing[]>();
  const seen = new Set<string>();
  let alreadyVerified = 0;

  for (const file of readdirSync(CACHE).filter((f) => f.endsWith(".json") && !f.startsWith("_"))) {
    const { host, products } = JSON.parse(readFileSync(join(CACHE, file), "utf8")) as { host: string; products: ShopProduct[] };
    const shop = storeShop(host);
    if (!shop) continue;
    for (const p of products) {
      if (readPrebuilt(p, shop).drone) continue; // a whole drone — the pre-built library has it
      const c = classify(p);
      if (!c.category) continue;
      if (verified.has(`${bare(host)}:${p.handle}`)) {
        alreadyVerified++;
        continue;
      }
      if (JUNK.test(p.title) || NOT_THIS[c.category]?.test(p.title)) continue;
      const listing = listingOf(p, shop, c.category);
      if (!listing) continue;
      // The same product name twice at one shop (a colour listed as its own product) is one listing.
      const key = `${shop.name}|${listing.name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.set(c.category, [...(candidates.get(c.category) ?? []), listing]);
    }
  }

  const listings: ShopListing[] = [];
  console.log("category        found  listed");
  for (const [category, found] of [...candidates].sort(([a], [b]) => a.localeCompare(b))) {
    const cap = ADD_AT_MOST[category];
    const kept = cap === undefined ? found : roundRobin(found, cap);
    listings.push(...kept);
    console.log(`${category.padEnd(14)} ${String(found.length).padStart(6)} ${String(kept.length).padStart(7)}`);
  }
  console.log(`listed parts: ${listings.length} (already in the verified catalogue: ${alreadyVerified})`);

  if (DRY) return;
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        _about:
          "Generated by `npm run shop:listings` from the storefront shops' catalogues — do not edit by hand. Parts sold as listed, not checked for builds.",
        generatedAt: new Date().toISOString(),
        listings,
      },
      null,
      1
    ) + "\n"
  );
  console.log(`Wrote ${OUT}`);
}

main();
