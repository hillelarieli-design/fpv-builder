/**
 * Catalog builder, curated-list edition — the third way to fill data/catalog.
 *
 *   generate_catalog.ts       Gemini names five products per class, then checks their photos.
 *   build_catalog_from_cache  Picks from the saved listing pool by the app's own rules, unnamed.
 *   THIS                      Takes a list of real product NAMES from outside and finds each one.
 *
 * Naming the product first is what makes the difference. The cache builder has to infer from a
 * title whether an unknown listing is a 6S 5" motor, and gets that wrong in exactly the ways an
 * accessory title is written to provoke. Here the product is already decided, so the only question
 * left is "is this listing that product", which `isListingOf` answers far more sharply than any
 * heuristic can.
 *
 * The names are INPUT, not instruction: each is looked up, gated and ranked like any other
 * candidate, and a name with no genuine listing behind it is dropped rather than shipped. Nothing
 * here is photo-checked, so lists are stamped `source: "curated"` and the step says so.
 *
 * Usage:
 *   npm run catalog:import -- --file "C:/path/to/combinations.json" --dry-run
 *   npm run catalog:import -- --file "C:/path/to/combinations.json"
 */
import fs from "fs";
import path from "path";

import type { CellCount, FrameSizeClass, PartCategory } from "../src/types/taxonomy";
import type { ProductListing } from "../src/types/product";
import {
  cameraSizeGroup,
  describeProfile,
  listKeyFor,
  profileFor,
  type BuildProfile,
} from "../src/lib/catalog/buildProfiles";
import type { CatalogEntry, CatalogList } from "../src/lib/catalog/catalogStore";
import { catalogPath, forgetCatalogCache, readCatalogList } from "../src/lib/catalog/catalogStore";
import { isListingOf } from "../src/lib/ai/partPicks";
import { sanitizeHardware } from "../src/lib/catalog/hardwareSanitizer";
import { readVideoFamily, type VideoFamily } from "../src/lib/catalog/videoSystem";
import { fitsClass, trustedRating } from "../src/lib/catalog/cacheCatalog";
import { cachedSearchProducts } from "../src/lib/amazonApi";
import { toListing } from "../src/lib/products/providers/amazonProvider";

// ── The file's shape, as far as this script relies on it ────────────────────────────────────

interface Combination {
  id: string;
  selection: { buildPriority: string; vision: string; videoSystem: string; airframe: string; cells: string };
  parts: Record<string, string[]>;
}

/** Their airframe wording to this app's frame classes. Anything unrecognised is skipped, loudly. */
const AIRFRAME: Record<string, FrameSizeClass> = {
  "Toothpick (3-inch)": "toothpick_3",
  "5-Inch Freestyle": "freestyle_5",
  "Long-Range 7-Inch": "long_range_7",
};

/**
 * Which profile lines a list may state, given what its key is actually keyed by.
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

/** Their part-category names to this app's. */
const CATEGORY: Record<string, PartCategory> = {
  frames: "frame",
  motors: "motor",
  stacks: "aio_fc_esc",
  propellers: "props",
};

interface Target {
  category: PartCategory;
  key: string;
  profile: BuildProfile;
  videoFamily?: VideoFamily;
  names: Set<string>;
}

/**
 * An analog entry is written as one line covering two parts — "TBS Unify Pro32 Nano 5G8 VTX +
 * Caddx Ratel 2 Micro 1200TVL Camera" — because on an analog build they are bought together.
 * This catalog shops them on separate steps, so the line is split back into its halves.
 */
function splitAnalogPair(entry: string): { vtx?: string; camera?: string } {
  const out: { vtx?: string; camera?: string } = {};
  for (const half of entry.split(/\s+\+\s+/)) {
    if (/\bvtx\b|transmitter/i.test(half)) out.vtx = half.trim();
    else if (/camera|\bcam\b/i.test(half)) out.camera = half.trim();
  }
  return out;
}

function collectTargets(combinations: Combination[]): Map<string, Target> {
  const targets = new Map<string, Target>();
  const skipped = new Set<string>();

  const add = (category: PartCategory, profile: BuildProfile, videoFamily: VideoFamily | undefined, name: string) => {
    const key = listKeyFor(category, { profile, videoFamily });
    if (!key || !name) return;
    const id = `${category}/${key}`;
    const target = targets.get(id) ?? { category, key, profile, videoFamily, names: new Set<string>() };
    target.names.add(name);
    targets.set(id, target);
  };

  for (const combo of combinations) {
    const frameClass = AIRFRAME[combo.selection.airframe];
    if (!frameClass) {
      skipped.add(combo.selection.airframe);
      continue;
    }
    const profile = profileFor(frameClass, combo.selection.cells as CellCount);

    for (const [theirCategory, names] of Object.entries(combo.parts)) {
      const category = CATEGORY[theirCategory];
      if (category) {
        for (const name of names) add(category, profile, undefined, name);
        continue;
      }
      if (theirCategory !== "videoSystems") continue;

      for (const entry of names) {
        if (combo.selection.videoSystem === "Analog") {
          const { vtx, camera } = splitAnalogPair(entry);
          if (vtx) add("vtx", profile, "analog", vtx);
          if (camera) add("camera", profile, "analog", camera);
          continue;
        }
        // Digital: one air unit, and which brand's system it belongs to is read from its own name.
        const family = readVideoFamily(entry);
        if (family && family !== "analog") add("vtx_cam_combo", profile, family, entry);
      }
    }
  }

  if (skipped.size) console.log(`  (skipped airframes with no class here: ${[...skipped].join(", ")})`);
  return targets;
}

// ── Finding each named product ──────────────────────────────────────────────────────────────

/** The brand is the first word of the name; `isListingOf` derives the model numbers itself. */
function brandOf(name: string): string {
  return name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)[0] ?? "";
}

/**
 * The best listing OF this product that also fits this class.
 *
 * The class check is not redundant with the name. `requiredTokens` deliberately does not require a
 * KV rating, because one real listing often covers several KV variants — right when the product is
 * already known, wrong here, where it let "EMAX ECO II 2306 2400KV 3-4S" answer to a name on the
 * 6S 1700-1950KV list. Matching the name says WHICH product; `fitsClass` says whether this listing
 * of it belongs on this build, and it also brings the rating, self-naming and part-kind gates.
 */
function bestListingOf(
  name: string,
  category: PartCategory,
  target: Target,
  pool: ProductListing[]
): ProductListing | null {
  const brand = brandOf(name);
  // Two tiers, as the live pipeline uses: a listing whose subject IS the product beats one that
  // only mentions it as what it fits.
  for (const direct of [true, false]) {
    const named = pool.filter((l) => isListingOf(l.title, name, [brand], { direct }));
    const { kept } = sanitizeHardware(named, category);
    const usable = kept.filter((l) => fitsClass(l, category, { profile: target.profile, videoFamily: target.videoFamily }));
    if (usable.length) {
      return [...usable].sort(
        (a, b) =>
          Number(b.inStock) - Number(a.inStock) ||
          trustedRating(b) - trustedRating(a) ||
          a.price.amount - b.price.amount
      )[0];
    }
  }
  return null;
}

// ── Run ─────────────────────────────────────────────────────────────────────────────────────

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main() {
  const file = flag("file");
  if (!file) {
    console.error('Pass the combinations file: npm run catalog:import -- --file "C:/path/to/file.json"');
    process.exitCode = 1;
    return;
  }
  const dryRun = process.argv.includes("--dry-run");
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as { validCombinations?: Combination[] };
  const combinations = data.validCombinations ?? [];

  const pool = cachedSearchProducts({ includeExpired: true })
    .map(toListing)
    .filter((l): l is ProductListing => l !== null);

  // The store caches parsed lists; this script reads them to top up and then rewrites them.
  forgetCatalogCache();
  const targets = collectTargets(combinations);
  console.log(
    `${combinations.length} combinations · ${targets.size} lists · ${pool.length} saved listings${dryRun ? " · dry run" : ""}`
  );

  const generatedAt = new Date().toISOString();
  let written = 0;
  let namesSeen = 0;
  let namesFound = 0;
  const unresolved: string[] = [];

  const ordered = [...targets.values()].sort((a, b) =>
    `${a.category}/${a.key}`.localeCompare(`${b.category}/${b.key}`)
  );

  for (const target of ordered) {
    const found: Array<{ name: string; listing: ProductListing }> = [];
    const taken = new Set<string>();

    for (const name of target.names) {
      namesSeen++;
      const listing = bestListingOf(name, target.category, target, pool);
      if (!listing) {
        unresolved.push(name);
        continue;
      }
      // Two names resolving to one listing is one product wearing two hats.
      if (taken.has(listing.id)) continue;
      taken.add(listing.id);
      namesFound++;
      found.push({ name, listing });
    }

    if (found.length === 0) {
      console.log(`  · ${target.category}/${target.key} — 0 of ${target.names.size} names found`);
      continue;
    }

    found.sort(
      (a, b) => trustedRating(b.listing) - trustedRating(a.listing) || a.listing.price.amount - b.listing.price.amount
    );

    const entries: CatalogEntry[] = found.slice(0, 5).map(({ name, listing }, i) => ({
      rank: i + 1,
      model: name,
      why:
        `On the curated parts list for a ${target.profile.frameLabel} ${target.profile.cells} build. ` +
        `${listing.rating}★ from ${listing.ratingsCount} ratings.`,
      listing,
      photoCheck: null, // Nothing looked at it.
    }));

    /**
     * Top up from whatever was already there rather than replacing it.
     *
     * A curated list is better evidence per part, but it is often shorter — only one of the five
     * 7" propellers on it is sold on Amazon US. Overwriting would trade three working parts for
     * one better-sourced one, so the curated entries go first and the existing ones fill the rest.
     */
    const existing = readCatalogList(target.category, target.key);
    const takenListings = new Set(entries.map((e) => e.listing.id));
    let toppedUp = 0;
    for (const old of existing?.entries ?? []) {
      if (entries.length >= 5) break;
      if (takenListings.has(old.listing.id)) continue;
      takenListings.add(old.listing.id);
      entries.push({ ...old, rank: entries.length + 1 });
      toppedUp++;
    }

    // Every entry curated → the list can claim it. Mixed → the weaker, still-true description:
    // both kinds were matched out of the saved listings, and neither was photo-checked.
    const allCurated = toppedUp === 0;

    const list: CatalogList = {
      category: target.category,
      key: target.key,
      requirements: scopedRequirements(describeProfile(target.profile, target.category), target.category)
        .concat(
          target.videoFamily
            ? [
                target.videoFamily === "analog"
                  ? "Video: analog"
                  : `Video: ${target.videoFamily.toUpperCase()} digital`,
                `Air unit bay: ${cameraSizeGroup(target.profile.frameClass)}-class`,
              ]
            : []
        ),
      entries,
      generatedAt,
      model: allCurated ? "curated parts list" : "curated parts list + saved listings",
      source: allCurated ? "curated" : "cache",
    };

    if (!dryRun) {
      const out = catalogPath(target.category, target.key);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, `${JSON.stringify(list, null, 2)}\n`, "utf8");
    }
    written++;
    const topUp = toppedUp ? ` + ${toppedUp} kept` : "";
    console.log(
      `  ✓ ${target.category}/${target.key} — ${entries.length}/5 (${found.length} of ${target.names.size} names${topUp})`
    );
  }

  console.log(
    `\n${written} lists ${dryRun ? "would be written" : "written"} · ${namesFound} of ${namesSeen} named products found on Amazon`
  );
  if (unresolved.length) {
    const unique = [...new Set(unresolved)];
    console.log(`\n${unique.length} products have no listing in the saved pool (a live search would be needed):`);
    for (const name of unique.slice(0, 30)) console.log(`  - ${name}`);
    if (unique.length > 30) console.log(`  … and ${unique.length - 30} more`);
  }
}

main();
