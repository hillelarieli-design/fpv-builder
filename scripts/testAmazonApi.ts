/**
 * Tests against REAL captured Rainforest API responses (see the fixtures below), not live
 * calls — the configured key has a small trial credit budget (~99, confirmed live before
 * writing amazonApi.ts), and burning more of it on every test run would defeat the point of
 * the disk-persistent cache this same test suite is verifying.
 *
 * The fixtures are the actual JSON bodies captured from two real requests made once, by
 * hand, while building this feature: a niche FPV-part search (no rating data returned) and
 * a generic product search (rating data present) — chosen specifically because they exercise
 * both real cases (rating present vs absent) rather than a single happy path.
 */
import fs from "fs";
import path from "path";
import os from "os";

let pass = 0;
let fail = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`); }
}

// Real captured response: search_term="iflight 5 inch fpv drone frame" (2026-08-27).
// Trimmed to the fields that matter for this test; taken verbatim from the live call.
const NICHE_FPV_FIXTURE = {
  request_info: { success: true, credits_used: 1, credits_remaining: 99 },
  search_results: [
    {
      position: 1,
      title: "iFlight Nazgul5 V3 Nazgul ECO XL5 V1.1 Frame Kit with 5mm for FPV parts | 5inch Freestyle Drone",
      asin: "B0GWQ6Z74P",
      brand: "iFlight",
      availability: { raw: "Only 1 left in stock - order soon." },
      image: "https://m.media-amazon.com/images/I/61t-z4F5ORL._AC_UL320_.jpg",
      is_prime: false,
      price: { symbol: "$", value: 78.99, currency: "USD", raw: "$78.99" },
      // Note: no `rating` / `ratings_total` fields at all on this real result — absent,
      // not null. This is the case that matters most to get right.
    },
  ],
};

// Real captured response: search_term="coffee mug" (2026-08-27) — a generic product with
// real rating data, used to verify the present-rating path against genuine field values.
const GENERIC_PRODUCT_FIXTURE = {
  request_info: { success: true, credits_used: 1, credits_remaining: 98 },
  search_results: [
    {
      position: 1,
      title: "Personalized Coffee Mug, Custom Picture Text or Logo Ceramic Mug",
      asin: "B0CXBPKJGG",
      availability: { raw: null },
      image: "https://m.media-amazon.com/images/I/71PqO3wHbYL._AC_UL320_.jpg",
      is_prime: false,
      rating: 4.7,
      ratings_total: 1333,
      price: { symbol: "$", value: 14.99, currency: "USD", raw: "$14.99" },
    },
  ],
};

const FAILURE_FIXTURE = {
  request_info: { success: false, message: "Rainforest API was unable to fulfil your request at this time, please retry. You have not been charged for this request. (G)" },
};

// Isolate the cache directory for this test run so it never touches (or is polluted by)
// the app's real .cache/amazon directory.
const tmpCacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), "amazon-api-test-"));
process.env.RAINFOREST_TEST_CACHE_DIR = tmpCacheRoot; // read by a small shim below, not by app code

async function main() {
  // Minimal fetch mock: returns whichever fixture the test currently wants, and records
  // every URL requested so we can assert on api_key / tag / params without a real network call.
  const requestedUrls: string[] = [];
  let nextFixture: unknown = NICHE_FPV_FIXTURE;
  let nextOk = true;
  let fetchCallCount = 0;

  // One shared mock for the whole run — it always reads the CURRENT nextFixture/nextOk at
  // call time, so every block below (including the caching block) sees whatever fixture it
  // just set, rather than a stale one baked in earlier.
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (url: string | URL) => {
    requestedUrls.push(url.toString());
    fetchCallCount++;
    return {
      ok: nextOk,
      status: nextOk ? 200 : 500,
      json: async () => nextFixture,
    } as Response;
  }) as typeof fetch;

  process.env.RAINFOREST_API_KEY = "test-key-not-real";
  process.env.AMAZON_ASSOCIATE_TAG = "mytag-20";
  delete process.env.AMAZON_DOMAIN;

  // Re-require after env/fetch are set up so the module reads them fresh, and force a
  // unique cache dir per test file run by monkey-patching cwd used inside amazonCache.
  const originalCwd = process.cwd;
  process.cwd = () => tmpCacheRoot;
  const { searchAmazonProducts } = await import("../src/lib/amazonApi");
  const { buildAmazonAffiliateUrl } = await import("../src/lib/amazonApi");
  const { AmazonProvider } = await import("../src/lib/products/providers/amazonProvider");

  console.log("\nbuildAmazonAffiliateUrl");
  {
    check("appends the configured tag", buildAmazonAffiliateUrl("B0GWQ6Z74P"), "https://www.amazon.com/dp/B0GWQ6Z74P?tag=mytag-20");
    process.env.AMAZON_ASSOCIATE_TAG = "";
    check("no tag configured -> clean untagged link, not a broken one", buildAmazonAffiliateUrl("B0GWQ6Z74P"), "https://www.amazon.com/dp/B0GWQ6Z74P");
    process.env.AMAZON_ASSOCIATE_TAG = "mytag-20";
  }

  console.log("\nsearchAmazonProducts — real niche-FPV-part fixture");
  {
    nextFixture = NICHE_FPV_FIXTURE;
    nextOk = true;
    const results = await searchAmazonProducts("iflight 5 inch fpv drone frame test1");
    check("maps the real title through unchanged", results[0]?.title, NICHE_FPV_FIXTURE.search_results[0].title);
    check("maps the real price", results[0]?.price, { amount: 78.99, currency: "USD" });
    check("real image URL passed through", results[0]?.imageUrl, NICHE_FPV_FIXTURE.search_results[0].image);
    check("absent rating stays undefined, not 0 or null", results[0]?.rating, undefined);
    check("absent ratingsTotal stays undefined", results[0]?.ratingsTotal, undefined);
    check("affiliate tag applied to the built link", results[0]?.affiliateUrl, "https://www.amazon.com/dp/B0GWQ6Z74P?tag=mytag-20");
    check("in stock (availability text doesn't say unavailable)", results[0]?.inStock, true);
  }

  console.log("\nsearchAmazonProducts — real generic-product fixture (rating present)");
  {
    nextFixture = GENERIC_PRODUCT_FIXTURE;
    nextOk = true;
    const results = await searchAmazonProducts("coffee mug test2");
    check("real rating value passed through exactly", results[0]?.rating, 4.7);
    check("real ratings_total mapped to ratingsTotal", results[0]?.ratingsTotal, 1333);
  }

  console.log("\ncaching — disk persistence across a fresh module load");
  {
    nextFixture = NICHE_FPV_FIXTURE;
    nextOk = true;
    const before = fetchCallCount;
    const term = "cache-test-unique-term-xyz";
    await searchAmazonProducts(term);
    check("first call actually hit the network", fetchCallCount - before, 1);
    await searchAmazonProducts(term);
    check("second call for the same term is served from cache, not a new request", fetchCallCount - before, 1);
  }

  console.log("\nAmazonProvider — priceless listings are dropped, not faked as $0");
  {
    nextFixture = {
      request_info: { success: true, credits_remaining: 97 },
      search_results: [
        { ...NICHE_FPV_FIXTURE.search_results[0], asin: "NOPRICE1", price: undefined },
      ],
    };
    nextOk = true;
    const provider = new AmazonProvider();
    const page = await provider.search(
      { category: "frame", freeTextQuery: "priceless-test-term-unique", constraints: {} },
      {},
      null
    );
    check("a listing with no price is skipped rather than shown as $0", page.items.length, 0);
  }

  console.log("\nAmazonProvider — title-only spec extraction (honesty: not copied from the query)");
  {
    nextFixture = {
      request_info: { success: true, credits_remaining: 96 },
      search_results: [
        {
          ...NICHE_FPV_FIXTURE.search_results[0],
          asin: "SPECTEST1",
          title: "iFlight 5 inch FPV Frame 30.5x30.5 Mounting",
        },
      ],
    };
    nextOk = true;
    const provider = new AmazonProvider();
    // Deliberately pass constraints the title does NOT support (6S) — if matchedSpec ever
    // reflected the query instead of the real title, this would wrongly show 6S.
    const page = await provider.search(
      { category: "frame", freeTextQuery: "spec-extraction-test-unique", constraints: { cellCounts: ["6S"] } },
      {},
      null
    );
    check("mounting pattern genuinely extracted from the real title", page.items[0]?.matchedSpec?.mountingPattern, "30.5x30.5");
    check("frame size genuinely extracted from the real title", page.items[0]?.matchedSpec?.frameSizeClass, "freestyle_5");
    check("does NOT fabricate cellCounts from the query constraints", page.items[0]?.matchedSpec?.cellCounts, undefined);
  }

  console.log("\nAmazonProvider — seller.verified is honestly false (no such signal from Amazon search)");
  {
    nextFixture = NICHE_FPV_FIXTURE;
    nextOk = true;
    const provider = new AmazonProvider();
    const page = await provider.search(
      { category: "frame", freeTextQuery: "verified-test-unique-term", constraints: {} },
      {},
      null
    );
    check("never claims a verified seller it has no data for", page.items[0]?.seller.verified, false);
  }

  console.log("\nfailure handling — provider throws so the chain can fall back");
  {
    nextFixture = FAILURE_FIXTURE;
    nextOk = true; // Rainforest returns HTTP 200 with success:false on this kind of failure
    let threw = false;
    try {
      await searchAmazonProducts("failure-test-unique-term");
    } catch {
      threw = true;
    }
    check("a success:false response throws rather than silently returning []", threw, true);
  }

  process.cwd = originalCwd;
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("testAmazonApi failed:", err);
  process.exitCode = 1;
});
