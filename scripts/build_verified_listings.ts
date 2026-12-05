/**
 * Attaches a real Amazon listing to every verified spec sheet.
 *
 * The spec sheets in src/data/verifiedParts.ts are hand-checked facts; the listings are prices and
 * links that go stale. Keeping them apart means re-pricing never touches a verified fact, and a
 * verified fact never depends on a price. This copies each sheet's listing out of the saved
 * Rainforest pool (and from listings read directly off amazon.com) into
 * src/data/verifiedListings.json, which the app imports directly.
 *
 * Usage: npm run catalog:verified-listings
 */
import fs from "fs";
import path from "path";

import type { ProductListing } from "../src/types/product";
import { VERIFIED_SPECS } from "../src/data/verifiedParts";
import { buildAmazonAffiliateUrl, cachedSearchProducts, type AmazonProduct } from "../src/lib/amazonApi";
import { toListing } from "../src/lib/products/providers/amazonProvider";
import captures from "../src/data/amazonCaptures.json";

/**
 * Listings read straight off amazon.com (src/data/amazonCaptures.json) for parts the Rainforest
 * pool never returned. They are read later than the pool, so where both have an ASIN the capture
 * wins. The link is rebuilt from the ASIN so the affiliate tag is applied the same way.
 */
function capturedProducts(): AmazonProduct[] {
  return captures.products.map((p) => ({ ...p, affiliateUrl: buildAmazonAffiliateUrl(p.asin) }));
}

function main() {
  const byAsin = new Map<string, ProductListing>();
  for (const product of [...cachedSearchProducts({ includeExpired: true }), ...capturedProducts()]) {
    const listing = toListing(product);
    if (listing) byAsin.set(product.asin, listing);
  }

  const out: Record<string, ProductListing> = {};
  const missing: string[] = [];
  for (const spec of VERIFIED_SPECS) {
    if (!spec.asin) continue;
    const listing = byAsin.get(spec.asin);
    if (listing) out[spec.asin] = listing;
    else missing.push(`${spec.id} (${spec.asin})`);
  }

  const file = path.join(process.cwd(), "src", "data", "verifiedListings.json");
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  console.log(`${Object.keys(out).length} of ${VERIFIED_SPECS.length} verified parts have a listing`);
  if (missing.length) {
    console.log("No saved listing (verified, but not buyable from here):");
    for (const m of missing) console.log(`  - ${m}`);
  }
}

main();
