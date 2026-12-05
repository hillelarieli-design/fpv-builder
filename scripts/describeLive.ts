import fs from "fs";
import path from "path";

/**
 * One real describe run against Gemini, printed: what it read, every part, where each fact and
 * listing came from, and the fit check.
 *
 *   npm run describe:live -- "5 inch with a SpeedyBee F405 V5 stack and an O4 Pro"
 *
 * Uses the GEMINI_API_KEY in .env.local (Next loads that file for the app; ts-node does not).
 */
function loadEnvLocal() {
  try {
    for (const line of fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    // No .env.local: the run reports the missing key.
  }
}
loadEnvLocal();

import { designBuild, describeTarget } from "../src/lib/describe/aiDesign";

const sentence =
  process.argv.slice(2).join(" ") ||
  "I want a five inch drone with uh, f4 or five speedy B V5 stack and um neon motors uh and uh 04 pro air unit";

(async () => {
  const started = Date.now();
  const build = await designBuild(sentence, { onProgress: (e) => console.log(`… ${e.message}`) });
  console.log(`\n${build.status.toUpperCase()} in ${((Date.now() - started) / 1000).toFixed(1)}s, by ${build.model ?? "?"}`);
  if (build.target) console.log(describeTarget(build.target));
  console.log("\nREAD AS");
  for (const r of build.reading) console.log(`  "${r.said}" → ${r.readAs} [${r.status}${r.confidence === "guess" ? ", guess" : ""}]`);
  for (const c of build.conflicts) console.log(`\nCONFLICT ${c.said.join(" + ")}: ${c.reason}`);
  console.log("\nPARTS");
  for (const p of build.parts) {
    const tag = p.owned ? "OWNED" : p.named ? "NAMED" : "picked";
    const listing = p.listing ? `${p.listingSource} ${p.listing.id} $${p.listing.price.amount}${p.quantity > 1 ? ` ×${p.quantity}` : ""}` : `no listing → ${p.searchUrl}`;
    console.log(`  ${p.slot.padEnd(13)} ${tag.padEnd(6)} ${p.brand} ${p.model}`);
    console.log(`  ${"".padEnd(20)} specs: ${p.specSource}; ${p.facts.map((f) => `${f.label} ${f.value}`).join(", ") || "none"}`);
    if (p.unconfirmed.length) console.log(`  ${"".padEnd(20)} not confirmed: ${p.unconfirmed.join(", ")}`);
    console.log(`  ${"".padEnd(20)} ${listing}${p.listing ? ` (${p.listing.seller.name})` : ""}`);
    for (const o of p.offers ?? []) console.log(`  ${"".padEnd(20)}   also at ${o.seller} $${o.price.toFixed(2)}${o.inStock ? "" : " (out of stock)"}`);
  }
  console.log(`\nSLOTS: ${(build.slots ?? []).map((s) => `${s.filled ? "✓" : "✕"} ${s.slot}`).join("  ")}`);
  console.log(`\nChecks: ${build.checks.clean}/${build.checks.pairs} pairs clean. Total $${build.totalUsd}`);
  for (const n of build.notes) console.log(`note: ${n}`);
})().catch((err) => {
  console.error("FAILED:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
