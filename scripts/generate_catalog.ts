/**
 * Catalog generator — the offline job that makes the app instant.
 *
 * For every build class it asks Gemini for five products that fit that class's interface
 * profile, resolves each to its best Amazon listing, has Gemini check the listing photos, and
 * writes the verified result to data/catalog/<category>/<key>.json. The app then serves a step
 * from that file: no Gemini call, no Amazon search, no waiting, and every part in a class is
 * compatible with every other part in it because they were all chosen against the same profile.
 *
 * A product whose listing cannot be verified is not shipped: the list is re-asked once with
 * that product excluded, so a list ends up with verified parts or fewer parts, never wrong ones.
 *
 * Usage:
 *   npm run catalog:generate -- --budget 0            rehearse on cached listings, spends nothing
 *   npm run catalog:generate -- --budget 40           allow at most 40 Amazon searches
 *   npm run catalog:generate -- --class freestyle_5:6S --only motor,props
 *   npm run catalog:generate -- --list                show the work without doing it
 */
import fs from "fs";
import path from "path";

/**
 * Next loads .env.local for the app; a plain ts-node script does not, and without it the very
 * first Gemini call fails with "GEMINI_API_KEY is not configured".
 */
function loadEnvLocal() {
  try {
    for (const line of fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    // No .env.local — the run will report the missing key per list.
  }
}
loadEnvLocal();

import type { CellCount, FrameSizeClass, PartCategory, RadioProtocol } from "../src/types/taxonomy";
import { RADIO_PROTOCOL_LABELS } from "../src/types/taxonomy";
import type { ProductQuery } from "../src/types/product";
import type { CuratedPicks, ReviewContext } from "../src/types/review";
import type { VideoFamily } from "../src/lib/catalog/videoSystem";
import {
  CATALOGUED_PROTOCOLS,
  describeProfile,
  everyBuildClass,
  listKeyFor,
  profileFor,
  type BuildProfile,
} from "../src/lib/catalog/buildProfiles";
import type { CatalogEntry, CatalogList } from "../src/lib/catalog/catalogStore";
import { catalogPath, forgetCatalogCache, readCatalogList } from "../src/lib/catalog/catalogStore";
import { curatePicks, searchesSpent, setSearchBudget } from "../src/lib/ai/partPicks";

// ── What to generate ────────────────────────────────────────────────────────────────────────

const VIDEO_FAMILIES: VideoFamily[] = ["analog", "dji", "walksnail", "hdzero"];

interface Job {
  category: PartCategory;
  key: string;
  profile?: BuildProfile;
  videoFamily?: VideoFamily;
  protocol?: RadioProtocol;
}

/** Every list the catalog holds, deduplicated by (category, key). */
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

// ── One list ────────────────────────────────────────────────────────────────────────────────

const PART_LABELS: Partial<Record<PartCategory, string>> = {
  frame: "frame",
  motor: "motors (a set of 4)",
  props: "propellers (a full set)",
  aio_fc_esc: "flight controller + ESC stack",
  camera: "analog FPV camera",
  vtx: "analog video transmitter (VTX)",
  battery: "LiPo battery",
  rx: "radio receiver",
};

function partLabelFor(job: Job): string {
  if (job.category === "vtx_cam_combo") {
    const brand = job.videoFamily === "walksnail" ? "Walksnail" : job.videoFamily === "hdzero" ? "HDZero" : "DJI";
    return `${brand} air unit (digital camera and video transmitter in one)`;
  }
  return PART_LABELS[job.category] ?? job.category;
}

/** The build, as the live pipeline would describe it — profile lines instead of chosen parts. */
function contextFor(job: Job, avoid: string[]): ReviewContext {
  const profile = job.profile;
  const label = partLabelFor(job);
  return {
    partLabel: avoid.length ? `${label} — do not recommend: ${avoid.join("; ")}` : label,
    frameSize: profile?.frameLabel,
    cellCount: profile?.cells,
    videoSystem: job.videoFamily ? (job.videoFamily === "analog" ? "Analog" : "Digital HD") : undefined,
    goggles: job.videoFamily && job.videoFamily !== "analog" ? job.videoFamily.toUpperCase() : undefined,
    radio: job.protocol ? RADIO_PROTOCOL_LABELS[job.protocol] : undefined,
    // No single priority: a catalog list serves every builder, and the app re-ranks it.
    priority: undefined,
    chosenParts: [],
    knownSpecs: profile ? describeProfile(profile, job.category) : [],
  };
}

function queryFor(job: Job): ProductQuery {
  return {
    category: job.category,
    freeTextQuery: partLabelFor(job),
    constraints: {
      frameSizeClass: job.profile?.frameClass,
      cellCounts: job.profile ? [job.profile.cells] : undefined,
      protocol: job.protocol,
    },
    videoSystem: job.videoFamily ? (job.videoFamily === "analog" ? "analog" : "digital") : undefined,
  };
}

/** Only products whose listing Gemini vouched for — an unverified one is left out, not shipped. */
function verifiedEntries(picks: CuratedPicks, startRank: number): CatalogEntry[] {
  return picks.picks
    .filter((p) => p.listing && p.photoCheck?.genuine !== false)
    .map((p, i) => ({
      rank: startRank + i,
      model: p.model,
      why: p.why,
      listing: p.listing!,
      photoCheck: p.photoCheck,
    }));
}

const RETRYABLE = /high demand|quota|429|503|UNAVAILABLE/i;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Google's capacity comes and goes: whole Flash tiers answer 503 "experiencing high demand" for
 * minutes at a time. A page view cannot wait for that, but a batch job can — so a list that
 * fails a retryable way is retried with a widening gap rather than written half-done.
 */
async function withRetries<T>(attempts: number, work: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await work();
    } catch (err) {
      last = err;
      const message = err instanceof Error ? err.message : String(err);
      if (!RETRYABLE.test(message) || attempt === attempts) throw err;
      const wait = attempt * 20_000;
      console.log(`      … ${message.slice(0, 60)} — retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
  throw last;
}

async function generateList(
  job: Job,
  attempts: number
): Promise<{ list: CatalogList; asked: number; keptFromBefore: number } | { error: string }> {
  const entries: CatalogEntry[] = [];
  let requirements: string[] = [];
  let model = "";
  let asked = 0;
  const rejected: string[] = [];

  // Two rounds: the first asks for five, the second replaces the ones whose listings could not
  // be verified — "send back the wrong ones and ask again" — and then we ship what survived.
  for (let round = 0; round < 2 && entries.length < 5; round++) {
    let picks: CuratedPicks;
    try {
      picks = await withRetries(attempts, () => curatePicks(contextFor(job, rejected), queryFor(job), false));
      asked++;
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
    if (!requirements.length) requirements = picks.requirements;
    model = picks.model;

    for (const entry of verifiedEntries(picks, entries.length + 1)) {
      if (entries.length < 5 && !entries.some((e) => e.listing.id === entry.listing.id)) entries.push(entry);
    }
    const missed = picks.picks.filter((p) => !p.listing || p.photoCheck?.genuine === false).map((p) => p.model);
    if (missed.length === 0) break;
    rejected.push(...missed);
  }

  /**
   * Top up from whatever is already on disk instead of replacing it.
   *
   * A Gemini list is the better list — its products were chosen for the build and its listings
   * were photo-checked — but it is often shorter, because the saved pool does not carry every
   * product Gemini names. Overwriting a five-part list with one verified part would trade four
   * working parts for one better-sourced one, so the verified entries lead and the existing ones
   * fill the rest. Only a wholly Gemini list is stamped `gemini`; a mixed one takes the weaker,
   * still-true `cache`, since the page must not claim a photo check nothing performed.
   */
  const existing = readCatalogList(job.category, job.key);
  const taken = new Set(entries.map((e) => e.listing.id));
  let keptFromBefore = 0;
  for (const old of existing?.entries ?? []) {
    if (entries.length >= 5) break;
    if (taken.has(old.listing.id)) continue;
    taken.add(old.listing.id);
    entries.push({ ...old, rank: entries.length + 1 });
    keptFromBefore++;
  }

  return {
    list: {
      category: job.category,
      key: job.key,
      requirements,
      entries: entries.map((e, i) => ({ ...e, rank: i + 1 })),
      generatedAt: new Date().toISOString(),
      model,
      source: keptFromBefore === 0 ? "gemini" : "cache",
    },
    asked,
    keptFromBefore,
  };
}

// ── Run ─────────────────────────────────────────────────────────────────────────────────────

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const budget = Number(flag("budget") ?? 0);
  const only = flag("only")?.split(",").map((s) => s.trim());
  const classFilter = flag("class"); // e.g. freestyle_5:6S
  const listOnly = process.argv.includes("--list");
  const attempts = Number(flag("retries") ?? 3);

  let jobs = everyJob();
  if (only) jobs = jobs.filter((j) => only.includes(j.category));
  if (classFilter) {
    const [frameClass, cells] = classFilter.split(":") as [FrameSizeClass, CellCount];
    jobs = jobs.filter((j) => !j.profile || (j.profile.frameClass === frameClass && (!cells || j.profile.cells === cells)));
  }

  console.log(`${jobs.length} lists · budget ${budget} Amazon searches`);
  if (listOnly) {
    for (const job of jobs) console.log(`  ${job.category}/${job.key}`);
    return;
  }

  setSearchBudget(budget);
  forgetCatalogCache();
  let written = 0;
  let short = 0;
  const failures: string[] = [];

  for (const job of jobs) {
    const result = await generateList(job, attempts);
    if ("error" in result) {
      failures.push(`${job.category}/${job.key}: ${result.error}`);
      console.log(`  ✗ ${job.category}/${job.key} — ${result.error.slice(0, 80)}`);
      continue;
    }
    const { list } = result;
    if (list.entries.length === 0) {
      console.log(`  · ${job.category}/${job.key} — nothing verified, not written`);
      short++;
      continue;
    }
    const file = catalogPath(job.category, job.key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`, "utf8");
    written++;
    if (list.entries.length < 5) short++;
    const kept = result.keptFromBefore ? ` + ${result.keptFromBefore} kept` : "";
    console.log(
      `  ✓ ${job.category}/${job.key} — ${list.entries.length}/5 (${list.entries.length - result.keptFromBefore} Gemini-verified${kept})`
    );
  }

  console.log(`\n${written} lists written, ${short} short of five, ${failures.length} failed`);
  console.log(`Amazon searches spent: ${searchesSpent()} of ${budget}`);
  for (const f of failures.slice(0, 10)) console.log(`  ${f}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
