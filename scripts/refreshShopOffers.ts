/**
 * Saves each verified catalogue part's prices at the shops that ship globally, into
 * src/data/shopOffers.json — so a build reads them instead of searching every shop for every
 * part, which is what got the shops to answer "429 too many requests".
 *
 *   npm run shops:refresh            parts not checked in the last 3 days
 *   npm run shops:refresh -- --all   every part
 *
 * Slow on purpose: one part every few seconds. When the shops ask it to slow down it stops,
 * keeps what it has, and says to run it again later — a refused search is never saved as
 * "not sold there".
 */
import fs from "fs";
import path from "path";
import { VERIFIED_PARTS } from "../src/lib/compat/catalog";
import { searchShopsFor } from "../src/lib/describe/findListing";
import { pausedShops, SHOPS } from "../src/lib/describe/shops";
import type { ProductListing } from "../src/types/product";

const FILE = path.join(process.cwd(), "src", "data", "shopOffers.json");
const GAP_MS = 4000;
const FRESH_MS = 3 * 24 * 60 * 60 * 1000;

interface Saved {
  _about: string;
  parts: Record<string, { checkedAt: string; listings: ProductListing[] }>;
}

(async () => {
  const saved = JSON.parse(fs.readFileSync(FILE, "utf8")) as Saved;
  const all = process.argv.includes("--all");
  const due = VERIFIED_PARTS.filter((p) => all || !saved.parts[p.id] || Date.now() - Date.parse(saved.parts[p.id].checkedAt) > FRESH_MS);
  const shopCount = SHOPS.filter((s) => s.shipsGlobally).length;
  console.log(`${due.length} of ${VERIFIED_PARTS.length} parts to check at ${shopCount} shops, one every ${GAP_MS / 1000}s.\n`);

  let done = 0;
  for (const p of due) {
    const listings = await searchShopsFor({ slot: p.category, brand: p.brand, model: p.model, verifiedId: p.id });
    const paused = pausedShops();
    if (paused.length > 0) {
      // A shop that refused was not searched: saving now would record "not sold there".
      console.log(`\nStopped: ${paused.join(", ")} asked to slow down. ${done} parts saved; run again in a while for the rest.`);
      break;
    }
    saved.parts[p.id] = { checkedAt: new Date().toISOString(), listings };
    fs.writeFileSync(FILE, `${JSON.stringify(saved, null, 2)}\n`);
    done++;
    const where = listings.map((l) => `${l.seller.name} $${l.price.amount}`).join(", ") || "not at these shops";
    console.log(`  ${p.brand} ${p.model}: ${where}`);
    await new Promise((r) => setTimeout(r, GAP_MS));
  }
  console.log(`\nSaved ${done} part${done === 1 ? "" : "s"} to src/data/shopOffers.json.`);
})();
