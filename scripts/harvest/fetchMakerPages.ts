/**
 * Step 3 of the catalogue harvest: the MAKER's page for shop products whose shop page left a fact out.
 *
 *   npm run harvest:makers            → every brand in MAKERS
 *   npm run harvest:makers -- GEPRC
 *
 * A shop's page for a GEPRC motor often gives no current; GEPRC's own page gives it per KV. This
 * finds each such product on its maker's site (the maker's own search, then the closest product
 * name), and saves the page to .cache/harvest/makers/ with an index. buildCatalogue.ts then reads
 * the maker's page with the same readers as the shop's, and lends only the missing facts — each
 * quoted from, and credited to, the maker's page.
 *
 * Only makers whose site answers a plain request are here; several (iFlight, Flywoo) refuse bots.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brandAndModel, nameTokens } from "../../src/lib/harvest/identity";

const DIR = join(__dirname, "..", "..", ".cache", "harvest");
const OUT = join(DIR, "makers");
const INDEX = join(OUT, "_index.json");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const GAP_MS = 1200;

interface Maker {
  brand: string;
  search: (q: string) => string;
  /** Product page links on a search results page. */
  links: RegExp;
}

const MAKERS: Maker[] = [
  { brand: "GEPRC", search: (q) => `https://geprc.com/?s=${encodeURIComponent(q)}&post_type=product`, links: /href="(https:\/\/geprc\.com\/product\/[^"?#]+\/)"/g },
];

interface ReportRow {
  host: string;
  vendor: string;
  inStock: boolean;
  title: string;
  category: string;
  missing: string[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string | null> {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    if (r?.ok) return r.text();
    if (r && r.status === 404) return null;
    await sleep(5000 * (i + 1));
  }
  return null;
}

/** How alike two product names are: the share of the shop name's words found in the maker's link. */
function closeness(shopName: string, link: string): number {
  const want = new Set(nameTokens(shopName));
  const have = new Set(nameTokens(decodeURIComponent(link.split("/").filter(Boolean).pop() ?? "").replace(/-/g, " ")));
  if (want.size === 0) return 0;
  let both = 0;
  for (const w of want) if (have.has(w) || [...have].some((h) => h.replace(/\./g, "") === w.replace(/\./g, ""))) both++;
  return both / want.size;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const index: Record<string, string> = existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, "utf8")) : {};
  const report = JSON.parse(readFileSync(join(DIR, "_report.json"), "utf8")) as ReportRow[];
  const wanted = process.argv.slice(2);
  for (const maker of MAKERS.filter((m) => wanted.length === 0 || wanted.includes(m.brand))) {
    const rows = report.filter((r) => r.inStock && r.missing.length > 0 && brandAndModel(r.title, r.vendor, r.host).brand === maker.brand);
    const titles = [...new Set(rows.map((r) => r.title))];
    console.log(`${maker.brand}: ${titles.length} products with a fact missing`);
    let found = 0;
    for (const title of titles) {
      if (index[title] !== undefined) {
        if (index[title]) found++;
        continue;
      }
      const { model } = brandAndModel(title, "", "");
      // The maker's search wants the name, not the sales words: series, size and KV.
      const q = nameTokens(model).filter((t) => /\d/.test(t) || t.length > 3).slice(0, 4).join(" ");
      const page = await get(maker.search(q));
      await sleep(GAP_MS);
      const links = page ? [...new Set([...page.matchAll(maker.links)].map((m) => m[1]))] : [];
      const best = links.map((l) => ({ l, c: closeness(model, l) })).sort((a, b) => b.c - a.c)[0];
      if (!best || best.c < 0.6) {
        index[title] = "";
        continue;
      }
      const file = join(OUT, `${maker.brand}-${best.l.split("/").filter(Boolean).pop()}.html`);
      if (!existsSync(file)) {
        const html = await get(best.l);
        await sleep(GAP_MS);
        if (!html) {
          index[title] = "";
          continue;
        }
        writeFileSync(file, html);
      }
      index[title] = `${best.l}|${file}`;
      found++;
      writeFileSync(INDEX, JSON.stringify(index, null, 1));
    }
    console.log(`  found on ${maker.brand}'s own site: ${found}`);
    writeFileSync(INDEX, JSON.stringify(index, null, 1));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
