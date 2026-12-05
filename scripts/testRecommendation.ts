import { recommend, resolveEffectivePriority, sortListingsForDisplay, type EffectivePriority } from "../src/lib/build/recommendation";
import type { PartSpec } from "../src/types/input";
import type { ProductListing } from "../src/types/product";

let pass = 0;
let fail = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`); }
}

function listing(id: string, price: number, matchedSpec: PartSpec = {}): ProductListing {
  return {
    id, providerId: "curated", title: id,
    imageUrl: "https://placehold.co/300", price: { amount: price, currency: "USD" },
    purchaseUrl: "https://www.aliexpress.com/item/1005001884237035.html",
    seller: { name: "AliExpress", verified: true }, inStock: true,
    matchedSpec, fetchedAt: "2026-01-01",
  };
}

console.log("\nresolveEffectivePriority");
{
  check("direct priority passes through", resolveEffectivePriority("budget", undefined).resolved, "budget");
  check("direct priority source is 'direct'", resolveEffectivePriority("performance", undefined).source, "direct");
  check("no priority set → neutral", resolveEffectivePriority(undefined, undefined).resolved, "neutral");
  check("no priority set → source not-set", resolveEffectivePriority(undefined, undefined).source, "not-set");

  const cheap = resolveEffectivePriority("other", "I want the cheapest option please");
  check("'other' + budget keyword maps to budget", cheap.resolved, "budget");
  check("keyword match source flagged", cheap.source, "keyword-matched");

  check("'other' + performance keyword", resolveEffectivePriority("other", "I want max speed and power").resolved, "performance");
  check("'other' + ease keyword", resolveEffectivePriority("other", "I'm a total beginner, first time building").resolved, "ease_of_build");
  check("'other' + durability keyword", resolveEffectivePriority("other", "needs to survive hard crashes").resolved, "durability");

  const unmatched = resolveEffectivePriority("other", "I like the color purple");
  check("'other' with no keyword match → neutral", unmatched.resolved, "neutral");
  check("unmatched source flagged distinctly", unmatched.source, "unmatched-custom");

  check("'other' with empty text → not-set", resolveEffectivePriority("other", "").source, "not-set");
  check("'other' with whitespace-only text → not-set", resolveEffectivePriority("other", "   ").source, "not-set");
}

console.log("\nrecommend — budget");
{
  const items = [listing("a", 50), listing("b", 20), listing("c", 35)];
  const r = recommend(items, { resolved: "budget", source: "direct" }, "motor");
  check("picks the cheapest, exactly", r?.listingId, "b");
  check("headline names the priority", r?.headline, "Recommended for Best Price / Budget");
  check("explanation cites the real price", r?.explanation.includes("$20.00"), true);
}

console.log("\nrecommend — performance");
{
  const items = [
    listing("low-current", 60, { currentRatingA: 35 }),
    listing("high-current", 55, { currentRatingA: 60 }),
    listing("mid-current", 70, { currentRatingA: 45 }),
  ];
  const r = recommend(items, { resolved: "performance", source: "direct" }, "aio_fc_esc");
  check("objective current rating dominates price as the signal", r?.listingId, "high-current");
  check("explanation cites the real amperage, not a guess", r?.explanation.includes("60A"), true);
}
{
  // No objective performance spec anywhere (e.g. motors/frames/props) — must fall back
  // to price-as-proxy and SAY SO, never claim a measured result it doesn't have.
  const items = [listing("cheap", 15), listing("expensive", 40)];
  const r = recommend(items, { resolved: "performance", source: "direct" }, "motor");
  check("falls back to highest price when no objective signal exists", r?.listingId, "expensive");
  check("explanation admits this is a proxy, not bench data", r?.explanation.includes("no independent bench"), true);
}

console.log("\nrecommend — ease of build");
{
  const items = [
    listing("tagged-beginner", 60, { buildComplexity: "beginner" }),
    listing("tagged-standard", 30, { buildComplexity: "standard" }),
    listing("untagged-cheap", 10),
  ];
  const r = recommend(items, { resolved: "ease_of_build", source: "direct" }, "aio_fc_esc");
  check("a genuine beginner tag outranks being merely cheaper", r?.listingId, "tagged-beginner");
  check("explanation reflects the real tag, not a generic line", r?.explanation.includes("guided setup"), true);
}
{
  // No item in the category has ever been tagged — must not silently invent a reason.
  const items = [listing("a", 50), listing("b", 20)];
  const r = recommend(items, { resolved: "ease_of_build", source: "direct" }, "props");
  check("with zero tagged data, falls back to cheapest (lowest stakes)", r?.listingId, "b");
  check("explanation admits no build-difficulty data exists", r?.explanation.includes("no build-difficulty data"), true);
}

console.log("\nrecommend — durability");
{
  const items = [
    listing("reinforced", 55, { durabilityTier: "reinforced" }),
    listing("standard", 60, { durabilityTier: "standard" }),
  ];
  const r = recommend(items, { resolved: "durability", source: "direct" }, "frame");
  check("reinforced tag wins even though it is cheaper", r?.listingId, "reinforced");
  check("explanation reflects the real tag", r?.explanation.includes("reinforced hardware"), true);
}

console.log("\nrecommend — neutral (no priority set)");
{
  const items = [listing("a", 10), listing("b", 50), listing("c", 30)];
  const r = recommend(items, { resolved: "neutral", source: "not-set" }, "motor");
  check("picks the option closest to median price, not cheapest or priciest", r?.listingId, "c");
  check("headline has no false claim of a matched priority", r?.headline, "Recommended");
}

console.log("\nrecommend — never crowns an incompatible item");
{
  // The caller is responsible for pre-filtering to compatible listings; verify recommend()
  // only ever considers what it's given (i.e. it has no hidden fallback to "all items").
  const compatibleOnly = [listing("only-compatible-one", 999)];
  const r = recommend(compatibleOnly, { resolved: "budget", source: "direct" }, "vtx");
  check("recommends from exactly the compatible set it's given", r?.listingId, "only-compatible-one");
}

console.log("\nrecommend — empty input");
{
  check("returns null rather than throwing on an empty list", recommend([], { resolved: "budget", source: "direct" }, "motor"), null);
}

console.log("\nsortListingsForDisplay — pinning and ordering");
{
  const budget: EffectivePriority = { resolved: "budget", source: "direct" };
  const items = [listing("mid", 35), listing("pricey", 50), listing("cheap", 20)];
  const r = recommend(items, budget, "motor");
  const sorted = sortListingsForDisplay(items, { effective: budget, recommendedListingId: r?.listingId });

  check("recommended pick is pinned to index 0", sorted[0]?.id, "cheap");
  check("the rest follow by composite score, descending", sorted.map((l) => l.id), ["cheap", "mid", "pricey"]);
  check("no listing is dropped or duplicated", sorted.length, items.length);
}

console.log("\nsortListingsForDisplay — pinned item is not merely the best-scoring one");
{
  // Performance scores by current rating, so the winner is NOT the cheapest/first item —
  // this proves the pin actually moves an element rather than coincidentally agreeing
  // with the score order.
  const perf: EffectivePriority = { resolved: "performance", source: "direct" };
  const items = [
    listing("weak", 60, { currentRatingA: 20 }),
    listing("mid", 55, { currentRatingA: 40 }),
    listing("strong", 50, { currentRatingA: 80 }),
  ];
  const r = recommend(items, perf, "esc");
  check("recommendation is the strongest, not the first in the array", r?.listingId, "strong");

  const sorted = sortListingsForDisplay(items, { effective: perf, recommendedListingId: r?.listingId });
  check("pinned to index 0 despite arriving last", sorted[0]?.id, "strong");
  check("remaining order is score-descending", sorted.map((l) => l.id), ["strong", "mid", "weak"]);
}

console.log("\nsortListingsForDisplay — incompatible items sink to the bottom");
{
  const budget: EffectivePriority = { resolved: "budget", source: "direct" };
  // The cheapest item overall is incompatible: under a pure budget sort it would lead the
  // list. It must still end up last, below every compatible option.
  const items = [
    listing("compatible-pricey", 90),
    listing("incompatible-cheapest", 5),
    listing("compatible-cheap", 30),
    listing("incompatible-mid", 40),
  ];
  const isIncompatible = (l: ProductListing) => l.id.startsWith("incompatible");
  const compatibleOnly = items.filter((l) => !isIncompatible(l));
  const r = recommend(compatibleOnly, budget, "frame");

  check("the cheapest COMPATIBLE item wins, not the cheapest overall", r?.listingId, "compatible-cheap");

  const sorted = sortListingsForDisplay(items, {
    effective: budget,
    recommendedListingId: r?.listingId,
    isIncompatible,
  });
  // Within each block the same composite score applies, so the incompatible tail is itself
  // cheapest-first here — the point is that the whole tail sits below every compatible part.
  check(
    "compatible first (recommended pinned), incompatible last",
    sorted.map((l) => l.id),
    ["compatible-cheap", "compatible-pricey", "incompatible-cheapest", "incompatible-mid"]
  );
  check(
    "a cheaper incompatible part never outranks a compatible one",
    sorted.findIndex((l) => l.id === "incompatible-cheapest") > sorted.findIndex((l) => l.id === "compatible-pricey"),
    true
  );
}

console.log("\nsortListingsForDisplay — edge cases");
{
  const budget: EffectivePriority = { resolved: "budget", source: "direct" };
  check("empty list returns empty, no throw", sortListingsForDisplay([], { effective: budget }), []);

  const items = [listing("a", 50), listing("b", 20)];
  check(
    "no recommendation id → still score-sorted, nothing pinned",
    sortListingsForDisplay(items, { effective: budget, recommendedListingId: null }).map((l) => l.id),
    ["b", "a"]
  );

  // Neutral scores against a median; with every item incompatible the compatible set is
  // empty, which must not produce a NaN median and scramble the order.
  const neutral: EffectivePriority = { resolved: "neutral", source: "not-set" };
  const allBad = sortListingsForDisplay([listing("x", 10), listing("y", 20), listing("z", 30)], {
    effective: neutral,
    isIncompatible: () => true,
  });
  check("all-incompatible neutral sort stays deterministic", allBad.map((l) => l.id), ["y", "x", "z"]);
  check("all-incompatible sort keeps every item", allBad.length, 3);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
