import { buildSummaryFromState, formatPartsListText } from "../src/lib/build/buildSummary";
import { encodeBuild, decodeBuild, buildShareUrl } from "../src/lib/build/shareLink";
import { formatNecessaryPartsText, necessaryParts, necessaryPartsCost, separateMount } from "../src/lib/build/necessaryParts";
import { UNLISTED_PARTS, VERIFIED_PARTS, chosenParts, revalidateContracts, targetFor } from "../src/lib/compat/catalog";
import { rankForPriority } from "../src/lib/compat/ranking";
import { normalizeLoadedBuild, syncDerivedSkips } from "../src/lib/utils/stepSideEffects";
import { BUILD_STEP_ORDER, migrateStepId } from "../src/types/taxonomy";
import { autoPick } from "../src/lib/build/autoPick";
import { notNeeded, offersFor, pairVerdict, type AnySheet } from "../src/lib/compat/contracts";
import { videoSystemChoices } from "../src/lib/build/optionAvailability";
import { createInitialBuildState as freshBuild } from "../src/types/buildState";
import { createInitialBuildState } from "../src/types/buildState";
import type { BuildState } from "../src/types/buildState";
import type { ProductListing } from "../src/types/product";

let pass = 0;
let fail = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`); }
}

function listing(id: string, title: string, amount: number, matchedSpec?: object): ProductListing {
  return {
    id, providerId: "curated", title,
    imageUrl: "https://placehold.co/300x300",
    price: { amount, currency: "USD" },
    purchaseUrl: `https://www.aliexpress.com/item/100500${id}.html`,
    seller: { name: "AliExpress", verified: true },
    inStock: true,
    matchedSpec: matchedSpec as ProductListing["matchedSpec"],
    fetchedAt: new Date().toISOString(),
  };
}

function stateWith(overrides: Partial<BuildState> = {}): BuildState {
  return { ...createInitialBuildState(), ...overrides };
}

console.log("\nBUILD SUMMARY — aggregation");
{
  const state = stateWith({
    frameSizeClass: "freestyle_5",
    cellCount: "6S",
    resolvedListings: {
      frame: listing("1", "XL5 Frame", 56.09, { mountingPattern: "30.5x30.5", frameSizeClass: "freestyle_5" }),
      aio_fc_esc: listing("2", "BLITZ AIO", 79.99, { mountingPattern: "30.5x30.5", cellCounts: ["4S", "6S"] }),
    },
  });
  const s = buildSummaryFromState(state);
  check("totals the resolved prices", s.totalCost.toFixed(2), "136.08");
  check("total not flagged partial when all priced", s.totalIsPartial, false);
  check("derives nominal voltage from cell count", s.nominalVoltage, 22.2);
  check("maps prop size from frame class", s.propSizeLabel, '5"');
  check("supplies a dry-weight range", s.estimatedDryWeightG, { min: 280, max: 400 });
}

console.log("\nBUILD SUMMARY — mounting verification");
{
  const match = buildSummaryFromState(stateWith({
    resolvedListings: {
      frame: listing("1", "Frame", 50, { mountingPattern: "30.5x30.5" }),
      aio_fc_esc: listing("2", "Stack", 80, { mountingPattern: "30.5x30.5" }),
    },
  }));
  check("matching patterns report compatible", match.mounting.status, "verified");
  check("compatible label", match.mounting.label, "100% Compatible");

  const conflict = buildSummaryFromState(stateWith({
    resolvedListings: {
      frame: listing("1", "Frame", 50, { mountingPattern: "30.5x30.5" }),
      aio_fc_esc: listing("2", "Stack", 80, { mountingPattern: "20x20" }),
    },
  }));
  check("mismatched patterns report conflict", conflict.mounting.status, "conflict");

  const unknown = buildSummaryFromState(stateWith({
    resolvedListings: { frame: listing("1", "Frame", 50, {}) },
  }));
  check("never claims compatible on unknown data", unknown.mounting.status, "unverified");

  const aio = buildSummaryFromState(stateWith({
    resolvedListings: {
      frame: listing("1", "Whoop Frame", 12, { mountingPattern: "AIO" }),
      aio_fc_esc: listing("2", "AIO Board", 25, { mountingPattern: "20x20" }),
    },
  }));
  check("AIO frame accepts any stack", aio.mounting.status, "verified");
}

console.log("\nBUILD SUMMARY — partial pricing");
{
  const state = stateWith({
    selections: { rx: { kind: "freetext", rawText: "My spare ELRS RX", parsed: { input: "", extracted: {}, matches: [], confidence: "low" } } },
    resolvedListings: { frame: listing("1", "Frame", 50, {}) },
  });
  const s = buildSummaryFromState(state);
  check("flags partial total when a part has no price", s.totalIsPartial, true);
  check("still lists the unpriced part", s.parts.some((p) => p.category === "rx"), true);
}

console.log("\nPARTS LIST TEXT");
{
  const s = buildSummaryFromState(stateWith({
    frameSizeClass: "freestyle_5",
    cellCount: "6S",
    resolvedListings: { frame: listing("1", "XL5 Frame", 56.09, { mountingPattern: "30.5x30.5" }) },
  }));
  const text = formatPartsListText(s);
  check("includes the part name", text.includes("XL5 Frame"), true);
  check("has no links: the site names the part, the builder buys it anywhere", /https?:\/\//.test(text), false);
  check("says where the price was seen", text.includes("seen at AliExpress"), true);
  check("includes the total", text.includes("Total: $56.09"), true);
  check("includes power class", text.includes("6S"), true);
}

console.log("\nSHARE LINK — round trip");
{
  const original = stateWith({
    frameSizeClass: "freestyle_5",
    cellCount: "6S",
    currentStepId: "summary",
    completedSteps: new Set(["frame", "motors"] as const),
    resolvedListings: { frame: listing("1", "XL5 Frame", 56.09, { mountingPattern: "30.5x30.5" }) },
  });
  const decoded = decodeBuild(encodeBuild(original));
  check("round-trips cell count", decoded?.cellCount, "6S");
  check("round-trips frame class", decoded?.frameSizeClass, "freestyle_5");
  check("round-trips resolved listing title", decoded?.resolvedListings.frame?.title, "XL5 Frame");
  check("restores completedSteps as a real Set", decoded?.completedSteps instanceof Set, true);
  check("preserves completedSteps contents", Array.from(decoded!.completedSteps).sort(), ["frame", "motors"]);
  check("summary from decoded state matches original total", buildSummaryFromState(decoded!).totalCost.toFixed(2), "56.09");

  const url = buildShareUrl(original, "https://example.com");
  check("share URL points at /build", url.startsWith("https://example.com/build?b="), true);
  check("share URL is URL-safe (no + / =)", /[+/=]/.test(url.split("b=")[1]), false);
}

console.log("\nSHARE LINK — malformed input");
{
  check("null payload returns null", decodeBuild(null), null);
  check("garbage payload returns null", decodeBuild("!!!not-base64!!!"), null);
  check("valid base64 of non-build returns null", decodeBuild(Buffer.from('{"hello":1}').toString("base64")), null);
}

console.log("\nRADIO AND GOGGLES — their own steps, checked by the contract");
{
  const part = (id: string) => {
    const found = VERIFIED_PARTS.find((p) => p.id === id);
    if (!found || !found.listing) throw new Error(`no verified part ${id}`);
    return found;
  };
  /** A build with these verified parts picked on their steps. */
  const withParts = (b: BuildState, partIds: string[]): BuildState => ({
    ...b,
    resolvedListings: Object.fromEntries(partIds.map((id) => [part(id).category, part(id).listing!])),
  });
  const base: BuildState = { ...freshBuild(), frameSizeClass: "freestyle_5", cellCount: "6S", flightStyle: "FPV" };
  const airframe = ["flyfish-volador2-vd5-o4pro", "iflight-xing2-2207-1855kv-4pcs", "gemfan-hurricane-51499", "sologood-f405-55a-stack"];
  const tail = ["radiomaster-rp1", "ovonic-6s-1300-xt60"];
  const digital = withParts({ ...base, videoSystem: "digital" }, [...airframe, "dji-o4-air-unit-pro", ...tail]);
  const analog = withParts({ ...base, videoSystem: "analog" }, [...airframe, "runcam-phoenix2", "hglrc-zeus-nano-350mw", ...tail]);
  const offered = (category: "radio" | "goggles", b: BuildState) =>
    offersFor(category, chosenParts(b), VERIFIED_PARTS, targetFor(b)!).filter((o) => o.blocked === null).map((o) => o.product);

  // Steps shown: radio and goggles are shopped only by a builder who owns none.
  const skipped = (b: BuildState) => syncDerivedSkips(b).skippedSteps;
  check("a builder with no gear is shown the radio step", skipped(analog).has("radio"), false);
  check("and the goggles step", skipped(analog).has("goggles"), false);
  check("both come after the battery and before the summary",
    BUILD_STEP_ORDER.indexOf("battery") < BUILD_STEP_ORDER.indexOf("radio") &&
      BUILD_STEP_ORDER.indexOf("radio") < BUILD_STEP_ORDER.indexOf("goggles") &&
      BUILD_STEP_ORDER.indexOf("goggles") < BUILD_STEP_ORDER.indexOf("summary"), true);
  check("line of sight skips the goggles step", skipped({ ...analog, flightStyle: "LOS" }).has("goggles"), true);

  // Gear the pilot owns is not bought twice — even when the app could not decode which link it
  // speaks. Someone who typed "RadioMaster Boxer" owns a radio.
  const owned: BuildState = {
    ...analog,
    initialGear: {
      controller: { kind: "freetext", rawText: "RadioMaster Boxer", parsed: { input: "RadioMaster Boxer", extracted: {}, matches: [], confidence: "low" } },
      goggles: { kind: "freetext", rawText: "Skyzone 04X", parsed: { input: "Skyzone 04X", extracted: {}, matches: [], confidence: "low" } },
    },
  };
  check("an owned radio skips the radio step", skipped(owned).has("radio"), true);
  check("owned goggles skip the goggles step", skipped(owned).has("goggles"), true);

  // THE BUG THIS REPLACED, ONCE: the summary defaulted to a DJI FPV Remote Controller 3 and offered
  // a Flysky FS-i6X — neither speaks ELRS, so neither could fly a build with an ELRS receiver.
  const rx = part("radiomaster-rp1");
  const radios = offered("radio", digital);
  // Every offered radio either talks to the receiver on the build, or makes it unnecessary — the
  // DJI remote flies through the air unit, and choosing it lets the receiver go (said, not hidden).
  check("every offered radio talks to the receiver on the build, or replaces it",
    radios.length > 0 && radios.every((r) => pairVerdict(r, rx).ok || notNeeded([r]).some((n) => n.category === "rx")), true);
  // The builder's lineup (2026-10-11): Pocket, TX16S MK3, DJI FPV Remote Controller 3.
  check("a DJI build is offered exactly the three radios of the lineup",
    radios.map((r) => r.model).sort().join(", "), ["FPV Remote Controller 3", "Pocket ELRS", "TX16S MK3 ELRS dual band (2.4GHz + 900MHz)"].sort().join(", "));
  check("only three radios are on sale at all", VERIFIED_PARTS.filter((p) => p.category === "radio").length, 3);
  check("the FlySky radio is not one of them", radios.some((r) => r.id === "flysky-fs-i6x-ia10b"), false);

  const airUnit = part("dji-o4-air-unit-pro");
  const djiGoggles = offered("goggles", digital);
  check("every offered goggle shows the air unit's feed", djiGoggles.length > 0 && djiGoggles.every((g) => pairVerdict(g, airUnit).ok), true);
  const analogGoggles = offered("goggles", analog);
  check("analog builds are only offered analog goggles",
    analogGoggles.length > 0 && analogGoggles.every((g) => g.category === "goggles" && g.links.includes("analog")), true);
  check("analog builds get a choice of goggles", analogGoggles.length > 1, true);

  // DJI's other goggles are verified but not sold new on Amazon: never offered to buy, but the
  // goggles step can still say whether each would fit.
  const unlistedIds = UNLISTED_PARTS.map((p) => p.id).sort();
  check("the unlisted parts are DJI's other goggles", unlistedIds, ["dji-fpv-goggles-v2", "dji-goggles-2", "dji-goggles-integra", "dji-goggles-n3"]);
  check("none of them is ever offered", djiGoggles.some((g) => unlistedIds.includes(g.id)), false);
  const fitsAirUnit = (id: string) => pairVerdict(UNLISTED_PARTS.find((p) => p.id === id)!, airUnit).ok;
  check("Goggles N3, 2 and Integra would show the O4 Air Unit Pro", ["dji-goggles-n3", "dji-goggles-2", "dji-goggles-integra"].every(fitsAirUnit), true);
  check("FPV Goggles V2 would not — DJI lists it for the O3 only", fitsAirUnit("dji-fpv-goggles-v2"), false);

  // The digital family is read from the goggles the builder owns.
  const walksnail: BuildState = {
    ...base,
    videoSystem: "digital",
    initialGear: {
      controller: { kind: "none" },
      goggles: { kind: "catalog", item: { id: "wg", category: "goggles", displayName: "Walksnail", specs: { goggleEcosystem: "walksnail" } } },
    },
  };
  const wsTarget = targetFor(walksnail)!;
  const wsOffers = offersFor("vtx_cam_combo", [], VERIFIED_PARTS, wsTarget);
  check("a Walksnail goggles owner is offered a Walksnail air unit",
    wsOffers.some((o) => o.blocked === null && o.product.category === "vtx_cam_combo" && o.product.link === "walksnail"), true);
  check("and never a DJI one",
    wsOffers.some((o) => o.blocked === null && o.product.category === "vtx_cam_combo" && o.product.link !== "walksnail"), false);
  check("so digital video is open for them", videoSystemChoices(walksnail).find((c) => c.value === "digital")?.available, true);

  // Picked on their steps, they are parts of the build like any other.
  const finishedIds = [...airframe, "dji-o4-air-unit-pro", ...tail, "radiomaster-pocket-elrs", "dji-goggles-3"];
  const finished = withParts({ ...base, videoSystem: "digital" }, finishedIds);
  const summary = buildSummaryFromState(finished);
  check("the parts list ends with the radio and goggles", summary.parts.slice(-2).map((p) => p.label), ["Radio Controller", "FPV Goggles"]);
  check("and the total includes them", summary.totalCost, finishedIds.reduce((t, id) => t + part(id).listing!.price.amount, 0));
  check("the copied list names them", formatPartsListText(summary).includes("Radio Controller:"), true);

  // Saying you own a radio after buying one here takes the bought one off the list.
  const nowOwned = revalidateContracts({ ...finished, initialGear: { ...finished.initialGear, controller: owned.initialGear.controller } });
  check("a bought radio is dropped once the builder owns one", nowOwned.state.resolvedListings.radio, undefined);
  check("with the reason", nowOwned.cleared.find((c) => c.category === "radio")?.reason, "You already own a radio");

  // What no step shops for: only the air unit mount, and the Volador includes it.
  check("an analog build needs nothing outside the steps", necessaryParts(analog).map((p) => p.id), []);
  const mount = necessaryParts(digital).find((p) => p.id === "video_mount");
  check("the Volador ships with its O4 Pro mount, so there is nothing to buy", mount?.coveredBy, "Included with your frame");
  check("a covered mount adds nothing to the cost", necessaryPartsCost(necessaryParts(digital)), 0);
  check("copied text says the mount is included",
    formatNecessaryPartsText(necessaryParts(digital)).includes("Air unit mount: Included with your frame"), true);
  check("nothing needed means nothing appended", formatNecessaryPartsText([]), "");

  // The dashboard's verdict comes from the spec sheets. It used to read frame titles, which never
  // state stack holes, and so said "Not verified" on a build the contract had fully checked.
  const verdict = buildSummaryFromState(digital).mounting;
  check("a fully verified build is reported 100% compatible", verdict.status, "verified");
  check("and the verdict names what was checked", /spec sheets/.test(verdict.detail), true);
}

console.log("\nTHE CANOPY — a part of the build, never a note below it");
{
  // 2026-11-15: a DJI mini whoop's canopy sat in a box of its own under everything else and was not
  // in Total Cost, so the build looked like a bare frame with nothing holding the camera.
  const part = (id: string) => {
    const found = VERIFIED_PARTS.find((p) => p.id === id);
    if (!found || !found.listing) throw new Error(`no verified part ${id}`);
    return found;
  };
  const withParts = (b: BuildState, partIds: string[]): BuildState => ({
    ...b,
    resolvedListings: Object.fromEntries(partIds.map((id) => [part(id).category, part(id).listing!])),
  });
  const whoopIds = ["betafpv-meteor75-pro", "dji-o4-air-unit"];
  const whoop = withParts({ ...freshBuild(), frameSizeClass: "whoop", cellCount: "1S", videoSystem: "digital", flightStyle: "FPV" }, whoopIds);
  const need = separateMount(chosenParts(whoop));
  check("the Meteor75 Pro holds the O4 only with a separately sold canopy", Boolean(need?.mount), true);
  const summary = buildSummaryFromState(whoop);
  check("the canopy is a row of the parts list, right under the frame", summary.parts.map((p) => p.label).slice(0, 2), ["Frame", "Canopy (holds the air unit)"]);
  check("with its price and where it was seen", [summary.parts[1].price, Boolean(summary.parts[1].soldBy)], [need?.mount?.price.amount, true]);
  check("and Total Cost counts it", summary.totalCost.toFixed(2),
    (whoopIds.reduce((t, id) => t + part(id).listing!.price.amount, 0) + need!.mount!.price.amount).toFixed(2));
  check("the copied list names it", formatPartsListText(summary).includes(need!.mount!.title), true);

  const volador = withParts({ ...freshBuild(), frameSizeClass: "freestyle_5", cellCount: "6S", videoSystem: "digital", flightStyle: "FPV" }, ["flyfish-volador2-vd5-o4pro", "dji-o4-air-unit-pro"]);
  const vs = buildSummaryFromState(volador);
  check("a frame that ships with the mount gets no canopy row", vs.parts.some((p) => p.label.startsWith("Canopy")), false);
  check("and says the mount is included", vs.parts.find((p) => p.category === "frame")?.specs.includes("Air unit mount included"), true);
}

console.log("\nA WHOOP'S LIST IS COMPLETE, WITH NO BUY LINKS AND NO LINE OF SIGHT (2026-11-16)");
{
  // A whoop board has its receiver (and on analog, often its VTX) built in. Said only in a box
  // under the list, the build read as "it doesn't give me all the parts".
  for (const video of ["digital", "analog"] as const) {
    const picked = autoPick({ ...freshBuild(), frameSizeClass: "whoop", cellCount: "1S", videoSystem: video });
    if ("error" in picked) {
      check(`a ${video} whoop can be picked in one go`, picked.error, "no error");
      continue;
    }
    const s = buildSummaryFromState(picked.state);
    const text = formatPartsListText(s);
    const rx = s.parts.find((p) => p.category === "rx");
    check(`a ${video} whoop lists its receiver, built into another part`, [Boolean(rx?.builtIn), rx?.price], [true, 0]);
    check(`a ${video} whoop has a row for its camera and for its video transmitter`,
      s.parts.some((p) => p.category === "vtx_cam_combo") || (s.parts.some((p) => p.category === "camera") && s.parts.some((p) => p.category === "vtx")), true);
    check(`a ${video} whoop's total counts only what is bought`, s.totalCost.toFixed(2),
      s.parts.filter((p) => !p.builtIn).reduce((t, p) => t + (p.price ?? 0), 0).toFixed(2));
    check(`a ${video} whoop's total is not marked partial by a built-in part`, s.totalIsPartial, false);
    check(`a ${video} whoop's goggles cost what goggles cost, not what a spare does`, (s.parts.find((p) => p.category === "goggles")?.price ?? 0) > 40, true);
    check(`a ${video} whoop's copied list has no links`, /https?:\/\//.test(text), false);
    check(`…and says the receiver is built in`, text.includes("Receiver: Built in"), true);
  }
  check("line of sight is not a step any more", (BUILD_STEP_ORDER as string[]).includes("flight_style"), false);
  check("a build saved on that step carries on at the video question", migrateStepId("flight_style"), "video_system");
  const los = normalizeLoadedBuild({ ...freshBuild(), flightStyle: "LOS", frameSizeClass: "freestyle_5", cellCount: "6S", currentStepId: "summary" });
  check("a saved line-of-sight build becomes an FPV build with its video still to pick", [los.flightStyle ?? null, los.currentStepId], [null, "video_system"]);
}

console.log("\nSMALL BUILDS — something always holds the camera");
{
  // Every small frame, with every camera or air unit the contract lets it take: the frame holds it
  // itself, the camera brings its own canopy, or a canopy is sold for it and added to the build.
  const small = VERIFIED_PARTS.filter((p): p is Extract<AnySheet, { category: "frame" }> =>
    p.category === "frame" && (p.frameClass === "whoop" || p.frameClass === "cinewhoop" || p.frameClass === "toothpick_3"));
  const video = VERIFIED_PARTS.filter((p) => p.category === "camera" || p.category === "vtx_cam_combo");
  const bare: string[] = [];
  let pairs = 0;
  for (const frame of small) {
    for (const v of video) {
      if (!pairVerdict(frame, v).ok) continue;
      pairs++;
      let held = false;
      if (v.category === "vtx_cam_combo") {
        const fit = frame.airUnits.find((u) => u.link === v.link);
        // Named by the frame: its mount is in the box, or sold separately and added to the build. Not
        // named: it fits only with its camera in the frame's own cage (contracts.ts), so the frame holds it.
        held = fit ? Boolean(fit.included || separateMount([frame, v])?.mount) : frame.cameraWidthMm.includes(v.cameraWidthMm);
      } else if (v.category === "camera") {
        const ownCanopy = /canopy/i.test(v.model) || v.sources.some((s) => s.says.some((l) => /supplied with .*canopy/i.test(l)));
        held = frame.cameraWidthMm.length > 0 || (Boolean(frame.namedCameras?.includes(v.id)) && ownCanopy);
      }
      if (!held) bare.push(`${frame.model} + ${v.model}`);
    }
  }
  check(`every small frame + camera/air unit that fits has something holding the camera (${pairs} pairs)`, bare.slice(0, 5), []);
}

console.log("\nPRIORITY — each one recommends a different build, for a reason it states");
{
  type Priority = Parameters<typeof rankForPriority>[1];
  const t = { frameClass: "freestyle_5", cells: "6S", video: "dji" } as const;
  const fitting = (category: "motor" | "aio_fc_esc" | "battery" | "radio") =>
    offersFor(category, [], VERIFIED_PARTS, t).filter((o) => o.blocked === null).map((o) => o.product);
  const top = (category: "motor" | "aio_fc_esc" | "battery" | "radio", priority: Priority) => rankForPriority(fitting(category), priority)[0];
  const pick = (priority: Priority) => (["motor", "aio_fc_esc", "battery", "radio"] as const).map((c) => top(c, priority).part.id).join(" | ");
  const priorities: Priority[] = ["budget", "performance", "durability", "ease_of_build"];
  check("budget, performance, durability and ease recommend four different builds", new Set(priorities.map(pick)).size, 4);

  // The rule, not a product: with a catalogue that grows, the winner changes; the reason must not.
  const most = (category: "aio_fc_esc" | "battery", read: (p: AnySheet) => number) => Math.max(...fitting(category).map(read));
  const esc = (p: AnySheet) => (p.category === "aio_fc_esc" ? p.escContinuousA : 0);
  const c = (p: AnySheet) => (p.category === "battery" ? p.dischargeC : 0);
  const mah = (p: AnySheet) => (p.category === "battery" ? p.mah : 0);
  check("performance picks the stack with the biggest ESC", esc(top("aio_fc_esc", "performance").part), most("aio_fc_esc", esc));
  check("performance picks the highest-discharge battery", c(top("battery", "performance").part), most("battery", c));
  const radio = top("radio", "performance").part;
  check("performance picks a radio that speaks the most links", radio.category === "radio" ? radio.links.length : 0,
    Math.max(...fitting("radio").map((p) => (p.category === "radio" ? p.links.length : 0))));
  check("durability picks the biggest battery", mah(top("battery", "durability").part), most("battery", mah));
  check("and that battery is one a 5\" carries", mah(top("battery", "durability").part) <= 1800, true);
  const cheapest = Math.min(...fitting("battery").map((p) => p.listing!.price.amount));
  check("budget picks the cheapest battery", top("battery", "budget").part.listing!.price.amount, cheapest);
  check("every recommendation says why", top("battery", "performance").why.includes(`${c(top("battery", "performance").part)}C`), true);
}


console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
