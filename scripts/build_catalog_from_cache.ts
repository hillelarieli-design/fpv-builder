/**
 * Catalog builder, cache edition — the catalog the app can have when Gemini cannot answer.
 *
 * scripts/generate_catalog.ts is the better generator: Gemini names five real products per build
 * class and checks their listing photos. But its free tier runs out of daily quota, and the app's
 * live fallback needs that same quota, so when it is gone a step has nothing at all to show.
 *
 * This builds the same catalog files out of listings this account has ALREADY paid for — the saved
 * Rainforest responses in .cache/amazon — using the app's own spec parser and compatibility tables
 * to decide which listing belongs to which build class. No Gemini call, no Amazon credit.
 *
 * What it therefore cannot do, and does not pretend to: no photo was looked at and no model
 * vouched for anything here. Every list it writes is stamped `source: "cache"`, which is what makes
 * the step say "matched from saved listings · photos not checked" instead of crediting Gemini.
 * Running catalog:generate later overwrites the same files with verified lists.
 *
 * Usage:
 *   npm run catalog:from-cache                    write every list the saved pool can fill
 *   npm run catalog:from-cache -- --dry-run       report the yield, write nothing
 *   npm run catalog:from-cache -- --only motor,props
 *   npm run catalog:from-cache -- --min 3         only write lists with at least 3 parts
 */
import fs from "fs";
import path from "path";

import type { PartCategory, RadioProtocol } from "../src/types/taxonomy";
import type { ProductListing } from "../src/types/product";
import type { VideoFamily } from "../src/lib/catalog/videoSystem";
import {
  CATALOGUED_PROTOCOLS,
  cameraSizeGroup,
  describeProfile,
  everyBuildClass,
  listKeyFor,
  profileFor,
  type BuildProfile,
} from "../src/lib/catalog/buildProfiles";
import type { CatalogEntry, CatalogList } from "../src/lib/catalog/catalogStore";
import { catalogPath } from "../src/lib/catalog/catalogStore";
import { pickForClass, productKey } from "../src/lib/catalog/cacheCatalog";
import { cachedSearchProducts } from "../src/lib/amazonApi";
import { toListing } from "../src/lib/products/providers/amazonProvider";

const VIDEO_FAMILIES: VideoFamily[] = ["analog", "dji", "walksnail", "hdzero"];

interface Job {
  category: PartCategory;
  key: string;
  profile?: BuildProfile;
  videoFamily?: VideoFamily;
  protocol?: RadioProtocol;
}

/** The same 57 lists generate_catalog.ts covers, so both writers fill one catalog. */
function everyJob(): Job[] {
  const jobs = new Map<string, Job>();
  const add = (job: Job) => jobs.set(`${job.category}/${job.key}`, job);

  for (const { frameClass, cells } of everyBuildClass()) {
    const profile = profileFor(frameClass, cells);
    for (const category of ["frame", "props", "motor", "aio_fc_esc", "battery"] as PartCategory[]) {
      const key = listKeyFor(category, { profile });
      if (key) add({ category, key, profile });
    }
    for (const videoFamily of VIDEO_FAMILIES) {
      const cameraCategory: PartCategory = videoFamily === "analog" ? "camera" : "vtx_cam_combo";
      const cameraKey = listKeyFor(cameraCategory, { profile, videoFamily });
      if (cameraKey) add({ category: cameraCategory, key: cameraKey, profile, videoFamily });
      const vtxKey = listKeyFor("vtx", { profile, videoFamily });
      if (vtxKey) add({ category: "vtx", key: vtxKey, profile, videoFamily });
    }
  }
  for (const protocol of CATALOGUED_PROTOCOLS) {
    const key = listKeyFor("rx", { protocol });
    if (key) add({ category: "rx", key, protocol });
  }
  return [...jobs.values()];
}

/**
 * A product name for the card, from the listing's own title: the words before the spec soup
 * starts. Amazon titles run to 200 characters of keywords, and "BETAFPV Matrix 1S Brushless Flight
 * Controller G4 3IN1 HD BMI270 - ELRS | Built-in Serial ELRS RX, 5V 3A BEC…" is not a name.
 */
function nameFrom(title: string): string {
  const head = title.split(/[|,(–—]|\s[-]\s/)[0].trim();
  const words = head.split(/\s+/).slice(0, 7).join(" ");
  return words.length > 3 ? words : productKey(title) || title.slice(0, 40);
}

/**
 * Why this listing is in this list — the evidence actually read from its title, plus how it was
 * ranked. Deliberately not a claim about how good the product is: nothing here has judged that.
 */
function whyFrom(evidence: string[], listing: ProductListing, rank: number): string {
  const rated =
    listing.rating != null && (listing.ratingsCount ?? 0) > 0
      ? `${listing.rating}★ from ${listing.ratingsCount} ratings`
      : "no ratings yet";
  const reason = evidence.join(" · ");
  return rank === 1 ? `Best rated of the parts that fit — ${rated}. ${reason}` : `${rated}. ${reason}`;
}

/**
 * Which profile lines a list may state, given what its key is keyed by.
 *
 * A frame list is keyed by airframe alone and serves every cell count, so "Battery: 4S" on it
 * reads as a limit the frame does not have. A camera list is keyed by bay size and serves every
 * airframe with that bay, so naming one of them is worse still.
 */
const CELL_AGNOSTIC: ReadonlySet<PartCategory> = new Set<PartCategory>(["frame", "props"]);
const BAY_KEYED: ReadonlySet<PartCategory> = new Set<PartCategory>(["camera", "vtx", "vtx_cam_combo"]);

function scopedRequirements(lines: string[], category: PartCategory): string[] {
  if (BAY_KEYED.has(category)) return lines.filter((l) => !l.startsWith("Airframe:") && !l.startsWith("Battery:"));
  if (CELL_AGNOSTIC.has(category)) return lines.filter((l) => !l.startsWith("Battery:"));
  return lines;
}

/** What every part in this list had to fit — the same profile lines Gemini is handed. */
function requirementsFor(job: Job): string[] {
  const lines = job.profile ? scopedRequirements(describeProfile(job.profile, job.category), job.category) : [];
  if (job.videoFamily) {
    lines.push(job.videoFamily === "analog" ? "Video: analog" : `Video: ${job.videoFamily.toUpperCase()} digital`);
  }
  if (job.profile && (job.category === "vtx_cam_combo" || job.category === "camera")) {
    lines.push(`Air unit bay: ${cameraSizeGroup(job.profile.frameClass)}-class`);
  }
  if (job.protocol) lines.push(`Radio protocol: ${job.protocol.replace(/_/g, " ")}`);
  return lines;
}

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const only = flag("only")?.split(",").map((s) => s.trim());
  const minEntries = Number(flag("min") ?? 1);

  // Expired entries included on purpose: these are real listings this account already paid for,
  // and the file records the date their prices were read. See amazonCache.savedValues.
  const pool = cachedSearchProducts({ includeExpired: true })
    .map(toListing)
    .filter((l): l is ProductListing => l !== null);

  let jobs = everyJob();
  if (only) jobs = jobs.filter((j) => only.includes(j.category));

  console.log(`${pool.length} saved listings · ${jobs.length} lists${dryRun ? " · dry run" : ""}`);

  const generatedAt = new Date().toISOString();
  let written = 0;
  let short = 0;
  const unfilled: string[] = [];

  for (const job of jobs) {
    const chosen = pickForClass(pool, job.category, {
      profile: job.profile,
      videoFamily: job.videoFamily,
      protocol: job.protocol,
    });

    if (chosen.length < minEntries) {
      unfilled.push(`${job.category}/${job.key} (${chosen.length})`);
      // Delete rather than leave behind. A list that no longer fills is usually one whose entries
      // a tightened rule just rejected, and an orphaned file keeps serving exactly those rejected
      // parts — an LED strip stayed on the cinewhoop frame step through three rounds of fixes.
      if (!dryRun) {
        const stale = catalogPath(job.category, job.key);
        if (fs.existsSync(stale)) {
          fs.rmSync(stale, { force: true });
          console.log(`  ✗ ${job.category}/${job.key} — no longer fills, removed`);
        }
      }
      continue;
    }

    const entries: CatalogEntry[] = chosen.map(({ listing, fit }, i) => ({
      rank: i + 1,
      model: nameFrom(listing.title ?? ""),
      why: whyFrom(fit.evidence, listing, i + 1),
      listing,
      // Nothing looked at this photo. Null is the honest value, and the card says so.
      photoCheck: null,
    }));

    const list: CatalogList = {
      category: job.category,
      key: job.key,
      requirements: requirementsFor(job),
      entries,
      generatedAt,
      model: "app compatibility rules",
      source: "cache",
    };

    if (!dryRun) {
      const file = catalogPath(job.category, job.key);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`, "utf8");
    }
    written++;
    if (entries.length < 5) short++;
    console.log(`  ✓ ${job.category}/${job.key} — ${entries.length}/5`);
  }

  console.log(
    `\n${written} lists ${dryRun ? "would be written" : "written"}, ${short} short of five, ${unfilled.length} unfilled`
  );
  if (unfilled.length) console.log(`  unfilled: ${unfilled.join(", ")}`);
  console.log("Matched by the app's own rules, not verified by Gemini — run catalog:generate to replace them.");
}

main();
