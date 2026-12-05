import { evaluateSpec } from "../src/lib/compatibility/engine";
import { revalidateBuild } from "../src/lib/compatibility/revalidate";
import {
  cellCountChoices,
  flightStyleChoices,
  frameSizeChoices,
  videoStepIsMoot,
  videoSystemChoices,
} from "../src/lib/build/optionAvailability";
import { syncDerivedSkips } from "../src/lib/utils/stepSideEffects";
import { createInitialBuildState } from "../src/types/buildState";
import type { BuildState } from "../src/types/buildState";
import type { PartSpec } from "../src/types/input";
import type { BuildStepId, PartCategory } from "../src/types/taxonomy";
import type { ProductListing } from "../src/types/product";

let pass = 0;
let fail = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`); }
}

function state(overrides: Partial<BuildState> = {}): BuildState {
  return { ...createInitialBuildState(), ...overrides };
}
function listing(id: string, matchedSpec: PartSpec): ProductListing {
  return {
    id, providerId: "curated", title: id,
    imageUrl: "https://placehold.co/300", price: { amount: 10, currency: "USD" },
    purchaseUrl: "https://www.aliexpress.com/item/1005001884237035.html",
    seller: { name: "AliExpress", verified: true }, inStock: true,
    matchedSpec, fetchedAt: "2026-01-01",
  };
}
function ok(s: BuildState, step: BuildStepId, cat: PartCategory, spec: PartSpec) {
  return evaluateSpec(s, step, cat, spec).compatible;
}
function code(s: BuildState, step: BuildStepId, cat: PartCategory, spec: PartSpec) {
  return evaluateSpec(s, step, cat, spec).blockedReasonCodes[0];
}

console.log("\nMOTOR KV — frame class × cell count");
{
  const s5_6s = state({ frameSizeClass: "freestyle_5", cellCount: "6S" });
  const s5_4s = state({ frameSizeClass: "freestyle_5", cellCount: "4S" });
  const whoop1s = state({ frameSizeClass: "whoop", cellCount: "1S" });

  check("5\" 6S accepts 1750KV", ok(s5_6s, "motors", "motor", { kv: 1750 }), true);
  check("5\" 6S rejects 2450KV (that is 4S KV)", code(s5_6s, "motors", "motor", { kv: 2450 }), "KV_OUT_OF_RANGE");
  check("5\" 4S accepts 2450KV", ok(s5_4s, "motors", "motor", { kv: 2450 }), true);
  check("5\" 4S rejects 1750KV (that is 6S KV)", code(s5_4s, "motors", "motor", { kv: 1750 }), "KV_OUT_OF_RANGE");
  check("same KV flips validity with cell count — the core of the rule",
    [ok(s5_4s, "motors", "motor", { kv: 2450 }), ok(s5_6s, "motors", "motor", { kv: 2450 })], [true, false]);
  check("1S whoop accepts 22000KV", ok(whoop1s, "motors", "motor", { kv: 22000 }), true);
  check("1S whoop rejects 1750KV", code(whoop1s, "motors", "motor", { kv: 1750 }), "KV_OUT_OF_RANGE");
  check("abstains when KV unknown", ok(s5_6s, "motors", "motor", {}), true);
}

console.log("\nMOTOR STATOR & CELL RATING");
{
  const s5 = state({ frameSizeClass: "freestyle_5", cellCount: "6S" });
  check("5\" accepts a 2207 stator", ok(s5, "motors", "motor", { statorSize: "2207" }), true);
  check("5\" rejects a 0802 whoop stator", code(s5, "motors", "motor", { statorSize: "0802" }), "STATOR_OUT_OF_RANGE");
  check("6S build rejects a 4S-only motor", code(s5, "motors", "motor", { cellCounts: ["4S"] }), "CELL_COUNT_MISMATCH");
}

console.log("\nMOUNTING PATTERN — strict footprint match");
{
  const with305 = state({ resolvedListings: { frame: listing("f", { mountingPattern: "30.5x30.5" }) } });
  const with20 = state({ resolvedListings: { frame: listing("f", { mountingPattern: "20x20" }) } });

  check("30.5 frame accepts a 30.5 stack", ok(with305, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "30.5x30.5" }), true);
  check("30.5 frame rejects a 20x20 stack", code(with305, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "20x20" }), "MOUNT_MISMATCH");
  check("30.5 frame rejects a 16x16 stack", code(with305, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "16x16" }), "MOUNT_MISMATCH");
  check("20x20 frame accepts a 20x20 stack", ok(with20, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "20x20" }), true);
  check("AIO board fits any frame", ok(with305, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "AIO" }), true);
  check("reads the frame from a picked CARD, not just the search box",
    code(with305, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "25.5x25.5" }), "MOUNT_MISMATCH");
  check("abstains when frame mounting unknown", ok(state(), "fc_esc_stack", "aio_fc_esc", { mountingPattern: "20x20" }), true);

  const err = evaluateSpec(with305, "fc_esc_stack", "aio_fc_esc", { mountingPattern: "20x20" }).blockedReasons[0];
  check("explanation names both patterns", err, "Incompatible: requires 20x20 mounting pattern, your frame uses 30.5x30.5");
}

console.log("\nCAMERA FORM FACTOR & DIGITAL VTX BAY");
{
  const whoop = state({ frameSizeClass: "whoop" });
  const five = state({ frameSizeClass: "freestyle_5" });

  check("whoop accepts a 14mm nano camera", ok(whoop, "camera", "camera", { cameraFormFactor: "nano_14mm" }), true);
  check("whoop rejects a 19mm micro camera", code(whoop, "camera", "camera", { cameraFormFactor: "micro_19mm" }), "CAMERA_FORM_FACTOR_MISMATCH");
  check("5\" accepts a 19mm micro camera", ok(five, "camera", "camera", { cameraFormFactor: "micro_19mm" }), true);

  check("whoop rejects a full-size digital air unit",
    code(whoop, "camera", "vtx_cam_combo", { goggleEcosystem: "dji_o4" }), "VTX_BAY_TOO_SMALL");
  check("whoop accepts a whoop-specific digital unit",
    ok(whoop, "camera", "vtx_cam_combo", { goggleEcosystem: "dji_o3", frameSizeClass: "whoop" }), true);
  check("5\" accepts a full-size digital air unit",
    ok(five, "camera", "vtx_cam_combo", { goggleEcosystem: "dji_o4" }), true);
  check("analog VTX is never bay-limited on a whoop",
    ok(whoop, "vtx", "vtx", { goggleEcosystem: "analog" }), true);
}

console.log("\nDIGITAL VTX — BEC rail");
{
  const with5v = state({
    frameSizeClass: "freestyle_5",
    resolvedListings: { aio_fc_esc: listing("s", { becVoltages: [5] }) },
  });
  const with9v = state({
    frameSizeClass: "freestyle_5",
    resolvedListings: { aio_fc_esc: listing("s", { becVoltages: [5, 9] }) },
  });
  const noBecData = state({ frameSizeClass: "freestyle_5", resolvedListings: { aio_fc_esc: listing("s", {}) } });

  check("5V-only stack rejects a digital air unit",
    code(with5v, "camera", "vtx_cam_combo", { goggleEcosystem: "dji_o4" }), "BEC_VOLTAGE_TOO_LOW");
  check("9V stack accepts a digital air unit",
    ok(with9v, "camera", "vtx_cam_combo", { goggleEcosystem: "dji_o4" }), true);
  check("abstains when the stack publishes no BEC data (never false-rejects)",
    ok(noBecData, "camera", "vtx_cam_combo", { goggleEcosystem: "dji_o4" }), true);
}

console.log("\nPROPS — max size, frame fit, shaft bore");
{
  const five = state({ frameSizeClass: "freestyle_5" });
  const whoop = state({ frameSizeClass: "whoop" });
  check("5\" frame accepts 5\" props", ok(five, "props", "props", { propSizeInch: 5 }), true);
  check("5\" frame accepts smaller 3\" props", ok(five, "props", "props", { propSizeInch: 3 }), true);
  check("5\" frame rejects 7\" props", code(five, "props", "props", { propSizeInch: 7 }), "PROP_TOO_LARGE");
  check("whoop rejects 3\" props", code(whoop, "props", "props", { propSizeInch: 3 }), "PROP_TOO_LARGE");

  const withMotor = state({
    frameSizeClass: "freestyle_5",
    resolvedListings: { motor: listing("m", { shaftDiameterMm: 1.5 }) },
  });
  check("prop bore must match motor shaft",
    code(withMotor, "props", "props", { shaftDiameterMm: 2 }), "SHAFT_MISMATCH");
  check("matching bore passes", ok(withMotor, "props", "props", { shaftDiameterMm: 1.5 }), true);
}

console.log("\nDOWNSTREAM INVALIDATION — changing an earlier step");
{
  // A complete 6S build, then the user switches to 4S.
  const built = state({
    frameSizeClass: "freestyle_5",
    cellCount: "6S",
    resolvedListings: {
      frame: listing("frame", { mountingPattern: "30.5x30.5", frameSizeClass: "freestyle_5" }),
      motor: listing("motor", { kv: 1750, cellCounts: ["6S"], statorSize: "2207" }),
      aio_fc_esc: listing("stack", { mountingPattern: "30.5x30.5", cellCounts: ["6S"] }),
    },
    completedSteps: new Set(["frame", "motors", "fc_esc_stack"] as const),
  });

  const unchanged = revalidateBuild(built);
  check("a consistent build is left completely alone", unchanged.cleared.length, 0);

  const switched = revalidateBuild({ ...built, cellCount: "4S" });
  const clearedCats = switched.cleared.map((c) => c.category).sort();
  check("switching 6S→4S clears the 6S motor and 6S stack", clearedCats, ["aio_fc_esc", "motor"]);
  check("the frame survives (voltage-independent)", !!switched.state.resolvedListings.frame, true);
  check("cleared parts are actually removed", switched.state.resolvedListings.motor, undefined);
  check("their steps reopen so Continue re-gates", switched.state.completedSteps.has("motors"), false);
  check("an untouched step stays complete", switched.state.completedSteps.has("frame"), true);
  check("the user is told what went, with a reason",
    switched.state.invalidatedParts.some((p) => p.category === "motor" && p.reason.includes("KV")), true);
}

console.log("\nDOWNSTREAM INVALIDATION — cascade ordering");
{
  // Frame change invalidates the stack (mounting), which must not then be used to
  // wrongly judge anything downstream of it.
  const built = state({
    frameSizeClass: "freestyle_5",
    cellCount: "6S",
    resolvedListings: {
      frame: listing("frame", { mountingPattern: "20x20" }),
      aio_fc_esc: listing("stack", { mountingPattern: "30.5x30.5", cellCounts: ["6S"] }),
    },
    completedSteps: new Set(["frame", "fc_esc_stack"] as const),
  });
  const r = revalidateBuild(built);
  check("stack cleared when frame mounting no longer matches", r.cleared.map((c) => c.category), ["aio_fc_esc"]);
  check("reason names the mounting mismatch", r.cleared[0].reason.includes("mounting pattern"), true);
}

console.log("\nDOWNSTREAM INVALIDATION — goggles change");
{
  const built = state({
    frameSizeClass: "freestyle_5",
    initialGear: {
      controller: { kind: "none" },
      goggles: { kind: "catalog", item: { id: "g", category: "goggles", displayName: "DJI Goggles 3", specs: { goggleEcosystem: "dji_o4" } } },
    },
    resolvedListings: { vtx_cam_combo: listing("vtx", { goggleEcosystem: "dji_o4" }) },
    completedSteps: new Set(["camera"] as const),
  });
  check("matching ecosystem survives", revalidateBuild(built).cleared.length, 0);

  const swapped: BuildState = {
    ...built,
    initialGear: {
      controller: { kind: "none" },
      goggles: { kind: "catalog", item: { id: "g2", category: "goggles", displayName: "Walksnail", specs: { goggleEcosystem: "walksnail" } } },
    },
  };
  check("switching goggles clears the now-wrong air unit",
    revalidateBuild(swapped).cleared.map((c) => c.category), ["vtx_cam_combo"]);
}

console.log("\nACCESSORIES ARE NEVER AUTO-CLEARED");
{
  const built = state({
    frameSizeClass: "whoop",
    cellCount: "1S",
    resolvedListings: { accessory: listing("bag", { cellCounts: ["6S"] }) },
  });
  check("a 6S battery is not force-removed from a 1S build", revalidateBuild(built).cleared.length, 0);
}

console.log("\nWHICH ANSWERS STAY OPEN (option availability)");
{
  type Choice = { value: string; available: boolean; reason?: string };
  const open = (choices: readonly Choice[]) => choices.filter((c) => c.available).map((c) => c.value);
  // The rules on their own, with catalogue coverage stubbed out; real coverage is tested below.
  const ANY = () => true;

  // Nothing answered yet: everything is open.
  check("all five airframes open before any answer", open(frameSizeChoices(state(), ANY)).length, 5);
  check("all four cell counts open before any answer", open(cellCountChoices(state(), ANY)).length, 4);

  // Forwards: the airframe narrows the packs.
  check("a toothpick offers 2S and 4S", open(cellCountChoices(state({ frameSizeClass: "toothpick_3" }), ANY)), ["2S", "4S"]);
  check("a 7-inch offers only 6S", open(cellCountChoices(state({ frameSizeClass: "long_range_7" }), ANY)), ["6S"]);

  // Backwards: answering cells first must narrow the airframes just as surely. This is the half
  // the questionnaire never enforced, so 6S + toothpick was reachable and had no parts behind it.
  check("6S rules out whoop and toothpick", open(frameSizeChoices(state({ cellCount: "6S" }), ANY)), ["freestyle_5", "long_range_7"]);
  check("1S leaves only the whoop", open(frameSizeChoices(state({ cellCount: "1S" }), ANY)), ["whoop"]);

  // A closed option always explains itself.
  const closed = frameSizeChoices(state({ cellCount: "6S" }), ANY).find((c) => !c.available);
  check("a closed airframe carries a reason", Boolean(closed && closed.reason && closed.reason.length > 10), true);

  // Line of sight.
  check("LOS rules out the 7-inch", open(frameSizeChoices(state({ flightStyle: "LOS" }), ANY)).includes("long_range_7"), false);
  // FPV coverage is injected like ANY above: these test the line-of-sight rule, not the catalogue.
  const anyFpv = () => true;
  check("a 7-inch build cannot be flown line of sight", open(flightStyleChoices(state({ frameSizeClass: "long_range_7" }), anyFpv)), ["FPV"]);
  check("a 5-inch keeps both flight styles", open(flightStyleChoices(state({ frameSizeClass: "freestyle_5" }), anyFpv)), ["FPV", "LOS"]);
  check("FPV closes when no verified build can be flown through goggles",
    flightStyleChoices(state({ frameSizeClass: "freestyle_5" }), () => false).find((c) => c.value === "FPV")?.available, false);
  check("the video step is moot on LOS", videoStepIsMoot(state({ flightStyle: "LOS" })), true);
  check("the video step matters on FPV", videoStepIsMoot(state({ flightStyle: "FPV" })), false);

  // ...and the video steps leave the ladder, then come back when the answer changes.
  const los = syncDerivedSkips(state({ flightStyle: "LOS" }));
  check("LOS skips the video, camera and VTX steps",
    ["video_system", "camera", "vtx"].every((id) => los.skippedSteps.has(id as never)), true);
  const backToFpv = syncDerivedSkips({ ...los, flightStyle: "FPV" });
  check("switching back to FPV restores the camera step", backToFpv.skippedSteps.has("camera"), false);
}

console.log("\nTHE REAL CATALOGUE DECIDES WHAT CAN BE BUILT");
{
  type Choice = { value: string; available: boolean; reason?: string };
  const open = (choices: readonly Choice[]) => choices.filter((c) => c.available).map((c) => c.value);

  // Only answers with a complete verified build behind them are offered; the rest say why.
  check(
    "every airframe class has a verified build",
    open(frameSizeChoices(state())).sort(),
    ["cinewhoop", "freestyle_5", "long_range_7", "toothpick_3", "whoop"]
  );
  // The whoop is open on both: analog (the Matrix 5IN1 II's own VTX) and digital (the plain DJI O4
  // on BetaFPV's Meteor75 Pro). The 7" is DJI digital only (no published analog camera cage), and
  // closed on analog it says which answer opens it.
  const digital = state({ flightStyle: "FPV", videoSystem: "digital" });
  const analog = state({ flightStyle: "FPV", videoSystem: "analog" });
  check("a whoop is open on a digital build (the plain O4)",
    frameSizeChoices(digital).find((c) => c.value === "whoop")?.available, true);
  // Since the shop harvest, 7" frames that state their camera cage exist, so analog 7" is open too.
  check("a 7-inch is open on analog (harvested frames state a camera cage)",
    frameSizeChoices(analog).find((c) => c.value === "long_range_7")?.available, true);
  check("a whoop is open on analog", frameSizeChoices(analog).find((c) => c.value === "whoop")?.available, true);
  check("a 7-inch is open on digital", frameSizeChoices(digital).find((c) => c.value === "long_range_7")?.available, true);
  check("a 5-inch offers the cell counts it has verified builds for",
    open(cellCountChoices(state({ frameSizeClass: "freestyle_5" }))), ["4S", "6S"]);
  check("both video systems are open on a 5-inch 6S FPV build",
    open(videoSystemChoices(state({ frameSizeClass: "freestyle_5", cellCount: "6S", flightStyle: "FPV" }))), ["digital", "analog"]);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
