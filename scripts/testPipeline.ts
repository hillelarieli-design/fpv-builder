import { runSearchPipeline } from "../src/lib/search/pipeline";
import { runKeywordMatch } from "../src/lib/search/stages/keywordMatch";
import { runConfidenceGate } from "../src/lib/search/stages/confidenceGate";
import { runSecondaryValidation } from "../src/lib/search/stages/secondaryValidation";
import { runSelectBest } from "../src/lib/search/stages/selectBest";
import { isDirectItemUrl } from "../src/utils/validateLink";
import type { SearchCandidate } from "../src/lib/search/types";

let passCount = 0;
let failCount = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passCount++;
    console.log(`  ✓ ${name}`);
  } else {
    failCount++;
    console.log(`  ✗ ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`);
  }
}

function candidate(partial: Partial<SearchCandidate> & { id: string; title: string }): SearchCandidate {
  return {
    category: "VTX",
    price: 100,
    imageUrl: "https://ae01.alicdn.com/kf/example.jpg",
    url: "https://www.aliexpress.com/item/1005001884237035.html",
    ...partial,
  };
}

// ── Stage 1: keyword matching ────────────────────────────────────────────────────────
console.log("\nSTAGE 1 — keyword matching");
{
  const candidates = [
    candidate({ id: "o4", title: "DJI O4 Air Unit Pro Digital VTX" }),
    candidate({ id: "o3", title: "DJI O3 Air Unit Digital VTX" }),
    candidate({ id: "walksnail", title: "Walksnail Avatar HD VTX Module" }),
  ];
  const r = runKeywordMatch(candidates, "DJI O4 Air Unit Pro");
  check("keeps the exact model match", r.passed.map((p) => p.candidate.id).includes("o4"), true);
  check("rejects a different model (O3) on model-token mismatch", r.rejected.map((x) => x.candidate.id), ["o3", "walksnail"]);
  check("rejection carries the right code", r.rejected[0].rejection.code, "NO_MODEL_TOKEN_MATCH");

  const exact = runKeywordMatch(candidates, "DJI O4 Air Unit Pro").passed.find((p) => p.candidate.id === "o4");
  check("exact phrase match scores above token-only", (exact?.keywordScore ?? 0) > 100, true);
}
{
  // Model tokens must survive tokenization of tricky formats.
  const r = runKeywordMatch(
    [
      candidate({ id: "a", title: "SpeedyBee F405 V3 30.5x30.5 Flight Controller Stack", category: "FC" }),
      candidate({ id: "b", title: "SpeedyBee F405 V4 20x20 Flight Controller Stack", category: "FC" }),
    ],
    "SpeedyBee F405 V3 30.5x30.5"
  );
  check("matches decimal mounting token 30.5x30.5", r.passed.map((p) => p.candidate.id), ["a", "b"]);
  check("V3 build scores higher than V4 build", r.passed[0].keywordScore > r.passed[1].keywordScore, true);
}

// ── Stage 2: confidence gate (accessory rejection) ───────────────────────────────────
console.log("\nSTAGE 2 — confidence gate");
{
  // Every one of these accessory titles was encountered for real while sourcing this dataset.
  // Query deliberately has no model token so BOTH clear stage 1 — this isolates stage 2.
  const scored = runKeywordMatch(
    [
      candidate({ id: "real-rx", title: "BETAFPV ELRS Nano Receiver ExpressLRS", category: "Receiver" }),
      candidate({ id: "antenna", title: "TBS Crossfire Nano Immortal Antenna Receiver RX", category: "Receiver" }),
    ],
    "Nano Receiver"
  ).passed;
  check("both candidates clear stage 1 first", scored.map((p) => p.candidate.id), ["real-rx", "antenna"]);
  const r = runConfidenceGate(scored, "Receiver");
  check("keeps the actual receiver", r.passed.map((p) => p.candidate.id), ["real-rx"]);
  check("rejects the antenna accessory", r.rejected[0]?.rejection.code, "LOOKS_LIKE_ACCESSORY");
}
{
  const scored = runKeywordMatch(
    [
      candidate({ id: "real-vtx", title: "TBS Unify Pro32 Nano 5G8 Video Transmitter VTX" }),
      candidate({ id: "adapter", title: "Mamba TBS UNIFY PRO32 Nano 5V Low Ripple VTX Adapter Board" }),
    ],
    "TBS Unify Pro32 Nano"
  ).passed;
  const r = runConfidenceGate(scored, "VTX");
  check("rejects the VTX adapter board", r.rejected.map((x) => x.candidate.id), ["adapter"]);
}
{
  const scored = runKeywordMatch(
    [
      candidate({ id: "real-motor", title: "iFlight XING2 2207 1855KV Brushless Motor", category: "Motors" }),
      candidate({ id: "bell", title: "IFlight XING2 2207 Brushless Motor Replacement Rotor Bell", category: "Motors" }),
    ],
    "iFlight XING2 2207"
  ).passed;
  const r = runConfidenceGate(scored, "Motors");
  check("rejects the replacement rotor bell", r.rejected.map((x) => x.candidate.id), ["bell"]);
}
{
  // Shares brand keywords so it clears stage 1, but never says frame/chassis/quad.
  const scored = runKeywordMatch(
    [candidate({ id: "x", title: "TBS Source One Carbon Fiber Plate Sheet", category: "Frame" })],
    "TBS Source One"
  ).passed;
  check("candidate clears stage 1 on brand keywords", scored.length, 1);
  const r = runConfidenceGate(scored, "Frame");
  check("rejects a title that never names the component", r.rejected[0]?.rejection.code, "MISSING_EXPECTED_COMPONENT_NOUN");
}
{
  // Frames legitimately mention their own hardware — must not be mistaken for a spares sale.
  const scored = runKeywordMatch(
    [candidate({ id: "f", title: "TBS Source One V5 Frame Kit with standoffs and screws", category: "Frame" })],
    "TBS Source One V5"
  ).passed;
  const r = runConfidenceGate(scored, "Frame");
  check("frame kit listing survives its own hardware wording", r.passed.map((p) => p.candidate.id), ["f"]);
}

// ── Stage 3: secondary validation ────────────────────────────────────────────────────
console.log("\nSTAGE 3 — secondary validation");
{
  const scored = runKeywordMatch([candidate({ id: "a", title: "DJI O4 Air Unit VTX" })], "DJI O4").passed;
  const r = runSecondaryValidation(scored, { requireRealImage: false });
  check("classifies a real CDN image as ok-format", r.passed[0].imageStatus, "ok-format");
  check("missing rating classified as unrated, not a failure", r.passed[0].ratingStatus, "unrated");
}
{
  const scored = runKeywordMatch(
    [candidate({ id: "a", title: "DJI O4 Air Unit VTX", imageUrl: "https://placehold.co/300x300?text=x" })],
    "DJI O4"
  ).passed;
  check("placeholder passes when image is not required", runSecondaryValidation(scored, { requireRealImage: false }).passed.length, 1);
  const strict = runSecondaryValidation(scored, { requireRealImage: true });
  check("placeholder rejected when image IS required", strict.rejected[0]?.rejection.code, "IMAGE_PLACEHOLDER");
}
{
  const scored = runKeywordMatch(
    [candidate({ id: "a", title: "DJI O4 Air Unit VTX", url: "https://www.aliexpress.com/wholesale?SearchText=dji+o4" })],
    "DJI O4"
  ).passed;
  const r = runSecondaryValidation(scored);
  check("rejects a search URL as not a direct listing", r.rejected[0]?.rejection.code, "LINK_NOT_DIRECT_ITEM_URL");
}
{
  const scored = runKeywordMatch([candidate({ id: "a", title: "DJI O4 Air Unit VTX", rating: 7.5 })], "DJI O4").passed;
  check("rejects an out-of-range rating", runSecondaryValidation(scored).rejected[0]?.rejection.code, "RATING_OUT_OF_RANGE");
}

// ── Stage 4: best-in-class selection ─────────────────────────────────────────────────
console.log("\nSTAGE 4 — best-in-class selection");
{
  // The headline rule: among equally valid listings, highest star rating wins.
  const scored = runSecondaryValidation(
    runKeywordMatch(
      [
        candidate({ id: "low", title: "DJI O4 Air Unit VTX", rating: 4.2, price: 150 }),
        candidate({ id: "high", title: "DJI O4 Air Unit VTX", rating: 4.9, price: 200 }),
        candidate({ id: "mid", title: "DJI O4 Air Unit VTX", rating: 4.6, price: 100 }),
      ],
      "DJI O4 Air Unit"
    ).passed
  ).passed;
  const r = runSelectBest(scored);
  check("returns the single highest-rated listing", r.best?.candidate.id, "high");
  check("ranks strictly by rating", r.ranked.map((x) => x.candidate.id), ["high", "mid", "low"]);
}
{
  const scored = runSecondaryValidation(
    runKeywordMatch(
      [
        candidate({ id: "unrated", title: "DJI O4 Air Unit VTX", price: 10 }),
        candidate({ id: "rated", title: "DJI O4 Air Unit VTX", rating: 3.1, price: 999 }),
      ],
      "DJI O4 Air Unit"
    ).passed
  ).passed;
  check("a known rating outranks an unknown one", runSelectBest(scored).best?.candidate.id, "rated");
}
{
  // All-unrated is the current real-world dataset case: must stay deterministic.
  const scored = runSecondaryValidation(
    runKeywordMatch(
      [
        candidate({ id: "b", title: "DJI O4 Air Unit VTX", price: 200 }),
        candidate({ id: "a", title: "DJI O4 Air Unit VTX", price: 100 }),
      ],
      "DJI O4 Air Unit"
    ).passed
  ).passed;
  check("unrated tie falls through to cheaper price", runSelectBest(scored).best?.candidate.id, "a");
}

// ── Full pipeline, end to end ────────────────────────────────────────────────────────
console.log("\nFULL PIPELINE — ordering is enforced");
{
  const candidates = [
    candidate({ id: "accessory-high-rating", title: "DJI O4 Air Unit Pro Replacement Antenna", rating: 5.0 }),
    candidate({ id: "wrong-model", title: "DJI O3 Air Unit Digital VTX", rating: 5.0 }),
    candidate({ id: "correct", title: "DJI O4 Air Unit Pro Digital VTX", rating: 4.4 }),
  ];
  const report = runSearchPipeline(candidates, "DJI O4 Air Unit Pro", "VTX");
  check("a 5-star accessory never beats the real 4.4-star component", report.best?.candidate.id, "correct");
  check("wrong model dropped at stage 1", report.rejected.find((r) => r.candidate.id === "wrong-model")?.rejection.stage, "keyword");
  check("accessory dropped at stage 2", report.rejected.find((r) => r.candidate.id === "accessory-high-rating")?.rejection.stage, "confidence");
  check("stage counts funnel correctly", report.stageCounts, { keyword: 3, confidence: 2, secondary: 1, selection: 1 });
}

// ── Link structure ───────────────────────────────────────────────────────────────────
console.log("\nLINK STRUCTURE");
{
  check("accepts a direct item URL", isDirectItemUrl("https://www.aliexpress.com/item/1005001884237035.html"), true);
  check("accepts a subdomain item URL", isDirectItemUrl("https://m.aliexpress.com/item/1005001884237035.html"), true);
  check("rejects a wholesale search URL", isDirectItemUrl("https://www.aliexpress.com/wholesale?SearchText=fpv"), false);
  check("rejects a lookalike domain", isDirectItemUrl("https://aliexpress.com.evil.example/item/1.html"), false);
  check("rejects a non-numeric item id", isDirectItemUrl("https://www.aliexpress.com/item/not-numeric.html"), false);
}

console.log(`\n${passCount} passed, ${failCount} failed`);
if (failCount > 0) process.exitCode = 1;
