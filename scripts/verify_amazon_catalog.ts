/**
 * Catalog verification — the autonomous audit for the listing/recommendation engine.
 *
 * Runs `npx tsc --noEmit` first, then asserts the catalog guarantees against REAL cached
 * Amazon responses (.cache/amazon/responses.json) plus fixtures. Deliberately spends ZERO API
 * credits: the Rainforest key is on a small trial budget, and a repair loop that re-runs after
 * every fix would drain it in a couple of cycles. The data is still genuinely from the live
 * API — it was captured from it — so the assertions are meaningful, not synthetic.
 *
 * Usage:  npm run verify:catalog
 */
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { sanitizeHardware, inferStackCapability, auditImage } from "../src/lib/catalog/hardwareSanitizer";
import { matchesVideoSystem } from "../src/lib/catalog/videoSystem";
import { isListingOf, keepOnBrand } from "../src/lib/ai/partPicks";
import os from "os";
import { describeProfile, everyBuildClass, listKeyFor, profileFor } from "../src/lib/catalog/buildProfiles";
import { catalogPicksFor, forgetCatalogCache } from "../src/lib/catalog/catalogStore";
import { readWholeCatalog } from "../src/lib/catalog/catalogAudit";
import { KV_RANGE_BY_FRAME_AND_CELL, MAX_PROP_INCH_BY_FRAME } from "../src/lib/compatibility/lookupTables";
import type { CellCount, FrameSizeClass } from "../src/types/taxonomy";
import { enforceCatalogCount, MIN_ITEMS, MAX_ITEMS } from "../src/lib/catalog/countEnforcer";
import { inferPackQuantity, UNITS_PER_QUAD } from "../src/lib/catalog/packQuantity";
import { inferBladeCount, REQUIRED_BLADES } from "../src/lib/catalog/bladeCount";
import { isGenuineBrand, matchBrand, limitPerPreferredBrand } from "../src/lib/catalog/brandPreference";
import { recommend } from "../src/lib/build/recommendation";
import { filterParts } from "../src/lib/filters";
import { SIZE_CLASSES } from "../src/types/parts";
import type { SizeClass } from "../src/types/parts";
import type { ProductListing } from "../src/types/product";
import type { PartCategory } from "../src/types/taxonomy";

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.log(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`);
  }
}

// ── Step A: compilation ────────────────────────────────────────────────────────────────────
console.log("\nSTEP A — compilation");
try {
  execSync("npx tsc --noEmit", { cwd: process.cwd(), stdio: "pipe" });
  check("npx tsc --noEmit is clean", true);
} catch (err) {
  const out = (err as { stdout?: Buffer }).stdout?.toString() ?? String(err);
  check("npx tsc --noEmit is clean", false, out.split("\n").slice(0, 5).join("\n      "));
}

// ── Corpus: real cached Amazon listings ────────────────────────────────────────────────────
const cachePath = path.join(process.cwd(), ".cache/amazon/responses.json");
if (!fs.existsSync(cachePath)) {
  console.error("\nNo cached Amazon responses found — run the app once to populate .cache/amazon.");
  process.exit(1);
}
const cache = JSON.parse(fs.readFileSync(cachePath, "utf8")) as Record<string, unknown>;

function asListing(raw: { asin?: string; title: string; imageUrl?: string; price?: { amount: number } }): ProductListing {
  return {
    id: `amazon-${raw.asin ?? Math.random().toString(36).slice(2)}`,
    providerId: "amazon",
    title: raw.title,
    // NOT the word "placeholder": auditImage rejects placeholder URLs, so a fixture using one
    // is dropped on its image before any rule under test runs — which silently turns every
    // "this must be rejected" assertion into a pass for the wrong reason.
    imageUrl: raw.imageUrl ?? "https://m.media-amazon.com/images/I/71aBcDeFgH.jpg",
    price: { amount: raw.price?.amount ?? 19.99, currency: "USD" },
    purchaseUrl: `https://www.amazon.com/dp/${raw.asin ?? "X"}`,
    seller: { name: "Amazon", verified: false },
    inStock: true,
    matchedSpec: {},
    fetchedAt: new Date().toISOString(),
  };
}

const allListings: ProductListing[] = [];
for (const entry of Object.values(cache)) {
  const arr = Array.isArray(entry) ? entry : ((entry as { value?: unknown[] }).value ?? []);
  for (const it of arr as Array<{ title?: string }>) {
    if (it?.title) allListings.push(asListing(it as Parameters<typeof asListing>[0]));
  }
}
// Dedupe by id: Amazon repeats ASINs across pages.
const corpus = [...new Map(allListings.map((l) => [l.id, l])).values()];
console.log(`\ncorpus: ${corpus.length} real cached Amazon listings`);

/** Route a listing to the category it plausibly belongs to, so we never test a motor title
 *  against the frame filter (which cannot happen in the real app). */
function categoryOf(title: string): PartCategory | null {
  if (/\bprop(eller)?s?\b|\bblades?\b/i.test(title)) return "props";
  if (/\bmotors?\b/i.test(title)) return "motor";
  if (/\bframes?\b|\bchassis\b/i.test(title)) return "frame";
  if (/\b(flight controller|fc|esc|stack|aio)\b/i.test(title)) return "aio_fc_esc";
  if (/\bvtx\b|\btransmitters?\b|\bair unit\b/i.test(title)) return "vtx";
  if (/\bcameras?\b/i.test(title)) return "camera";
  if (/\bbatter(y|ies)\b|\blipo\b/i.test(title)) return "battery";
  return null;
}

const STEP_CATEGORIES: PartCategory[] = ["frame", "motor", "props", "aio_fc_esc", "vtx", "camera", "battery"];

function poolFor(category: PartCategory): ProductListing[] {
  return corpus.filter((l) => categoryOf(l.title) === category);
}

// ── Assertion 1: accessory rejection ───────────────────────────────────────────────────────
console.log("\nASSERTION 1 — zero TPU guards / mounts / canopies survive sanitization");
{
  // Independent oracle: written from scratch, shares no code with hardwareSanitizer.
  // Includes cooling gear and pure mounts: a live walkthrough found an O4 heatsink and a
  // "Camera Gimbal Holder … Bracket" surviving the combo step while this oracle only looked
  // for TPU/guard words, so it passed a step that was visibly wrong in the browser.
  const HARD_ACCESSORY =
    /\btpu\b|\bcanopy\b|\bguards?\b|\bprotectors?\b|\bbumpers?\b|\b3d[\s-]?print|\bheat ?sinks?\b|\bcooling\b|\bholders?\b|\bbrackets?\b/i;
  // ...but an accessory WORD does not make an accessory LISTING. A real frame that ships with
  // printed extras says "3D prints" in its title and is still a frame. The oracle therefore
  // condemns only when the title never names the category's own product.
  const PRODUCT_NOUN: Partial<Record<PartCategory, RegExp>> = {
    frame: /\bframes?\b|\bchassis\b/i,
    motor: /\bmotors?\b/i,
    vtx: /\bvtx\b|\btransmitters?\b|\bair units?\b/i,
    camera: /\bcameras?\b|\bcam\b/i,
    vtx_cam_combo: /\bair units?\b|\bvtx\b/i,
    aio_fc_esc: /\bflight controllers?\b|\bstacks?\b|\baio\b/i,
    battery: /\bbatter(y|ies)\b|\blipo\b/i,
  };
  for (const category of ["frame", "vtx", "camera", "motor", "vtx_cam_combo", "aio_fc_esc", "battery"] as PartCategory[]) {
    const pool = poolFor(category);
    const { kept } = sanitizeHardware(pool, category);
    const noun = PRODUCT_NOUN[category];
    const leaks = kept.filter((l) => HARD_ACCESSORY.test(l.title) && !(noun && noun.test(l.title)));
    check(
      `${category}: no accessory survivors (pool=${pool.length}, kept=${kept.length})`,
      leaks.length === 0,
      leaks.slice(0, 3).map((l) => l.title.slice(0, 80)).join("\n      ")
    );
  }
}

// ── Assertion 2: stack completeness ────────────────────────────────────────────────────────
console.log("\nASSERTION 2 — zero standalone ESCs in the Flight Stack step");
{
  const pool = poolFor("aio_fc_esc");
  const { kept, rejected } = sanitizeHardware(pool, "aio_fc_esc");
  const incomplete = kept.filter((l) => {
    const cap = inferStackCapability(l.title);
    return !cap.hasFC || !cap.hasESC;
  });
  check(
    `every survivor has FC AND ESC (pool=${pool.length}, kept=${kept.length})`,
    incomplete.length === 0,
    incomplete.slice(0, 3).map((l) => l.title.slice(0, 80)).join("\n      ")
  );
  const escOnly = rejected.filter((r) => r.code === "NOT_A_COMPLETE_STACK");
  check(`standalone boards actually rejected (${escOnly.length} dropped)`, escOnly.length > 0,
    "expected at least one ESC-only or FC-only listing to be caught");
}

// ── Assertion 2a: stacks are stacks ────────────────────────────────────────────────────────
console.log("\nASSERTION 2a — stack step excludes bare FCs, bare ESCs and whole drones");
{
  // A standalone FC advertising its BEC as "5V 2A" must not read as having ESCs.
  check("bare FC with a BEC amperage is NOT a stack",
    inferStackCapability("Matek F405 Flight Controller 5V 2A BEC Barometer").hasESC === false,
    `got hasESC=${inferStackCapability("Matek F405 Flight Controller 5V 2A BEC Barometer").hasESC}`);
  check("AIO + amperage IS a stack", inferStackCapability("F405 AIO 40A Flight Controller 3-6S").hasESC === true);
  check("explicit 4-in-1 ESC IS a stack", inferStackCapability("F722 FC with 60A 4-in-1 ESC").hasESC === true);
  check("bare ESC has no FC", inferStackCapability("BLHeli_S 45A 4-in-1 ESC 30x30").hasFC === false);

  const pool = poolFor("aio_fc_esc");
  const { kept, rejected } = sanitizeHardware(pool, "aio_fc_esc");
  const drones = kept.filter((l) => /\bpnp\b|\bbnf\b|\brtf\b|\bpocket drone\b|\bwhoop drone\b/i.test(l.title));
  check(`no complete drones survive the stack step (kept=${kept.length})`, drones.length === 0,
    drones.slice(0, 3).map((l) => l.title.slice(0, 78)).join("\n      "));
  check(`complete aircraft actually rejected somewhere`,
    rejected.some((r) => r.code === "COMPLETE_AIRCRAFT") || drones.length === 0);
}

console.log("\nASSERTION 2a2 — brand preference: compatible boards promoted, never mislabelled");
{
  // Every one of these is a real title from a live Amazon search for SpeedyBee stacks.
  const compat = [
    "for Speedybee F405 V4 Stack BLS 55A 4-in-1 ESC&FC 30x30 RC for iNAV Betaflight",
    "Compatible For Speedybee, F405 V4 Stack 55A ESC",
    "Drone Parts for SpeedyBee F405 V5 Flight Controller Stack 30x30mm 2-6S",
    "30x30 Flight Controller Stack with BLS 55A 4-in-1 ESC, Compatible with Speedybee F405 V4",
  ];
  for (const t of compat) {
    check(`"compatible with" listing classified as compatible, not genuine: ${t.slice(0, 40)}…`,
      matchBrand(t, "speedybee") === "compatible",
      `got ${matchBrand(t, "speedybee")}`);
    check(`  ...and isGenuineBrand still says false`, isGenuineBrand(t, "speedybee") === false);
  }
  check("a genuine SpeedyBee title IS matched",
    isGenuineBrand("SpeedyBee F405 V4 Stack 55A BLHeli_S 4-in-1 ESC 30x30", "speedybee") === true);
  check("spaced brand spelling is matched",
    isGenuineBrand("Speedy Bee F405 V4 Stack 55A 4-in-1 ESC", "speedybee") === true);

  // Only one preferred-brand listing may occupy a step.
  const mk = (t: string, i: number) => asListing({ title: t, asin: `SB${i}` });
  const many = [
    mk("SpeedyBee F405 V4 Stack 55A 4-in-1 ESC", 1),
    mk("SpeedyBee F405 V3 Stack 50A 4-in-1 ESC", 2),
    mk("SpeedyBee F7 V3 Stack 60A 4-in-1 ESC", 3),
    mk("GEPRC TAKER F722 60A V2 STACK", 4),
  ];
  const limited = limitPerPreferredBrand(many, "aio_fc_esc");
  const sbCount = limited.filter((l) => matchBrand(l.title, "speedybee") !== null).length;
  check(`only one SpeedyBee listing survives the brand cap (got ${sbCount})`, sbCount === 1);
  check("non-preferred brands are untouched by the cap", limited.some((l) => /GEPRC/.test(l.title)));

  // And the recommendation picks it when present.
  const rec = recommend(many, { resolved: "budget", source: "direct" }, "aio_fc_esc");
  check("recommendation prefers the genuine SpeedyBee stack",
    rec !== null && isGenuineBrand(many.find((m) => m.id === rec.listingId)?.title ?? "", "speedybee"));
  // A compatible board IS promoted (user's choice), and beats a cheaper rival under a budget
  // priority — which is what proves the preference fired rather than price deciding it.
  const compatPricey = asListing({ title: "for Speedybee F405 V4 Stack BLS 55A 4-in-1 ESC", asin: "C1", price: { amount: 99 } });
  const rivalCheap = asListing({ title: "GEPRC TAKER F722 60A STACK", asin: "C2", price: { amount: 20 } });
  const recCompat = recommend([compatPricey, rivalCheap], { resolved: "budget", source: "direct" }, "aio_fc_esc");
  check("a SpeedyBee-COMPATIBLE board is promoted over a cheaper rival",
    recCompat?.listingId === compatPricey.id, `picked ${recCompat?.listingId}`);

  // ...but the copy must never present it as SpeedyBee's own product.
  check("compatible-board copy says it is third-party, not SpeedyBee's own",
    /third-party/i.test(recCompat?.explanation ?? "") && /compatible board rather than their own/i.test(recCompat?.explanation ?? ""),
    recCompat?.explanation?.slice(0, 130));
  check("compatible-board copy does NOT claim it is the house pick",
    !/house pick/i.test(recCompat?.explanation ?? ""));

  // A genuine listing outranks a compatible one whenever both are present.
  const genuineCheap = asListing({ title: "SpeedyBee F405 V4 Stack 55A 4-in-1 ESC", asin: "G1", price: { amount: 88 } });
  const recBoth = recommend([compatPricey, genuineCheap, rivalCheap], { resolved: "budget", source: "direct" }, "aio_fc_esc");
  check("genuine SpeedyBee outranks the compatible board", recBoth?.listingId === genuineCheap.id,
    `picked ${recBoth?.listingId}`);
  check("genuine copy DOES claim the house pick", /house pick/i.test(recBoth?.explanation ?? ""));
}

// ── Assertion 2d: the video step holds video hardware only ─────────────────────────────────
console.log("\nASSERTION 2d — video step: no controllers, goggles, action cams or spares");
{
  // Every one of these was live in the video step before this rule existed.
  const leaked: Array<{ title: string; category: PartCategory; why: string }> = [
    { title: "DJI FPV Remote Controller 3", category: "vtx", why: "remote controller" },
    { title: "Original O4 Wide Air Unit for FPV Remote Controller 3 Repair Part | 159° Wide", category: "vtx", why: "repair part" },
    { title: "Original For DJI Neo 2 Digital Transceiver Drone Accessory", category: "vtx", why: "drone accessory" },
    { title: "DJI Goggles 3, FPV Goggles with Stunning Micro-OLED Screens, Immersive Flight", category: "camera", why: "goggles" },
    { title: "DJI Osmo Action 4 Essential Combo, Waterproof Action Camera Vlogging Camera", category: "camera", why: "action camera" },
    { title: "DJI Osmo 360 Standard Combo, 360 Action Camera | 1-Inch 360° Imaging", category: "camera", why: "360 action camera" },
    { title: "Usmile M12 4MP 2.1mm Replacement Lens for DJI Digital FPV Air Unit Camera", category: "camera", why: "bare lens" },
  ];
  for (const { title, category, why } of leaked) {
    const { kept } = sanitizeHardware([asListing({ title, asin: "L1" })], category);
    check(`${category}: rejects ${why} — "${title.slice(0, 40)}…"`, kept.length === 0);
  }

  // ...without taking real FPV video hardware with it.
  const genuine: Array<{ title: string; category: PartCategory }> = [
    { title: "RunCam FPV Camera Nano 4 Mini Cam 800TVL 2.1mm Lens FOV 155 Degree CMOS", category: "camera" },
    { title: "FPV Camera RunCam Phoenix 2 SPV3 - Special Edition Micro Drone Camera with Lens", category: "camera" },
    { title: "HGLRC Zeus350mW VTX 5V 16x16 20x20 25.5x25.5 5.8GHz VTX Betaflight for FPV Drone", category: "vtx" },
    { title: "AKK A1918 5.8G Long Range VTX FPV Transmitter 200mW/400mW/800mW Switchable", category: "vtx" },
    { title: "Original O4 Air Unit Pro 4K FPV Camera & Video Transmission Module for DJI", category: "vtx_cam_combo" },
  ];
  for (const { title, category } of genuine) {
    const { kept } = sanitizeHardware([asListing({ title, asin: "G1" })], category);
    check(`${category}: KEEPS real hardware — "${title.slice(0, 40)}…"`, kept.length === 1);
  }

  // Generic non-drone gear must not reach the video step.
  const offTopic = asListing({ title: "Wireless Audio Transmitter for TV, 3.5mm Bluetooth Adapter", asin: "O1" });
  check("camera/vtx require a drone context", sanitizeHardware([offTopic], "vtx").kept.length === 0);

  // And the live pool must be clean end to end.
  for (const category of ["vtx", "camera"] as PartCategory[]) {
    const { kept } = sanitizeHardware(poolFor(category), category);
    const bad = kept.filter((l) => /\bremote controller\b|\bgoggles?\b|\baction camera\b|\bosmo\b|\bgopro\b|\brepair part\b/i.test(l.title));
    check(`${category}: live pool has no controllers/goggles/action cams (kept=${kept.length})`, bad.length === 0,
      bad.slice(0, 3).map((l) => l.title.slice(0, 74)).join("\n      "));
  }
}

// ── Assertion 2e: every listing is the part its step shops for ─────────────────────────────
console.log("\nASSERTION 2e — part type: no props in frames, no motors in batteries, and so on");
{
  // Each of these came back from the real search for the category it is listed under.
  const wrongPart: Array<{ title: string; category: PartCategory }> = [
    { title: "16pcs HQProp Ethix S5 5x4x3 Smooth FPV Tri-Blade Props RC Drone Quad 5mm Shaft", category: "frame" },
    { title: "EMAX ECOII Series 2207 Brushless Motor for 5\" FPV Drone (2400KV) | 12N14P high torque design", category: "frame" },
    { title: "Axisflying Blackbird V4 6S FPV Brushless Motor 1960/2060KV 5'' Drone Frame (4PCS Black BirdV4 1960KV)", category: "frame" },
    { title: "MAD BSC 2812 925KV 1155KV 4-6S Brushless Motor for RC FPV Drone(925KV)", category: "battery" },
    { title: "SoloGood F405 55A FPV Stack ICM42688P F405 Flight Controller BLHELI_S 55A 4in1 ESC 30.5X30.5mm 2-6S", category: "battery" },
    { title: "Smoke Stopper for FPV Drone: Short-Circuit Protection XT30/ XT60 Lipo Safety Detecting Switch", category: "battery" },
    { title: "ISDT K2 Air Lipo Battery Charger Discharger 2-6S AC 200W DC 500Wx2 20A Dual Channel Smart Charger", category: "battery" },
    { title: "Gemfan Freestyle 6032 6inch 3-Blade Propeller Compatible 2407-2506KV Brushless Motor for FPV Freestyle Drone 8pcs", category: "motor" },
    { title: "HGLRC 60A 6S V1 ESC BLS 2-6S 4in1 M3, Supports DShot600/300/150 Digital Protocols for FPV Racing Drone", category: "motor" },
    { title: "HGLRC Wind5 Lite V2 Frame Kit 195mm for FPV Racing Drone Quad (camouflage)", category: "vtx" },
    { title: "HGLRC RHCP SMA Long Range Antenna FPV Hammer Mini 2.5dBi Super Mini 5.8G for RC Drone (2pcs)", category: "vtx" },
    { title: "M2 Starlight FPV Camera, 1800TVL 0.001Lux Low Light Mini Analog Camera, 168° Super WDR", category: "frame" },
    // The camera list is cameras only — combo units have their own list on the video step.
    { title: "DJI O4 Air Unit Pro for FPV Drone, Digital Transmission System, 15ms Low Latency, 15km Max Range", category: "camera" },
    { title: "AKK KC03 2.8MM 120 Degree 800TVL NTSC Switchable Camera with 600mW FPV Transmitter", category: "camera" },
    { title: "HGLRC SPECTER 15A ELRS AIO 2-4S 4-in-1 M2 AIO FC for FPV drone | 15A ESC, ELRS Receiver, M2 Mounting", category: "rx" },
    { title: "GEPRC Vapor-X5 HD O4 Pro FPV Drone (PNP with GPS)", category: "camera" },
  ];
  for (const { title, category } of wrongPart) {
    const { kept, rejected } = sanitizeHardware([asListing({ title, asin: "W1" })], category);
    check(`${category}: turns away "${title.slice(0, 44)}…" (${rejected[0]?.detail ?? "kept"})`,
      kept.length === 0 && rejected[0]?.code === "WRONG_PART_TYPE");
  }

  // Real parts whose titles NAME other parts — what they fit, include or run on. Each was
  // wrongly turned away by an earlier draft of the reader.
  const rightPart: Array<{ title: string; category: PartCategory }> = [
    { title: "Gemfan Hurricane 51466 Tri-Blade 5 Inch Props 16pcs for 2207 Motors 5 inch Frame", category: "props" },
    { title: "BETAFPV Matrix 1S Brushless Flight Controller G4 3IN1 HD - ELRS | Built-in Serial ELRS RX, 12A ESC", category: "aio_fc_esc" },
    { title: "RC Drone Compatible F411ELRS AIO Flight Controller ICM42688-P OSD BLHELI_S 1-2S 12A 4in1 ESC", category: "aio_fc_esc" },
    { title: "Ultra Light Brushless Flight Control G4 V1.0 Integrated AIO Module Compatible with Air65 and Air75 Drone Frames", category: "aio_fc_esc" },
    { title: "JeeFly Mark4 V2 8inch FPV Racing Drone Frame 367mm Carbon Fiber X-Type 6mm Arms with Lipo Battery Strap", category: "frame" },
    { title: "100mm Micro Carbon Fiber FPV Quadcopter drone Frame for 820 Brushed motor", category: "frame" },
    { title: "jeeflyhobby APEX 5inch FPV Racing Drone Frame + 4pcs 2205 2300KV Brushless Motor 225mm Carbon Fiber", category: "frame" },
    { title: "Tattu R-Line 6S 1300mAh 120C LiPo XT60", category: "battery" },
    { title: "CNHL 6S 1300mAh 22.2V 100C LiPo Battery with XT60 Plug for 5 inch FPV Drone", category: "battery" },
    { title: "Genuine For DJI O4 Air Unit Pro Dual Antenna UHD Digital Video Transmission Module", category: "vtx" },
    { title: "RunCam Phoenix 2 SP V3 FPV Camera 1500TVL for 5.8G VTX", category: "camera" },
    { title: "Rush Tank Ultimate 5.8G 800mW VTX with MMCX Antenna for FPV Drone", category: "vtx" },
    { title: "RadioMaster RP1 ExpressLRS 2.4GHz Nano Receiver with T Antenna", category: "rx" },
  ];
  for (const { title, category } of rightPart) {
    const { rejected } = sanitizeHardware([asListing({ title, asin: "R1" })], category);
    const wrong = rejected.find((r) => r.code === "WRONG_PART_TYPE");
    check(`${category}: keeps "${title.slice(0, 44)}…"`, !wrong, wrong?.detail);
  }

  // And the live pools, routed by the SEARCH that fetched them rather than by title words —
  // routing by title (as poolFor does) can never contain a cross-category leak, which is how
  // props in the frame step went unnoticed. Oracle, independent of partType.ts: a survivor
  // that leads with another part's noun and never names its own is a leak.
  const QUERY_CATEGORY: Array<[RegExp, PartCategory]> = [
    [/air unit camera vtx combo/, "vtx_cam_combo"],
    [/stack|flight controller/, "aio_fc_esc"],
    [/motor/, "motor"],
    [/propeller/, "props"],
    [/frame/, "frame"],
    [/battery/, "battery"],
    [/camera/, "camera"],
  ];
  const OWN_NOUN: Partial<Record<PartCategory, RegExp>> = {
    frame: /\bframes?\b/i,
    motor: /\bmotors?\b|\d\s?kv\b/i,
    props: /\bprop(eller)?s?\b|blade/i,
    aio_fc_esc: /\bflight control|\bfc\b|\besc\b|\bstack\b|\baio\b/i,
    camera: /\bcam(era)?s?\b/i,
    vtx_cam_combo: /\bair units?\b|\bvtx\b|\btransmission\b/i,
    battery: /\bbatter(y|ies)\b|\bmah\b|\blipo\b|\d{3,5}\s?mah/i,
  };
  const FOREIGN_LEAD = /^[^,|(]{0,60}?\b(props?|propellers?|motors?|batter(y|ies)|goggles|chargers?|escs?|flight controllers?)\b/i;
  const byQuery = new Map<PartCategory, ProductListing[]>();
  for (const [key, entry] of Object.entries(cache)) {
    const query = key.split(":")[2] ?? "";
    const category = QUERY_CATEGORY.find(([re]) => re.test(query))?.[1];
    const arr = Array.isArray(entry) ? entry : ((entry as { value?: unknown[] }).value ?? []);
    if (!category) continue;
    for (const it of arr as Array<{ title?: string }>) {
      if (it?.title) (byQuery.get(category) ?? byQuery.set(category, []).get(category)!).push(asListing(it as Parameters<typeof asListing>[0]));
    }
  }
  for (const [category, pool] of byQuery) {
    const { kept } = sanitizeHardware(pool, category);
    const own = OWN_NOUN[category]!;
    const leaks = kept.filter((l) => {
      const lead = l.title.match(FOREIGN_LEAD)?.[1];
      return lead != null && !own.test(lead) && !own.test(l.title);
    });
    check(`${category}: live search results hold only ${category} parts (pool=${pool.length}, kept=${kept.length})`,
      leaks.length === 0, leaks.slice(0, 3).map((l) => l.title.slice(0, 74)).join("\n      "));
  }
}

// ── Assertion 2f: digital builds see DJI only, analog builds see analog only ───────────────
console.log("\nASSERTION 2f — video system: digital shows DJI only, analog shows no digital");
{
  const dji = [
    "DJI O4 Air Unit Pro for FPV Drone, Digital Transmission System, 15ms Low Latency",
    "DJI O3 Air Unit for FPV Drone, Digital Transmission System, 10km Max Range",
    "[Drone Parts] For DJI O3 Air Unit 1080p/100fps H.265 Max Video Transmission",
    "Link Wasp Digital HD VTX 120FPS 4:3 Camera Air Unit",
  ];
  const otherDigital = [
    "CADDXFPV Walksnail Avatar Pro VTX Kit – Low-Light FPV Air Unit",
    "HDZero Freestyle VTX with Antenna",
    "BETAFPV P1 Air Unit HD VTX, 1080P/60FPS, 60ms Low Latency 5KM Long Range",
    "Compatible For Ascent, Lite VTX Kit 1080P/60FPS | Low latency 35ms",
    "HD Digital Camera IMX415 Compatible with Fixed Wing RC Drones OpenIPC VTX(WiFiLink Set)",
  ];
  const analog = [
    "FOXEER FPV Camera Razer Mini V3 1200TVL 1/3\" CMOS Sensor 2.1mm Lens 4:3 PAL/NTSC",
    "5.8G FPV Camera, OSD AIO 800TVL HD Micro FPV Camera NTSC PAL Switchable",
    "TBS Unify PRO32 DP 3W 5.8GHz Video Transmitter for Long Range FPV Pilots",
    "BETAFPV Air Camera with 173° Ultra-Wide FOV 16:9 Aspect Ratio for FPV Drone",
  ];
  for (const t of dji) {
    check(`digital build shows DJI — "${t.slice(0, 40)}…"`, matchesVideoSystem(t, "digital", "none"));
    check(`analog build hides DJI — "${t.slice(0, 40)}…"`, !matchesVideoSystem(t, "analog", "none"));
  }
  for (const t of otherDigital) {
    check(`digital (DJI) build hides non-DJI — "${t.slice(0, 40)}…"`, !matchesVideoSystem(t, "digital", "none"));
    check(`analog build hides digital — "${t.slice(0, 40)}…"`, !matchesVideoSystem(t, "analog", "none"));
  }
  for (const t of analog) {
    check(`analog build shows analog — "${t.slice(0, 40)}…"`, matchesVideoSystem(t, "analog", "none"));
    check(`digital build hides analog — "${t.slice(0, 40)}…"`, !matchesVideoSystem(t, "digital", "none"));
  }
  check("Walksnail goggles make a digital build shop Walksnail instead",
    matchesVideoSystem(otherDigital[0], "digital", "walksnail") && !matchesVideoSystem(dji[0], "digital", "walksnail"));

  // Accessories sold FOR an air unit are not air units.
  const antenna = sanitizeHardware([asListing({ title: "DJI O4 Air Unit Pro Antenna", asin: "A1" })], "vtx_cam_combo");
  check("an antenna titled after the air unit it fits is turned away", antenna.kept.length === 0, antenna.rejected[0]?.detail);
  const withAntenna = sanitizeHardware([asListing({ title: "Rush Tank Ultimate 5.8G 800mW VTX with MMCX Antenna", asin: "A2" })], "vtx");
  check("…but a VTX that ships WITH an antenna is kept", withAntenna.kept.length === 1, withAntenna.rejected[0]?.detail);
  const rcCar = sanitizeHardware([asListing({ title: "DEERC 1:16 Scale RC Cars with 1080P HD FPV Camera, 60 Min Play", asin: "C1" })], "camera");
  check("an RC car with a camera is not a drone camera", rcCar.kept.length === 0);
}

// ── Assertion 2g: a pick's listing is really that product ──────────────────────────────────
console.log("\nASSERTION 2g — Gemini's pick must match the listing's brand and version");
{
  // Every wrong match here was live on the board: the pick said one thing, the listing was another.
  const wrong: Array<[string, string[], string]> = [
    ["TBS Source One V5 Frame Kit", ["tbs", "source"], "TBS Source ONE V4 Wide-Stance X Carbon Fiber 5inch FPV Frame Kits"],
    ["iFlight Nazgul Evoque F5 V2 Frame Kit", ["iflight", "evoque"], "Frame Kit, Compatible with IFlight, Nazgul Evoque F5 V3"],
    ["iFlight XL5 V5 Frame Kit", ["iflight", "xl5"], "iFlight Nazgul5 V3 Nazgul ECO XL5 V1.1 Frame Kit with 5mm for FPV parts"],
    ["GEPRC MARK5 HD Frame Kit", ["geprc", "mark5"], "5 Inch Racing FPV Drone Frame Kit, MARK5 5 inch 225 FPV Carbon Fiber Racing"],
    ["RadioMaster RP1 2.4GHz ELRS Nano Receiver", ["radiomaster", "rp1", "elrs"], "RADIOMASTER RP3 ELRS Receiver 2.4GHz ExpressLRS Nano Receiver FPV RX Module"],
    // A reseller listing that never names the brand is not proof of the brand.
    ["EMAX ECO II 2207 1900KV Motor 4PCS", ["emax", "eco ii", "2207"], "SPARKHOBBY 4PCS Upgrated ECO II Series 2207 1700/1900/2400KV 3-6S for FPV"],
    // "Pro" is the whole difference between these two products.
    ["DJI O4 Air Unit Pro", ["dji", "o4", "pro"], "DJI O4 Air Unit for FPV Drone, 20ms Low Latency, 10km Max Range, 4K/60fps"],
    // A $50 accessory FOR an O3 is not an O3: the product must be the title's subject.
    ["DJI O3 Air Unit", ["dji", "o3"], "for DJI O3 Air Unit for Compatibility for FPV Drone Accessories"],
    ["DJI FPV Air Unit", ["dji", "fpv", "air"], "Compatible With DJI O4 Air Unit Series FPV Drone Digital Transmission Kit"],
  ];
  for (const [model, terms, title] of wrong) {
    check(`"${model.slice(0, 34)}…" does not match "${title.slice(0, 34)}…"`, !isListingOf(title, model, terms));
  }

  // …without becoming so strict that the real listing of the product stops matching.
  const right: Array<[string, string[], string]> = [
    ["RadioMaster RP1 2.4GHz ELRS Nano Receiver", ["radiomaster", "rp1", "elrs"], "RadioMaster 2.4GHz RP1 ELRS FPV Receiver ExpressLRS Nano Receiver Come with 65mm UFL T Antenna"],
    // One listing often covers several KV variants, so a KV is never required.
    ["iFlight XING2 2207 1855KV Motor 4PCS", ["iflight", "xing2", "2207"], "iFlight 4pcs XING2 2207 FPV Brushless Motor 1855KV 6S for FPV Racing Drone"],
    // Mounting size and amperage are quoted inconsistently, so they are never required either.
    ["SpeedyBee F405 V4 55A 30x30 FC ESC Stack", ["speedybee", "f405", "v4"], "SpeedyBee F405 V4 BLS 55A 30x30 Stack Flight Controller"],
    ["Gemfan Cyclone 51466 V2 Tri-Blade Props (Set of 4)", ["gemfan", "51466"], "GEMFAN Cyclone 51466 V2 Propeller 3-Blade 5 inch"],
    // "Set of 4" and "4pcs" are the same pack, so a pack count is never required either.
    ["Gemfan Freestyle 51433 Tri-Blade Props (Set of 4)", ["gemfan", "51433"], "Gemfan Hurricane Durable 51433 3-Blade Propeller (Set of 4) - 5mm - Black"],
    ["Gemfan Cyclone 51466 V2 Tri-Blade Props (Set of 4)", ["gemfan", "51466"], "[20 pcs] GEMFAN 5\" Propeller 51466V2, 5 inch High Performance 3-Blades"],
  ];
  // A "Compatible For …" listing is a weaker match: taken only when nothing names the product
  // directly, so it is not a direct match but is still findable.
  {
    const resale = "Compatible For Speedybee, F405 V4 Stack 55A ESC";
    const model = "SpeedyBee F405 V4 55A 30x30 FC ESC Stack";
    const terms = ["speedybee", "f405", "v4"];
    check("a \"Compatible For …\" listing is not a direct match", !isListingOf(resale, model, terms));
    check("…but is still matched when nothing direct exists", isListingOf(resale, model, terms, { direct: false }));
  }
  for (const [model, terms, title] of right) {
    check(`"${model.slice(0, 34)}…" matches its own listing`, isListingOf(title, model, terms));
  }

  // A DJI step shows DJI's own air units. Caddx Vista and RunCam Link run on DJI's system but
  // are not DJI products, and they were what turned up on a step that says DJI.
  const djiLabel = "DJI air unit (digital camera and video transmitter in one)";
  const mixed = [
    { model: "DJI O4 Air Unit Pro", matchTerms: ["dji", "o4", "pro"] },
    { model: "RunCam Link Wasp Digital HD VTX Kit", matchTerms: ["runcam", "link", "wasp"] },
    { model: "Caddx Vista Polar Digital HD System Kit", matchTerms: ["caddx", "vista", "polar"] },
    { model: "DJI O3 Air Unit", matchTerms: ["dji", "o3"] },
  ];
  const kept = keepOnBrand(mixed, djiLabel).map((p) => p.model);
  check("a DJI step keeps only DJI's own units", kept.length === 2 && kept.every((m) => m.startsWith("DJI")), kept.join(" | "));
  check("a step with no brand in its label keeps every pick", keepOnBrand(mixed, "radio receiver").length === mixed.length);
  // Never empty the step: if Gemini named nothing on-brand, its list still stands.
  check("an all-off-brand list survives the lock", keepOnBrand(mixed.slice(1, 3), djiLabel).length === 2);
}

// ── Assertion 2h: the precomputed catalog ──────────────────────────────────────────────────
console.log("\nASSERTION 2h — catalog: 9 build classes, stable keys, and parts that fit their class");
{
  const classes = everyBuildClass();
  check(`every build class is a real one (${classes.length} of them)`, classes.length === 9,
    classes.map((c) => `${c.frameClass}:${c.cells}`).join(", "));
  check("a whoop is never 6S", !classes.some((c) => c.frameClass === "whoop" && c.cells === "6S"));

  const fiveSix = profileFor("freestyle_5", "6S");
  check("frames and props key on the airframe alone", listKeyFor("frame", { profile: fiveSix }) === "freestyle_5");
  check("motors key on airframe + cells", listKeyFor("motor", { profile: fiveSix }) === "freestyle_5_6S");
  check("a 5\" and a 3\" share a camera list",
    listKeyFor("camera", { profile: fiveSix, videoFamily: "analog" }) ===
      listKeyFor("camera", { profile: profileFor("toothpick_3", "4S"), videoFamily: "analog" }));
  check("a whoop does not share the 5\" camera list",
    listKeyFor("camera", { profile: profileFor("whoop", "1S"), videoFamily: "analog" }) !==
      listKeyFor("camera", { profile: fiveSix, videoFamily: "analog" }));
  check("digital builds get no separate VTX list", listKeyFor("vtx", { profile: fiveSix, videoFamily: "dji" }) === null);
  check("the motor profile carries this class's KV range",
    describeProfile(fiveSix, "motor").some((l) => l.includes("1700") && l.includes("1950")),
    describeProfile(fiveSix, "motor").join(" | "));

  // Serving: a list on disk is returned without any Gemini or Amazon call, and a build priority
  // of "budget" reorders that same list cheapest-first rather than needing its own.
  const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "fpv-catalog-"));
  process.env.FPV_CATALOG_DIR = fixtureDir;
  fs.mkdirSync(path.join(fixtureDir, "motor"), { recursive: true });
  const listing = (id: string, price: number, rating: number, count: number) => ({
    ...asListing({ title: `iFlight XING2 2207 ${id} 4pcs`, asin: id }),
    price: { amount: price, currency: "USD" },
    rating,
    ratingsCount: count,
  });
  fs.writeFileSync(
    path.join(fixtureDir, "motor", "freestyle_5_6S.json"),
    JSON.stringify({
      category: "motor",
      key: "freestyle_5_6S",
      requirements: ["Motor KV: 1700–1950KV for 6S"],
      entries: [
        { rank: 1, model: "A", why: "best all round", listing: listing("AAA", 90, 4.8, 200), photoCheck: { genuine: true, score: 9, note: "ok" } },
        { rank: 2, model: "B", why: "cheapest", listing: listing("BBB", 40, 4.2, 50), photoCheck: null },
      ],
      generatedAt: "2026-09-24T10:00:00.000Z",
      model: "gemini-3.8-flash",
      source: "gemini",
    })
  );
  forgetCatalogCache();
  const query = { category: "motor", freeTextQuery: "", constraints: { frameSizeClass: "freestyle_5", cellCounts: ["6S"] } } as never;
  const byRating = catalogPicksFor(query, false);
  const byPrice = catalogPicksFor(query, true);
  check("a generated list is served straight from disk", byRating?.picks.length === 2);
  check("rank 1 is the recommendation by default", byRating?.recommendedListingId === "amazon-AAA");
  check("a budget build gets the same list, cheapest first", byPrice?.recommendedListingId === "amazon-BBB");
  check("the list says when it was checked", byRating?.checkedAt === "2026-09-24T10:00:00.000Z");
  // Provenance travels with the list: the page credits Gemini only for a list Gemini chose.
  check("a Gemini-built list is served as catalog-sourced", byRating?.source === "catalog");
  // A cache-built list was never seen by Gemini and has no photo check. Serving it as "catalog"
  // would make the page say "picked by Gemini · photos checked" over parts nothing vouched for.
  fs.writeFileSync(
    path.join(fixtureDir, "motor", "freestyle_5_6S.json"),
    JSON.stringify({
      category: "motor",
      key: "freestyle_5_6S",
      requirements: ["Motor KV: 1700–1950KV for 6S"],
      entries: [{ rank: 1, model: "A", why: "best rated that fits", listing: listing("AAA", 90, 4.8, 200), photoCheck: null }],
      generatedAt: "2026-09-26T10:00:00.000Z",
      model: "app compatibility rules",
      source: "cache",
    })
  );
  forgetCatalogCache();
  const fromCache = catalogPicksFor(query, false);
  check("a cache-built list is never credited to Gemini", fromCache?.source === "cache");
  check("a cache-built list carries no photo check", fromCache?.picks.every((p) => p.photoCheck === null) === true);

  delete process.env.FPV_CATALOG_DIR;
  fs.rmSync(fixtureDir, { recursive: true, force: true });
  forgetCatalogCache();

  // The compatibility guarantee, asserted against whatever has actually been generated: every
  // stored part must still pass the gates and its class's own numbers. Vacuous until the
  // generator has run, and the check that catches drift the moment it has.
  const stored = readWholeCatalog();
  console.log(`  (catalog holds ${stored.length} generated lists)`);
  for (const list of stored) {
    const listings = list.entries.map((e) => e.listing);
    const { kept } = sanitizeHardware(listings, list.category);
    check(`${list.category}/${list.key}: every stored part still passes the hardware gates`,
      kept.length === listings.length,
      listings.filter((l) => !kept.includes(l)).map((l) => l.title.slice(0, 60)).join(" | "));

    const [frameClass, cells] = list.key.split("_") as [FrameSizeClass, CellCount];
    const kvRange = KV_RANGE_BY_FRAME_AND_CELL[frameClass]?.[cells];
    if (list.category === "motor" && kvRange) {
      const outOfRange = list.entries.filter((e) => {
        const kv = e.listing.matchedSpec?.kv;
        return kv != null && (kv < kvRange.min || kv > kvRange.max);
      });
      check(`${list.key}: every motor's KV is inside ${kvRange.min}–${kvRange.max}KV`, outOfRange.length === 0,
        outOfRange.map((e) => `${e.model} ${e.listing.matchedSpec?.kv}KV`).join(", "));
    }
    if (list.category === "props" && MAX_PROP_INCH_BY_FRAME[list.key as FrameSizeClass]) {
      const max = MAX_PROP_INCH_BY_FRAME[list.key as FrameSizeClass];
      const tooBig = list.entries.filter((e) => (e.listing.matchedSpec?.propSizeInch ?? 0) > max);
      check(`${list.key}: no propeller is larger than ${max}"`, tooBig.length === 0);
    }
  }
}

// ── Assertion 2b: full sets ────────────────────────────────────────────────────────────────
console.log("\nASSERTION 2b — motors and props always ship a full set of 4");
{
  // Independent oracle: an explicit single/pair marker anywhere in a surviving title is a
  // failure, regardless of how the parser reasoned about it.
  const EXPLICIT_UNDER = /\b1\s*-?\s*(?:pc|pcs|piece)\b|\(1\s*pc|\b1\s*pair\b|\b2\s*-?\s*(?:pc|pcs|pieces)\b/i;
  for (const category of ["motor", "props"] as PartCategory[]) {
    const pool = poolFor(category);
    const { kept, rejected } = sanitizeHardware(pool, category);

    const underSets = kept.filter((l) => {
      const q = inferPackQuantity(l.title).quantity;
      return q === null || q < UNITS_PER_QUAD;
    });
    check(
      `${category}: every survivor ships >= ${UNITS_PER_QUAD} (pool=${pool.length}, kept=${kept.length})`,
      underSets.length === 0,
      underSets.slice(0, 3).map((l) => l.title.slice(0, 78)).join("\n      ")
    );

    const oracleLeaks = kept.filter((l) => EXPLICIT_UNDER.test(l.title));
    check(
      `${category}: no explicit single/pair listings survive`,
      oracleLeaks.length === 0,
      oracleLeaks.slice(0, 3).map((l) => l.title.slice(0, 78)).join("\n      ")
    );

    const dropped = rejected.filter((r) => r.code === "INCOMPLETE_SET");
    check(`${category}: incomplete sets actually rejected (${dropped.length} dropped)`, dropped.length > 0,
      "expected at least one single-unit listing to be caught");
  }

  // The parser must not read a model name as a quantity ("SPEEDX4" is not a 4-pack).
  check("model name 'SPEEDX2' is not read as a quantity",
    inferPackQuantity("GEPRC SPEEDX2 2207E 1960KV Motor").quantity === null,
    `got ${inferPackQuantity("GEPRC SPEEDX2 2207E 1960KV Motor").quantity}`);
  check("decimal stator '2306.5' is not read as a quantity",
    inferPackQuantity("FLASH HOBBY Arthur 2306.5 Brushless Motor 1400KV").quantity === null,
    `got ${inferPackQuantity("FLASH HOBBY Arthur 2306.5 Brushless Motor 1400KV").quantity}`);
  check("'4-Pack' is read as 4", inferPackQuantity("RT2207 1960KV 6S Motor, 4-Pack, 5mm Shaft").quantity === 4);
  check("'2 Pairs' is read as 4", inferPackQuantity("Gemfan 5127 Props 2 Pairs CW CCW").quantity === 4);
  check("'12CW + 12CCW' is read as 24", inferPackQuantity("Gemfan Proxy 5127.5 Props, 12CW + 12CCW").quantity === 24);
  check("'1PCS' is read as 1", inferPackQuantity("HGLRC Specter 2306.5 1900KV 1PCS Brushless Motor").quantity === 1);
}

// ── Assertion 2c: tri-blade props ──────────────────────────────────────────────────────────
console.log("\nASSERTION 2c — props are tri-blade only");
{
  const pool = poolFor("props");
  const { kept, rejected } = sanitizeHardware(pool, "props");

  const wrong = kept.filter((l) => inferBladeCount(l.title).blades !== REQUIRED_BLADES);
  check(
    `every surviving prop is ${REQUIRED_BLADES}-blade (pool=${pool.length}, kept=${kept.length})`,
    wrong.length === 0,
    wrong.slice(0, 3).map((l) => l.title.slice(0, 78)).join("\n      ")
  );

  // Independent oracle: any explicit 2-blade wording surviving is a failure.
  const TWO_BLADE = /\b(?:2|bi|two|dual)\s*-?\s*(?:blades?d?|vanes?|impellers?)\b/i;
  const leaks = kept.filter((l) => TWO_BLADE.test(l.title));
  check(`no 2-blade props survive`, leaks.length === 0,
    leaks.slice(0, 3).map((l) => l.title.slice(0, 78)).join("\n      "));

  const dropped = rejected.filter((r) => r.code === "WRONG_BLADE_COUNT");
  check(`wrong-blade props actually rejected (${dropped.length} dropped)`, dropped.length > 0);

  // Parser cases drawn from real titles in the cached corpus.
  check("'3-Blade' reads as 3", inferBladeCount("Gemfan 51466 3-Blade PC Propeller").blades === 3);
  check("'Tri-Blade' reads as 3", inferBladeCount("HQProp Ethix S5 Tri-Blade Props").blades === 3);
  check("'Three Bladed' reads as 3", inferBladeCount("F5 5-Inch Three Bladed Propeller Freestyle").blades === 3);
  check("'3 Impeller' reads as 3", inferBladeCount("16Pairs 5127.5 5-inch 3 Impeller PC Propeller").blades === 3);
  check("'2-Blade' reads as 2", inferBladeCount("2Pairs HQPROP T5X3 Grey 5030 2-Blade PC Propeller").blades === 2);
  check("'2-Vane' reads as 2", inferBladeCount("uxcell Bullnose Propellers 5045 CW CCW 2-Vane").blades === 2);
  check("model triplet '5X4.3X3' reads as 3", inferBladeCount("HQProp Freestyle DP 5X4.3X3V2S Propeller").blades === 3);
  // A two-number code is diameter x pitch and says nothing about blades.
  check("two-number code 'T5X3' is NOT read as a blade count",
    inferBladeCount("HQPROP T5X3 Grey 5030 PC Propeller").blades === null,
    `got ${inferBladeCount("HQPROP T5X3 Grey 5030 PC Propeller").blades}`);
}

// ── Assertion 3: image audit ───────────────────────────────────────────────────────────────
console.log("\nASSERTION 3 — 100% of surviving listings pass the image audit");
{
  for (const category of STEP_CATEGORIES) {
    const pool = poolFor(category);
    if (pool.length === 0) continue;
    const { kept } = sanitizeHardware(pool, category);
    const bad = kept.filter((l) => !auditImage(l).ok);
    check(`${category}: all ${kept.length} survivors have a usable image`, bad.length === 0,
      bad.slice(0, 2).map((l) => l.imageUrl).join("\n      "));
  }
  // The audit must actually reject bad input, not pass everything.
  const broken = asListing({ title: "Test Frame", asin: "X", imageUrl: "https://placehold.co/300" } as never);
  check("audit rejects a placeholder image", !auditImage(broken).ok);
}

// ── Assertion 4: count enforcement ─────────────────────────────────────────────────────────
console.log("\nASSERTION 4 — every step yields at most MAX, and reports any shortfall honestly");
{
  for (const sizeClass of SIZE_CLASSES as readonly SizeClass[]) {
    for (const category of STEP_CATEGORIES) {
      const pool = poolFor(category);
      const sized = filterParts(pool, { sizeClass, category });
      const { kept } = sanitizeHardware(sized, category);
      const enforced = enforceCatalogCount(kept);

      const withinCap = enforced.items.length <= MAX_ITEMS;
      const honest =
        enforced.items.length >= MIN_ITEMS
          ? enforced.shortfall === 0 && enforced.status === "ok"
          : enforced.shortfall === MIN_ITEMS - enforced.items.length && enforced.status === "short";

      check(
        `${sizeClass}/${category}: n=${enforced.items.length} within cap and honestly reported`,
        withinCap && honest,
        `cap=${withinCap} honest=${honest} shortfall=${enforced.shortfall} status=${enforced.status}`
      );
    }
  }
}

// ── Assertion 5: size isolation regression ─────────────────────────────────────────────────
console.log("\nASSERTION 5 — size isolation still holds after sanitization");
{
  // [^\d.] not [^\d]: a decimal size must not be read as its fractional digit. "Gemfan 5226
  // 5.2inch Propeller" is a 5-inch-class prop, but a bare [^\d] let the "2" in "5.2inch"
  // match as "2 inch" and the oracle reported a real 5" prop as a 2" leak.
  const says = (t: string, n: string) =>
    new RegExp(`(?:^|[^\\d.])${n.replace(".", "\\.")}\\s*-?\\s*(?:inch|in\\b|")`, "i").test(t) ||
    new RegExp(`(?:^|[^\\d.])${n}\\s*/`, "i").test(t) ||
    new RegExp(`/\\s*${n}\\b`, "i").test(t) ||
    // The low end of a stated range: "APEX EVO Frame 5-7 Inch" is sold as a 5-inch frame too,
    // and the gate treats a range as covering both ends. Without this the oracle read that
    // frame as 7-inch-only and called a legitimate multi-size listing a leak.
    new RegExp(`(?:^|[^\\d.])${n.replace(".", "\\.")}\\s*[-–]\\s*\\d+(?:\\.\\d+)?\\s*-?\\s*(?:inch|in\\b|")`, "i").test(t);

  for (const category of ["frame", "motor", "props"] as PartCategory[]) {
    const pool = poolFor(category);
    const sized = filterParts(pool, { sizeClass: "5inch", category });
    const { kept } = sanitizeHardware(sized, category);
    const leaks = kept.filter((l) => (says(l.title, "7") || says(l.title, "2")) && !says(l.title, "5"));
    check(`${category}: no out-of-class survivors in a 5" build (kept=${kept.length})`, leaks.length === 0,
      leaks.slice(0, 2).map((l) => l.title.slice(0, 80)).join("\n      "));
  }
}

// ── Result ─────────────────────────────────────────────────────────────────────────────────
console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log("\nFAILURES:");
  failures.forEach((f) => console.log(`  • ${f}`));
  process.exitCode = 1;
}
