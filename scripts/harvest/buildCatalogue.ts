/**
 * Step 2 of the catalogue harvest: every downloaded shop product → spec sheets the app can offer.
 *
 *   npm run harvest:build             → writes src/data/harvestedParts.json + .cache/harvest/_report.json
 *   npm run harvest:build -- --dry    → report only
 *
 * For each product: classify it (classify.ts), split it into the versions that differ in a fact
 * (a 1950KV and a 2450KV motor are two parts; a black and a red frame are one), read every
 * interface fact from a line of its page (extract.ts), and keep it only if NOTHING is missing.
 * Each kept sheet carries its page URL and the exact lines its facts came from.
 *
 * Then: a part sold out everywhere is left out (there is nothing to buy); the same product at two
 * shops becomes one part with the other shop under "also at"; and a product the hand-verified
 * catalogue already has stays the verified part, gaining these shops as places to buy it.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHOPS } from "../../src/lib/describe/shops";
import { classify, type ShopProduct } from "../../src/lib/harvest/classify";
import { extract, pageContext, versionFacts, type Extraction, type PageContext, type VersionFacts } from "../../src/lib/harvest/extract";
import { kvValues } from "../../src/lib/harvest/parse";
import { htmlToLines } from "../../src/lib/harvest/text";
import { brandAndModel, nameTokens, sameName } from "../../src/lib/harvest/identity";
import type { AnySheet, ContractCategory, HolePattern } from "../../src/lib/compat/contracts";
import type { ProductListing } from "../../src/types/product";
import { VERIFIED_SPECS } from "../../src/data/verifiedParts";

const CACHE = join(__dirname, "..", "..", ".cache", "harvest");
const OUT = join(__dirname, "..", "..", "src", "data", "harvestedParts.json");
const DRY = process.argv.includes("--dry");

type Variant = ShopProduct["variants"][number];

interface Built {
  shop: string;
  host: string;
  product: ShopProduct;
  version: VersionFacts;
  variants: Variant[];
  extraction: Extraction;
}

/**
 * A version of a stack's page that is only half of it: "FC", "FC Module Only", "…MINI V1 FC
 * (Compatible with Nblade)", "…8bit MINI ESC". HGLRC sells the H743 8S Mini as an FC version and
 * an ESC version — the cheapest, the flight controller alone, was being linked as the whole stack.
 * "MPU6000 / V1 with BLHeli-S ESC" names an AIO board's ESC firmware: that is the whole board.
 */
function halfAStack(label: string): boolean {
  const n = label.toLowerCase().replace(/[(（][^)）]*[)）]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return false;
  if (/\b(fc|esc|flight controller)\s*(module\s*)?only\b/.test(n)) return true;
  if (/\+|&|\band\b|stack|combo|\bset\b|aio|all[- ]in[- ]one|\bwith\b/.test(n)) return false;
  return /(^|\s)(fc|esc|flight controller)$/.test(n);
}

/**
 * Words that name a spare or an add-on when they are an option on a part's own page: BetaFPV sells
 * the Pavo Pico frame and its "Whoop Duct" from one page, Caddx the Avatar GT Kit and its "Cooling
 * Fan", the Goggles X and their "Small Foam". The cheapest option is the one linked, so the frame
 * was listed at the duct's $3.49 and the air unit at the fan's $7.99.
 */
const SPARE_OPTION =
  /\b(plates?|ducts?|brackets?|mounts?|gaskets?|straps?|cable ties?|ties?|fans?|nd ?\d+|foams?|face ?pads?|covers?|stands?|rings?|gps|leds?|pcb|hardware|accessor(?:y|ies)|screws?|scews|canop(?:y|ies)|hoods?|guards?|protect\w*|pads?|mats?|cases?|shells?|seats?|wheels?|lens(?:es)?|mirror|screen|heat ?sinks?|damp\w*|absorbers?|landing gear|floats?|buckles?|columns?|standoffs?|print\w*|parts?|boards?|modules?|cables?|antennas?|tpu|base|compartment|shark fin|bars?|splint|camera only|without carbon fiber|props?|porps|propellers?)\b/;

/**
 * Is this option a spare or add-on rather than the part? Only when it is named like one AND costs
 * under half of the page's dearest option: "Yellow TPU" on a frame kit at the kit's own price is
 * the kit, and "With HD VTX Bracket" is the frame with its bracket.
 */
function spareOption(label: string, price: number, top: number, category: ContractCategory): boolean {
  if (!label || !(price > 0) || price >= top * 0.5) return false;
  // A receiver's antenna, a pack of props, a battery's lead: versions of the part, not spares.
  if (category === "rx" || category === "props" || category === "battery" || category === "motor") return false;
  return SPARE_OPTION.test(label.toLowerCase());
}

/**
 * An option on an air unit's page that is only its camera or only its transmitter: Caddx sells the
 * "GT KIT", the "GT VTX" and the camera from one page. With the fan gone, the VTX alone was next
 * cheapest, and an air unit is the camera AND the transmitter.
 */
function halfAKit(label: string): boolean {
  const n = label.toLowerCase();
  if (/\bkit\b|air unit/.test(n)) return false;
  const vtx = /\bvtx\b/.test(n);
  const camera = /\b(camera|cam)\b/.test(n);
  // "Camera V2 With Gyroflow" on a kit's page names which camera the kit comes with: still the kit.
  return (vtx && !camera) || (/\bboard\b/.test(n) && !vtx) || (camera && /\bonly\b/.test(n));
}

/** The versions of a product that differ in a fact; versions differing only in colour are one. */
function versionsOf(p: ShopProduct, category: ContractCategory): Array<{ facts: VersionFacts; variants: Variant[] }> {
  const groups = new Map<string, { facts: VersionFacts; variants: Variant[] }>();
  const top = Math.max(0, ...p.variants.map((v) => Number(v.price) || 0));
  for (const v of p.variants) {
    const label = v.title === "Default Title" ? "" : v.title;
    const f = versionFacts(label);
    if (f.notThePart) continue;
    if (spareOption(label, Number(v.price), top, category)) continue;
    if (category === "vtx_cam_combo" && halfAKit(label)) continue;
    if (category === "aio_fc_esc" && halfAStack(label)) continue;
    const key = JSON.stringify([f.kv, f.cells, f.mah, f.connector, f.links, f.video, f.setOf, f.bundle, f.unnamedDigital]);
    const g = groups.get(key);
    if (g) g.variants.push(v);
    else groups.set(key, { facts: f, variants: [v] });
  }
  return [...groups.values()];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/**
 * The listing to buy one version: its cheapest variant in stock, linked to that exact variant. A
 * version sold out in every colour keeps its cheapest variant, marked out of stock — the part stays
 * catalogued, and is offered again the day a refresh finds it back in stock.
 */
function listingFor(b: Built): ProductListing | null {
  const priced = b.variants.filter((v) => Number(v.price) > 0);
  if (priced.length === 0) return null;
  const inStock = priced.filter((v) => v.available);
  const pool = inStock.length ? inStock : priced;
  const v = pool.reduce((a, x) => (Number(x.price) < Number(a.price) ? x : a));
  const base = b.product.title.replace(/\s+-\s+(choose|select|pick)\b.*$/i, "").trim();
  const label = v.title === "Default Title" ? "" : ` (${v.title})`;
  let price = Number(v.price);
  let title = `${base}${label}`;
  // A quad needs four motors. Sold singly (or in pairs), the listing is the price of four.
  if (b.extraction.category === "motor") {
    const per = b.extraction.draft.setOf as number;
    if (per === 1 || per === 2) {
      price = Math.round(price * (4 / per) * 100) / 100;
      title = `${title} — set of 4 (buy qty ${4 / per} on ${b.shop})`;
    }
  }
  return {
    id: `${b.host}:${b.product.handle}:${v.id}`,
    providerId: "shop",
    title,
    imageUrl: b.product.images?.[0]?.src ?? "",
    price: { amount: price, currency: "USD" },
    purchaseUrl: `https://${b.host}/products/${b.product.handle}?variant=${v.id}`,
    seller: { name: b.shop, verified: true },
    inStock: inStock.length > 0,
    fetchedAt: new Date().toISOString(),
  };
}

/** In stock first, then cheapest. */
const byBuyable = (a: ProductListing, b: ProductListing) => Number(b.inStock) - Number(a.inStock) || a.price.amount - b.price.amount;

function sheetFor(b: Built): AnySheet | null {
  const listing = listingFor(b);
  if (!listing) return null;
  const { category, draft, facts, assumed } = b.extraction;
  const sheetDraft: Record<string, unknown> = { ...draft };
  if (category === "motor") {
    const per = draft.setOf as number;
    if (![1, 2, 4].includes(per)) return null;
    sheetDraft.setOf = 4;
  }
  const { brand, model } = brandAndModel(b.product.title, b.product.vendor, b.host);
  const versionLabel = b.version.label && !/default title/i.test(b.version.label) ? b.version.label : "";
  // Each fact's quote, under the page it is on — its own page, or another shop's page of the same product.
  const own = `https://${b.host}/products/${b.product.handle}`;
  const byPage = new Map<string, Set<string>>();
  for (const f of Object.values(facts)) {
    const url = f.url ?? own;
    if (!byPage.has(url)) byPage.set(url, new Set());
    byPage.get(url)!.add(f.quote);
  }
  const sources = [...byPage.entries()].map(([url, says]) => ({ url, says: [...says] }));
  return {
    category,
    // The shop's own product (and variant) number keeps two long, similar names apart.
    id: `h-${slug(b.host.replace(/^www\.|^shop\./, "").split(".")[0])}-${slug(b.product.handle).slice(0, 48)}-${b.product.id.toString(36)}${versionLabel && b.variants.length < b.product.variants.length ? `-${b.variants[0].id.toString(36)}` : ""}`,
    brand,
    model: versionLabel && b.variants.length < b.product.variants.length ? `${model} (${versionLabel})` : model,
    ...sheetDraft,
    sources,
    listing,
    origin: { shop: b.shop, assumed },
  } as AnySheet;
}

// ── The same product at another shop ────────────────────────────────────────────────────────

/** Facts one page of a product can lend another page of the same product. Never the pack size. */
const BORROWABLE = new Set([
  "kv", "stator", "mount", "shaft", "cells", "maxCurrentA", "diameterInch", "hub", "blades", "mah", "dischargeC", "connector",
  "escContinuousA", "widthMm", "mounts", "link", "links", "cameraWidthMm", "motorMount", "stackMount", "maxPropInch", "frameClass",
]);
/** Which of a page's notes about standards belong to a lent fact. */
const ASSUMED_FOR: Record<string, RegExp> = { mount: /^Motor mount/, motorMount: /^Motor mount/, shaft: /^Shaft/, stackMount: /^Stack mount/, frameClass: /^Class/ };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A shop's page often leaves out a fact another shop's page of the very same product states —
 * Pyrodrone's page for a BETAFPV motor gives no current; BETAFPV's own page does. When two pages
 * are one product (same maker, same name, and every fact both state is equal), a fact one is
 * missing is taken from the other, quoted from and credited to that page.
 */
function borrowAcrossShops(built: Built[]): number {
  const groups = new Map<string, Array<{ b: Built; who: { brand: string; model: string } }>>();
  for (const b of built) {
    const who = brandAndModel(b.product.title, b.product.vendor, b.host);
    const key = `${b.extraction.category}|${who.brand.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), { b, who }]);
  }
  let lent = 0;
  for (const members of groups.values()) {
    for (const x of members) {
      const ex = x.b.extraction;
      const want = ex.missing.filter((m) => BORROWABLE.has(m));
      if (want.length === 0) continue;
      const twins = members.filter((y) => {
        if (y === x || y.b.host === x.b.host || !sameName(x.who, y.who)) return false;
        const d = y.b.extraction.draft;
        // Every fact both pages state must be equal — two KVs of one motor line are two products.
        return Object.keys(ex.draft).every((k) => k === "setOf" || ex.draft[k] === undefined || d[k] === undefined || same(ex.draft[k], d[k]));
      });
      for (const field of want) {
        const donor = twins.find((y) => y.b.extraction.facts[field] && !y.b.extraction.missing.includes(field));
        if (!donor) continue;
        const f = donor.b.extraction.facts[field];
        ex.facts[field] = { ...f, url: f.url ?? `https://${donor.b.host}/products/${donor.b.product.handle}` };
        ex.draft[field] = donor.b.extraction.draft[field];
        ex.missing = ex.missing.filter((m) => m !== field);
        const note = ASSUMED_FOR[field];
        if (note) ex.assumed.push(...donor.b.extraction.assumed.filter((a) => note.test(a)));
        lent++;
      }
    }
  }
  return lent;
}

// ── The maker's own page ────────────────────────────────────────────────────────────────────

const MAKER_INDEX = join(CACHE, "makers", "_index.json");

/** A maker's product page as lines: the product's own content, from its title to the related products. */
function makerContext(html: string, url: string, product: ShopProduct): PageContext {
  const start = html.search(/<h1[\s>]/i);
  const rest = start >= 0 ? html.slice(start) : html;
  const end = rest.search(/related products|you may also like|<footer|id="footer"|class="footer/i);
  const main = end > 0 ? rest.slice(0, end) : rest;
  const title = (main.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
  return { product, url, title: htmlToLines(title).join(" ") || product.title, lines: htmlToLines(main).slice(1) };
}

/**
 * The part of a maker's page about one KV, when the page covers several ("SPEEDX2 1404 3000KV Motor"
 * … "SPEEDX2 1404 4600KV Motor"): from that KV's heading to the next KV's. Null when the page names
 * several KVs and no heading for this one — its figures could belong to any of them.
 */
function sectionFor(ctx: PageContext, kv: number): PageContext | null {
  const kvs = new Set(ctx.lines.flatMap((l) => kvValues(l)));
  if (kvs.size <= 1) return kvs.size === 0 || kvs.has(kv) ? ctx : null;
  const heads = ctx.lines.map((l, i) => ({ i, k: l.length <= 90 ? kvValues(l) : [] })).filter((h) => h.k.length === 1);
  const at = heads.findIndex((h) => h.k[0] === kv);
  if (at < 0) return null;
  const next = heads.slice(at + 1).find((h) => h.k[0] !== kv);
  return { ...ctx, title: ctx.lines[heads[at].i], lines: ctx.lines.slice(heads[at].i, next ? next.i : undefined) };
}

/** Facts a product's shop page leaves out, read from its maker's page (fetchMakerPages.ts). */
function lendFromMakers(built: Built[]): number {
  if (!existsSync(MAKER_INDEX)) return 0;
  const index = JSON.parse(readFileSync(MAKER_INDEX, "utf8")) as Record<string, string>;
  const pages = new Map<string, string>();
  let lent = 0;
  for (const b of built) {
    const ex = b.extraction;
    const want = ex.missing.filter((m) => BORROWABLE.has(m));
    const entry = index[b.product.title];
    if (want.length === 0 || !entry) continue;
    const [url, file] = entry.split("|");
    if (!pages.has(file)) pages.set(file, existsSync(file) ? readFileSync(file, "utf8") : "");
    if (!pages.get(file)) continue;
    const whole = makerContext(pages.get(file)!, url, b.product);
    const kv = ex.category === "motor" ? (ex.draft.kv as number | undefined) : undefined;
    const ctx = kv ? sectionFor(whole, kv) : whole;
    if (!ctx) continue;
    const maker = extract(ex.category, ctx, b.version);
    // The maker's page must describe the same product: every fact both pages state, equal.
    if (!Object.keys(maker.draft).every((k) => k === "setOf" || maker.draft[k] === undefined || ex.draft[k] === undefined || same(maker.draft[k], ex.draft[k]))) continue;
    for (const field of want) {
      if (maker.missing.includes(field) || !maker.facts[field]) continue;
      ex.facts[field] = { ...maker.facts[field], url };
      ex.draft[field] = maker.draft[field];
      ex.missing = ex.missing.filter((m) => m !== field);
      const note = ASSUMED_FOR[field];
      if (note) ex.assumed.push(...maker.assumed.filter((a) => note.test(a)));
      lent++;
    }
  }
  return lent;
}

/** A board name as a frame page lists it ("Matrix 1S 3IN1/4IN1") against a catalogue board's model. */
function namesBoard(name: string, model: string): boolean {
  const filler = new Set(["flight", "controller", "controllers", "fc", "aio", "board", "brushless"]);
  const have = new Set(nameTokens(model).flatMap((t) => t.split("/")));
  const groups = nameTokens(name).filter((t) => !filler.has(t)).map((t) => t.split("/").filter(Boolean));
  return groups.length >= 2 && groups.every((g) => g.some((t) => have.has(t)));
}

/** The facts compatibility depends on, for telling two pages of one product apart. */
function factsKey(s: AnySheet): string {
  const { id, brand, model, sources, listing, origin, alsoAt, ...facts } = s as AnySheet & Record<string, unknown>;
  void id, brand, model, sources, listing, origin, alsoAt;
  return JSON.stringify(facts, Object.keys(facts).sort());
}

function main() {
  const files = readdirSync(CACHE).filter((f) => f.endsWith(".json") && !f.startsWith("_"));
  const built: Built[] = [];
  const skipped: Record<string, number> = {};
  for (const f of files) {
    const { host, products } = JSON.parse(readFileSync(join(CACHE, f), "utf8")) as { host: string; products: ShopProduct[] };
    const shop = SHOPS.find((s) => s.host.replace(/^www\./, "") === host.replace(/^www\./, ""));
    if (!shop?.shipsGlobally) continue;
    for (const product of products) {
      const c = classify(product);
      if (!c.category) {
        skipped[c.why] = (skipped[c.why] ?? 0) + 1;
        continue;
      }
      const ctx = pageContext(product, host);
      for (const g of versionsOf(product, c.category)) {
        built.push({ shop: shop.name, host, product, version: g.facts, variants: g.variants, extraction: extract(c.category, ctx, g.facts) });
      }
    }
  }

  const fromMakers = lendFromMakers(built);
  console.log(`facts taken from the maker's own page: ${fromMakers}`);
  const lent = borrowAcrossShops(built);
  console.log(`facts taken from another shop's page of the same product: ${lent}`);

  const byCat = new Map<ContractCategory, Built[]>();
  for (const b of built) byCat.set(b.extraction.category, [...(byCat.get(b.extraction.category) ?? []), b]);
  console.log("\nCATEGORY        candidates  complete   top missing facts");
  for (const [cat, list] of byCat) {
    const complete = list.filter((b) => b.extraction.missing.length === 0);
    const missing: Record<string, number> = {};
    for (const b of list) for (const m of b.extraction.missing) missing[m.split(" (")[0]] = (missing[m.split(" (")[0]] ?? 0) + 1;
    const top = Object.entries(missing).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}:${v}`).join("  ");
    console.log(`${cat.padEnd(16)}${String(list.length).padStart(10)}${String(complete.length).padStart(10)}   ${top}`);
  }
  console.log(`TOTAL complete: ${built.filter((b) => b.extraction.missing.length === 0).length}`);
  console.log("\nskipped:", Object.entries(skipped).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(" · "));

  writeFileSync(
    join(CACHE, "_report.json"),
    JSON.stringify(
      built.map((b) => ({
        shop: b.shop,
        host: b.host,
        vendor: b.product.vendor,
        inStock: b.variants.some((v) => v.available),
        title: b.product.title,
        version: b.version.label,
        category: b.extraction.category,
        missing: b.extraction.missing,
        assumed: b.extraction.assumed,
        draft: b.extraction.draft,
        facts: Object.fromEntries(Object.entries(b.extraction.facts).map(([k, v]) => [k, v.quote])),
      })),
      null,
      1
    )
  );

  // ── Complete readings → sheets ──
  const sheets: AnySheet[] = [];
  for (const b of built) {
    if (b.extraction.missing.length) continue;
    const s = sheetFor(b);
    if (s) sheets.push(s);
  }

  // ── A product the verified catalogue already has: it stays the verified part ──
  const extraOffers: Record<string, ProductListing[]> = {};
  const fresh = sheets.filter((s) => {
    const v = VERIFIED_SPECS.find((x) => x.category === s.category && sameName(x, s));
    if (!v) return true;
    (extraOffers[v.id] ??= []).push(s.listing!);
    return false;
  });

  // ── The same product at two shops: one part, the other shop "also at" ──
  const parts: AnySheet[] = [];
  let merged = 0;
  for (const s of fresh) {
    const twin = parts.find((p) => p.category === s.category && sameName(p, s) && factsKey(p) === factsKey(s));
    if (!twin) {
      parts.push({ ...s });
      continue;
    }
    merged++;
    const all = [twin.listing!, ...(twin.alsoAt ?? []), s.listing!].sort(byBuyable);
    // The page with fewer standard-based assumptions keeps the facts; the cheapest shop in stock is the offer.
    if ((s.origin?.assumed.length ?? 0) < (twin.origin?.assumed.length ?? 0)) Object.assign(twin, { ...s, listing: twin.listing, alsoAt: twin.alsoAt });
    twin.listing = all[0];
    twin.alsoAt = all.slice(1).filter((l, i, arr) => l.inStock && arr.findIndex((x) => x.seller.name === l.seller.name) === i && l.seller.name !== all[0].seller.name);
  }
  for (const id of Object.keys(extraOffers)) extraOffers[id] = extraOffers[id].filter((l) => l.inStock).sort(byBuyable);

  // ── Motors a frame's maker builds it with → the frame takes their mounts ──
  const motors = [...parts, ...VERIFIED_SPECS].filter((p) => p.category === "motor");
  let mountFromMotors = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const f = parts[i] as AnySheet & { namedMotorNames?: string[] };
    if (f.category !== "frame" || !f.namedMotorNames) continue;
    const named = motors.filter((m) => m.brand.toLowerCase() === f.brand.toLowerCase() && f.namedMotorNames!.some((n) => namesBoard(n, `${m.model} ${m.category === "motor" ? m.stator : ""}`)));
    delete f.namedMotorNames;
    const mounts = [...new Set(named.map((m) => (m.category === "motor" ? m.mount : null)).filter(Boolean))] as HolePattern[];
    if (f.motorMount.length === 0 && mounts.length) {
      f.motorMount = mounts;
      f.origin = { shop: f.origin?.shop ?? "", assumed: [...(f.origin?.assumed ?? []), `Motor mount ${mounts.join(" / ")}: the mount of the motors ${f.brand} names for this frame (${named.map((m) => m.model).join(", ")})`] };
      mountFromMotors++;
    }
    if (f.motorMount.length === 0) parts.splice(i, 1); // the frame page gives no mount and names no motor we know
  }
  console.log(`frames given the mount of the motors their maker names: ${mountFromMotors}`);

  // ── Boards a frame's maker builds it with → namedBoards, by catalogue id ──
  const boards = [...parts, ...VERIFIED_SPECS].filter((p) => p.category === "aio_fc_esc");
  let namedFrames = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const f = parts[i] as AnySheet & { namedBoardNames?: string[] };
    if (f.category !== "frame" || !f.namedBoardNames) continue;
    const ids = boards.filter((s) => s.brand.toLowerCase() === f.brand.toLowerCase() && f.namedBoardNames!.some((n) => namesBoard(n, s.model))).map((s) => s.id);
    delete f.namedBoardNames;
    if (ids.length) {
      f.namedBoards = ids;
      namedFrames++;
    } else if (f.stackMount.length === 0) parts.splice(i, 1); // names only boards the catalogue lacks: nothing known to fit
  }
  console.log(`frames whose maker names the boards they take: ${namedFrames}`);

  const count: Record<string, string> = {};
  for (const c of new Set(parts.map((p) => p.category))) {
    const all = parts.filter((p) => p.category === c);
    count[c] = `${all.filter((p) => p.listing!.inStock).length}/${all.length}`;
  }
  const buyable = parts.filter((p) => p.listing!.inStock).length;
  console.log(`\nsheets ${sheets.length} · already verified ${sheets.length - fresh.length} · merged across shops ${merged} → ${parts.length} parts, ${buyable} in stock now`);
  console.log("in stock / catalogued:", Object.entries(count).map(([k, v]) => `${k} ${v}`).join(" · "));
  if (DRY) return;

  writeFileSync(
    OUT,
    JSON.stringify({
      _about:
        "Spec sheets read from the product pages of FPV shops that ship globally, by `npm run harvest:build`. Every fact is a parser's reading of the quoted line; `origin.assumed` lists the facts that rest on an industry standard. Do not edit by hand — regenerate.",
      generatedAt: new Date().toISOString(),
      parts,
      extraOffers,
    })
  );
  console.log(`wrote ${OUT}`);
}

main();
