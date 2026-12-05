/**
 * Downloads the whole public product catalogue of every FPV shop that ships globally, into
 * .cache/harvest/<host>.json (gitignored). Step 1 of the catalogue harvest:
 *
 *   npm run harvest:fetch            → every storefront shop (src/lib/shop/stores.ts)
 *   npm run harvest:fetch -- pyrodrone.com betafpv.com
 *
 * Shopify stores publish `/products.json?limit=250&page=N` — title, vendor, type, tags, the full
 * description HTML (where the maker's spec table lives), variants with price and stock, photos.
 * No account, no API key. Pages are fetched one at a time per shop with a pause, since Shopify
 * throttles bursts per visitor; a 429 waits and retries the same page.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { STOREFRONT_SHOPS, type StoreShop } from "../../src/lib/shop/stores";
import type { ShopProduct } from "../../src/lib/harvest/classify";

const OUT_DIR = join(__dirname, "..", "..", ".cache", "harvest");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const PAGE_GAP_MS = 1500;
const MAX_PAGES = 60;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function page(host: string, n: number): Promise<unknown[]> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(`https://${host}/products.json?limit=250&page=${n}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    }).catch(() => null);
    if (r?.status === 200) return ((await r.json()) as { products: unknown[] }).products;
    const wait = r?.status === 429 ? 30000 * (attempt + 1) : 5000;
    console.log(`  ${host} page ${n}: ${r?.status ?? "network error"} — retrying in ${wait / 1000}s`);
    await sleep(wait);
  }
  throw new Error(`${host} page ${n} failed after 6 attempts`);
}

/** A WooCommerce Store API product (`/wp-json/wc/store/v1/products`) — public, no key. */
interface WooProduct {
  id: number;
  name: string;
  slug: string;
  permalink: string;
  description: string;
  prices: { price: string; currency_minor_unit: number };
  images: Array<{ src: string }>;
  categories: Array<{ name: string }>;
  tags: Array<{ name: string }>;
  is_in_stock: boolean;
  variations: Array<{ id: number; attributes: Array<{ name: string; value: string }> }>;
}

async function wooPage(host: string, n: number): Promise<WooProduct[]> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(`https://${host}/wp-json/wc/store/v1/products?per_page=100&page=${n}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    }).catch(() => null);
    if (r?.status === 200) return (await r.json()) as WooProduct[];
    if (r?.status === 400) return []; // past the last page
    const wait = r?.status === 429 ? 30000 * (attempt + 1) : 5000;
    console.log(`  ${host} page ${n}: ${r?.status ?? "network error"} — retrying in ${wait / 1000}s`);
    await sleep(wait);
  }
  throw new Error(`${host} page ${n} failed after 6 attempts`);
}

const decode = (s: string | null | undefined) =>
  (s ?? "").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c))).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'");

/**
 * A WooCommerce product in the shape the rest of the harvest reads (Shopify's). Its options — a
 * drone's "ELRS 2.4G" / "PNP" — become variants, so a version's facts are read the same way.
 * The Store API's list gives one price per product (the lowest), so every variant carries it.
 */
function fromWoo(p: WooProduct, shop: StoreShop): ShopProduct {
  const price = (Number(p.prices.price) / 10 ** p.prices.currency_minor_unit).toFixed(2);
  const variants = p.variations.length
    ? p.variations.map((v) => ({ id: v.id, title: v.attributes.map((a) => decode(a.value)).join(" / "), price, available: p.is_in_stock }))
    : [{ id: p.id, title: "Default Title", price, available: p.is_in_stock }];
  return {
    id: p.id,
    title: decode(p.name),
    handle: String(p.id),
    body_html: p.description,
    vendor: shop.name,
    product_type: p.categories.map((c) => decode(c.name)).join(", "),
    tags: p.tags.map((t) => decode(t.name)),
    variants,
    images: p.images.map((i) => ({ src: i.src })),
    url: p.permalink,
  };
}

async function harvest(shop: StoreShop) {
  const { host } = shop;
  const products: unknown[] = [];
  for (let n = 1; n <= MAX_PAGES; n++) {
    const batch = shop.platform === "woocommerce" ? (await wooPage(host, n)).map((p) => fromWoo(p, shop)) : await page(host, n);
    products.push(...batch);
    console.log(`  ${host} page ${n}: ${batch.length} (total ${products.length})`);
    if (batch.length < (shop.platform === "woocommerce" ? 100 : 250)) break;
    await sleep(PAGE_GAP_MS);
  }
  writeFileSync(
    join(OUT_DIR, `${host}.json`),
    JSON.stringify({ host, platform: shop.platform, currency: shop.currency, fetchedAt: new Date().toISOString(), products })
  );
  return products.length;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const wanted = process.argv.slice(2);
  const shops = STOREFRONT_SHOPS.filter((s) => wanted.length === 0 || wanted.includes(s.host));
  const counts = await Promise.all(shops.map(async (s) => [s.host, await harvest(s)] as const));
  for (const [host, n] of counts) console.log(`${host}: ${n} products`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
