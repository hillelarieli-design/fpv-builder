/**
 * THE GUARANTEE, PROVEN — over the real verified catalogue, not synthetic parts.
 *
 * This walks every path a builder can take through the app: at each step it asks `offersFor` —
 * the same function the step UI calls — which parts are pickable, and recurses into every one of
 * them. Two things must hold on every path, with no exceptions:
 *
 *   1. It never ends in an incompatible build. Every pair of parts in every finished build passes
 *      every interface rule.
 *   2. It never gets stuck. No sequence of picks the app offered leads to a later step with
 *      nothing left to pick.
 *
 * Together those are what "everything is always right" means, stated as something a computer can
 * check exhaustively rather than something to hope. If a part added to the catalogue breaks
 * either, this fails and names the build.
 */
import { CATALOGUED_PARTS as CATALOGUED, HAND_VERIFIED_PARTS, UNLISTED_PARTS, VERIFIED_PARTS, chosenParts, revalidateContracts } from "../src/lib/compat/catalog";
import { createInitialBuildState, type BuildState } from "../src/types/buildState";
import {
  categoriesFor,
  completable,
  coveredCategories,
  everyBuild,
  fitsBuild,
  fitsTarget,
  notNeeded,
  offersFor,
  pairVerdict,
  type AnySheet,
  type BuildTarget,
  type ContractCategory,
} from "../src/lib/compat/contracts";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}${detail ? `\n      ${detail}` : ""}`);
  }
}

console.log("\nEVERY VERIFIED PART CARRIES ITS EVIDENCE");
{
  const everyPart = [...VERIFIED_PARTS, ...UNLISTED_PARTS];
  const unsourced = everyPart.filter(
    (p) =>
      p.sources.length === 0 ||
      p.sources.some((s) => !/^https:\/\//.test(s.url) || s.says.length === 0 || s.says.some((q) => !q.trim()))
  );
  check(`all ${everyPart.length} parts cite an https source with a verbatim quote`, unsourced.length === 0,
    unsourced.map((p) => p.id).join(", "));
  const ids = everyPart.map((p) => p.id);
  check("every part id is unique", new Set(ids).size === ids.length);
  const unbuyable = VERIFIED_PARTS.filter((p) => !p.listing);
  check("every part offered has a listing to buy it from", unbuyable.length === 0, unbuyable.map((p) => p.id).join(", "));
  check("a part with no fair listing is only ever shown, never offered", UNLISTED_PARTS.every((p) => !p.listing));
}

/** Follows the app's offers from the first step to the last, down every branch. */
function walkOffers(t: BuildTarget, db: readonly AnySheet[]): { finished: AnySheet[][]; stuck: string[] } {
  const order = categoriesFor(t);
  const finished: AnySheet[][] = [];
  const stuck: string[] = [];
  function step(chosen: AnySheet[], i: number) {
    if (i === order.length) {
      finished.push(chosen);
      return;
    }
    // A whoop board is already the receiver and VTX — the app skips those steps, so the walk does.
    if (coveredCategories(chosen).has(order[i])) {
      step(chosen, i + 1);
      return;
    }
    const pickable = offersFor(order[i], chosen, db, t).filter((o) => o.blocked === null);
    if (pickable.length === 0) {
      stuck.push(`${chosen.map((p) => p.id).join(" → ") || "(start)"} → nothing on ${order[i]}`);
      return;
    }
    for (const o of pickable) step([...chosen, o.product], i + 1);
  }
  step([], 0);
  return { finished, stuck };
}

function conflictsIn(build: AnySheet[]): string[] {
  const found: string[] = [];
  for (let i = 0; i < build.length; i++) {
    for (let j = i + 1; j < build.length; j++) {
      const v = pairVerdict(build[i], build[j]);
      if (!v.ok) found.push(v.reason);
    }
  }
  return found;
}

const TARGETS: Array<{ name: string; t: BuildTarget }> = [
  { name: '5" 6S DJI digital, no gear owned', t: { frameClass: "freestyle_5", cells: "6S", video: "dji" } },
  { name: '5" 4S DJI digital, no gear owned', t: { frameClass: "freestyle_5", cells: "4S", video: "dji" } },
  { name: '5" 6S analog, no gear owned', t: { frameClass: "freestyle_5", cells: "6S", video: "analog" } },
  { name: '5" 4S analog, no gear owned', t: { frameClass: "freestyle_5", cells: "4S", video: "analog" } },
  {
    name: '5" 6S DJI, owns an ELRS radio and DJI goggles',
    t: { frameClass: "freestyle_5", cells: "6S", video: "dji", ownedRadio: "elrs_2_4", ownedGoggles: ["dji_o4", "dji_o4_pro"] },
  },
  { name: '5" 6S line of sight', t: { frameClass: "freestyle_5", cells: "6S", video: "none" } },
  { name: '3" toothpick 4S DJI digital, no gear owned', t: { frameClass: "toothpick_3", cells: "4S", video: "dji" } },
  { name: '3" toothpick 4S analog, no gear owned', t: { frameClass: "toothpick_3", cells: "4S", video: "analog" } },
  { name: "cinewhoop 4S DJI digital, no gear owned", t: { frameClass: "cinewhoop", cells: "4S", video: "dji" } },
  { name: "cinewhoop 4S analog, no gear owned", t: { frameClass: "cinewhoop", cells: "4S", video: "analog" } },
  { name: '7" long range 6S DJI digital, no gear owned', t: { frameClass: "long_range_7", cells: "6S", video: "dji" } },
  { name: "1S whoop analog, no gear owned", t: { frameClass: "whoop", cells: "1S", video: "analog" } },
  { name: "1S whoop DJI O4 digital, no gear owned", t: { frameClass: "whoop", cells: "1S", video: "dji" } },
  {
    name: "1S whoop analog, owns a FlySky radio (its built-in ELRS receiver cannot bind)",
    t: { frameClass: "whoop", cells: "1S", video: "analog", ownedRadio: "flysky_afhds" },
  },
];

console.log(`\n── THE HAND-VERIFIED PARTS (${HAND_VERIFIED_PARTS.length}): EVERY PATH, EVERY BUILD ──`);
for (const { name, t } of TARGETS) {
  console.log(`\n${name.toUpperCase()}`);
  const { finished, stuck } = walkOffers(t, HAND_VERIFIED_PARTS);
  const dirty = finished.map((b) => ({ b, c: conflictsIn(b) })).filter((x) => x.c.length > 0);
  const offTarget = finished.filter((b) => b.some((p) => !fitsTarget(p, t).ok));

  const expectNone = name.includes("cannot bind");
  check(
    expectNone
      ? "no build is offered, rather than a receiver that cannot talk to the radio"
      : `the app can finish this build (${finished.length} complete builds reachable)`,
    expectNone ? finished.length === 0 : finished.length > 0
  );
  if (!expectNone) check("no path through the app's offers gets stuck", stuck.length === 0, stuck.slice(0, 3).join("\n      "));
  check("no finished build has a single incompatible pair", dirty.length === 0,
    dirty[0] ? `${dirty[0].b.map((p) => p.id).join(", ")}: ${dirty[0].c[0]}` : "");
  check("no finished build has a part that does not fit the build's answers", offTarget.length === 0);

  // The walk through offers and a blind enumeration of every compatible build must agree exactly:
  // the app neither hides a valid build nor offers a path to an invalid one.
  const enumerated = [...everyBuild(HAND_VERIFIED_PARTS, t)].map((b) => b.map((p) => p.id).join("|")).sort();
  const walked = finished.map((b) => b.map((p) => p.id).join("|")).sort();
  check("the app's offers reach exactly the valid builds — none hidden, none extra",
    JSON.stringify(enumerated) === JSON.stringify(walked), `enumerated ${enumerated.length}, walked ${walked.length}`);
}

/**
 * THE WHOLE CATALOGUE. With hundreds of parts per step, every build can no longer be listed — a 5"
 * build alone has billions. So the same two promises are checked another way:
 *
 *   - Builds made the way a builder makes them: a seeded random pick among the parts each step
 *     offers, to the last step. Every one must finish (no step ever offers nothing) and every pair
 *     in it must pass every rule.
 *   - The search behind the offers (`completable`, which groups interchangeable parts and fills the
 *     tightest step first) must agree with the plain search the guarantee was first proven with —
 *     part by part, in step order — on every part at every step those builds pass through.
 */
function referenceCompletable(chosen: AnySheet[], remaining: ContractCategory[], db: readonly AnySheet[], t: BuildTarget): boolean {
  if (remaining.length === 0) return true;
  const [next, ...rest] = remaining;
  if (coveredCategories(chosen).has(next)) return referenceCompletable(chosen, rest, db, t);
  for (const p of db) {
    if (p.category === next && fitsBuild(p, chosen, t).ok && referenceCompletable([...chosen, p], rest, db, t)) return true;
  }
  return false;
}

let seed = 20261011;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)];

const ALL_TARGETS: BuildTarget[] = [];
for (const [frameClass, cellsList] of Object.entries({ whoop: ["1S", "2S"], toothpick_3: ["2S", "4S"], freestyle_5: ["4S", "6S"], long_range_7: ["6S"], cinewhoop: ["2S", "4S"] })) {
  for (const cells of cellsList) for (const video of ["analog", "dji", "walksnail", "hdzero", "none"] as const) {
    ALL_TARGETS.push({ frameClass, cells, video } as BuildTarget);
  }
}
ALL_TARGETS.push({ frameClass: "freestyle_5", cells: "6S", video: "dji", ownedRadio: "elrs_2_4", ownedGoggles: ["dji_o4", "dji_o4_pro"] });
ALL_TARGETS.push({ frameClass: "freestyle_5", cells: "4S", video: "analog", ownedRadio: "crossfire" });

console.log(`\n── THE WHOLE CATALOGUE (${VERIFIED_PARTS.length} parts on sale) ──`);
{
  const WALKS = 60;
  let builds = 0;
  let agreed = 0;
  const stuck: string[] = [];
  const dirty: string[] = [];
  const disagree: string[] = [];
  let open = 0;
  for (const t of ALL_TARGETS) {
    const order = categoriesFor(t);
    if (offersFor(order[0], [], VERIFIED_PARTS, t).every((o) => o.blocked !== null)) continue;
    open++;
    for (let w = 0; w < WALKS; w++) {
      const chosen: AnySheet[] = [];
      let ok = true;
      for (let i = 0; i < order.length; i++) {
        if (coveredCategories(chosen).has(order[i])) continue;
        const offers = offersFor(order[i], chosen, VERIFIED_PARTS, t);
        const pickable = offers.filter((o) => o.blocked === null);
        if (pickable.length === 0) {
          stuck.push(`${JSON.stringify(t)}: ${chosen.map((p) => p.id).join(" → ")} → nothing on ${order[i]}`);
          ok = false;
          break;
        }
        // Past the first steps the plain search is quick: check the fast one against it on a few
        // parts here, offered or refused.
        if (chosen.length >= 3) {
          const rest = order.slice(i + 1);
          for (const o of [pick(offers), pick(offers), pick(pickable)]) {
            const fits = fitsBuild(o.product, chosen, t).ok;
            const fast = fits && completable([...chosen, o.product], rest, VERIFIED_PARTS, t);
            const plain = fits && referenceCompletable([...chosen, o.product], [...rest], VERIFIED_PARTS, t);
            if (fast === plain && fast === (o.blocked === null)) agreed++;
            else disagree.push(`${o.product.id} after ${chosen.map((p) => p.id).join(", ")}: fast ${fast}, plain ${plain}, offered ${o.blocked === null}`);
          }
        }
        chosen.push(pick(pickable).product);
      }
      if (!ok) continue;
      builds++;
      const c = conflictsIn(chosen);
      if (c.length || chosen.some((p) => !fitsTarget(p, t).ok)) dirty.push(`${chosen.map((p) => p.id).join(", ")}: ${c[0] ?? "off target"}`);
    }
  }
  check(`${builds} builds made through the app's offers across ${open} open build types never got stuck`, stuck.length === 0, stuck.slice(0, 3).join("\n      "));
  check(`none of the ${builds} has a single incompatible pair or off-target part`, dirty.length === 0, dirty.slice(0, 3).join("\n      "));
  check(`the fast search agrees with the plain one on all ${agreed + disagree.length} parts checked`, disagree.length === 0, disagree.slice(0, 3).join("\n      "));
}

console.log("\nPARTS THE CATALOGUE KEPT OUT STAY OUT");
{
  const byId = (id: string) => VERIFIED_PARTS.find((p) => p.id === id);
  // Cameras now come 14 to 28mm wide: each frame must refuse every camera its cage doesn't list.
  const frames = VERIFIED_PARTS.filter((p) => p.category === "frame");
  const cameras = VERIFIED_PARTS.filter((p) => p.category === "camera");
  const wrongFit = frames.flatMap((f) =>
    cameras
      .filter((c) => f.category === "frame" && c.category === "camera" && !f.namedCameras && !f.cameraWidthMm.includes(c.widthMm) && pairVerdict(f, c).ok)
      .map((c) => `${f.id} + ${c.id}`)
  );
  check(`every frame refuses every camera its cage doesn't take (${frames.length} frames × ${cameras.length} cameras)`, wrongFit.length === 0, wrongFit.slice(0, 3).join(", "));
  // The Volador frames name the DJI O4 Pro; an air unit the frame has no mount for must be
  // refused whatever else fits.
  const frame = byId("flyfish-volador2-vd5-o4pro")!;
  const otherAirUnit = { ...byId("dji-o4-air-unit-pro")!, id: "dji-o3", link: "dji_o3" } as AnySheet;
  check("an air unit the frame has no mount for is refused", !pairVerdict(frame, otherAirUnit).ok);
  // DJI rates the non-Pro O4 at "3.7-13.2 V": it must never be offered on a 4S or 6S build.
  const o4NonPro = { ...byId("dji-o4-air-unit-pro")!, id: "dji-o4-non-pro", cells: [1, 3] } as AnySheet;
  check("a 1S–3S air unit is refused on a 6S build",
    !fitsTarget(o4NonPro, { frameClass: "freestyle_5", cells: "6S", video: "dji" }).ok);
}

console.log("\nNOTHING IS BOUGHT TWICE — WHAT ANOTHER PART IS, OR COMES WITH, IS LEFT OUT AND SAID");
{
  const t: BuildTarget = { frameClass: "freestyle_5", cells: "6S", video: "dji" };
  const radios = VERIFIED_PARTS.filter((p) => p.category === "radio");
  check("three radios are on sale: Pocket, TX16S MK3, DJI FPV Remote Controller 3", radios.length === 3, radios.map((r) => r.model).join(", "));
  const dji = radios.find((r) => r.category === "radio" && r.links.includes("dji_rc3"));
  check("the DJI remote is offered on a DJI digital build", Boolean(dji) && offersFor("radio", [], VERIFIED_PARTS, t).some((o) => o.product === dji && o.blocked === null));
  if (dji) {
    const why = notNeeded([dji]);
    check("with the DJI remote there is no receiver to buy, and the reason is given", why.some((n) => n.category === "rx" && /air unit/.test(n.reason)), JSON.stringify(why));
    // A whole build with the DJI remote in it, made through the app's offers, buys no receiver.
    const order = categoriesFor(t);
    const chosen: AnySheet[] = [];
    let ok = true;
    for (const c of order) {
      if (coveredCategories(chosen).has(c)) continue;
      const pickable = offersFor(c, chosen, VERIFIED_PARTS, t).filter((o) => o.blocked === null).map((o) => o.product);
      const pickPart = c === "radio" ? pickable.find((p) => p === dji) : pickable[0];
      if (!pickPart) {
        ok = false;
        break;
      }
      chosen.push(pickPart);
    }
    check("a whole DJI-remote build completes, with no receiver in it", ok && !chosen.some((p) => p.category === "rx") && conflictsIn(chosen).length === 0,
      chosen.map((p) => p.id).join(", "));
  }
  // Goggles that come with a camera and VTX, on a build that already has a camera: refused, with why.
  const kit = CATALOGUED.filter((p) => p.category === "goggles" && p.includes?.some((i) => i.category === "camera"));
  const camera = VERIFIED_PARTS.find((p) => p.category === "camera");
  check("goggles sold with a camera + VTX are recognised as such", kit.length > 0, "none found");
  if (kit[0] && camera) {
    const v = pairVerdict(kit[0], camera);
    check("…and refused beside a camera the build already has, saying why", !v.ok && /comes with its own camera/.test(v.ok ? "" : v.reason), v.ok ? "allowed" : v.reason);
  }
  // A listing may call the VTX a "Transmitter" (Fat Shark: "Camera & Transmitter Combo").
  const first = (s: string) => { const w = s.split(" ")[0].replace(/[^a-z0-9]/gi, ""); return /^vtx$/i.test(w) ? "vtx|transmitter" : w; };
  const bundles = CATALOGUED.filter((p) => p.includes?.length && p.listing);
  const unread = bundles.filter((p) => !p.includes!.every((i) => new RegExp(first(i.name), "i").test(p.listing!.title.replace(/[^a-z0-9 ]/gi, ""))));
  check(`every bundle's contents are read from the listing actually bought (${bundles.length})`, unread.length === 0, unread.map((p) => p.listing!.title).join(" | "));
}

console.log("\nCHANGING AN EARLIER ANSWER KEEPS THE GUARANTEE");
{
  const part = (id: string) => VERIFIED_PARTS.find((p) => p.id === id)!;
  const ids = ["flyfish-volador2-vd5-o4pro", "iflight-xing-e-pro-2207-1800kv-4pcs", "gemfan-hurricane-51499",
    "sologood-f405-55a-stack", "dji-o4-air-unit-pro", "radiomaster-rp1", "ovonic-6s-1300-xt60"];
  const built: BuildState = {
    ...createInitialBuildState(),
    frameSizeClass: "freestyle_5", cellCount: "6S", flightStyle: "FPV", videoSystem: "digital",
    resolvedListings: Object.fromEntries(ids.map((id) => [part(id).category, part(id).listing!])),
  };
  check("a complete verified 6S build survives settling untouched", revalidateContracts(built).cleared.length === 0);

  // Switch the battery answer to 4S. The 1800KV motors and the 6S pack must go; the 3-6S stack must
  // STAY — the old title-reading pass misread its "2-6S" title as 6S-only and removed it.
  const { state: after, cleared } = revalidateContracts({ ...built, cellCount: "4S" });
  const gone = cleared.map((c) => c.category).sort();
  check("switching 6S to 4S removes exactly the motors and the battery", JSON.stringify(gone) === JSON.stringify(["battery", "motor"]),
    `removed: ${gone.join(", ")}`);
  check("the 3-6S stack stays, as SoloGood's spec says it should", Boolean(after.resolvedListings.aio_fc_esc));
  check("every removal says why", cleared.every((c) => c.reason.length > 10));
  const left = chosenParts(after);
  const clash = left.some((a, i) => left.slice(i + 1).some((b) => !pairVerdict(a, b).ok));
  check("what is left is still compatible pair by pair", !clash);
  check("their steps reopen so the builder re-picks", !after.completedSteps.has("motors") && !after.completedSteps.has("battery"));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
