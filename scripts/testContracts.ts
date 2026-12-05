/**
 * The interface-contract engine, proven on synthetic parts.
 *
 * Synthetic on purpose: these test the LOGIC — that every rule rejects what it should, that the
 * search finds dead ends a step-by-step check would miss, and that every build the engine can
 * produce is clean. Whether the real spec sheets are right is a separate question, answered by
 * scripts/testBuildGuarantee.ts against src/data/verifiedParts.ts.
 */
import {
  completable,
  everyBuild,
  fitsBuild,
  offersFor,
  pairVerdict,
  type AnySheet,
  type BatterySheet,
  type BuildTarget,
  type CameraSheet,
  type FrameSheet,
  type GogglesSheet,
  type MotorSheet,
  type PropSheet,
  type RadioSheet,
  type ReceiverSheet,
  type StackSheet,
  type VtxSheet,
  type AirUnitSheet,
} from "../src/lib/compat/contracts";

let pass = 0;
let fail = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}\n      expected: ${JSON.stringify(expected)}\n      actual:   ${JSON.stringify(actual)}`);
  }
}

const base = { brand: "Test", sources: [{ url: "https://example.test", says: ["synthetic"] }], listing: null };

const frame = (id: string, o: Partial<FrameSheet> = {}): FrameSheet => ({
  ...base, category: "frame", id, model: id, frameClass: "freestyle_5",
  motorMount: ["16x16 M3"], stackMount: ["30.5x30.5 M3", "20x20 M3"], vtxMount: ["20x20 M2", "25.5x25.5 M2"],
  cameraWidthMm: [19, 20], maxPropInch: 5.1,
  airUnits: [{ link: "dji_o4_pro", included: true }], ...o,
});
const motor = (id: string, o: Partial<MotorSheet> = {}): MotorSheet => ({
  ...base, category: "motor", id, model: id, mount: "16x16 M3", shaft: "M5", kv: 1855, stator: "2207",
  cells: [6, 6], maxCurrentA: 42, setOf: 4, ...o,
});
const props = (id: string, o: Partial<PropSheet> = {}): PropSheet => ({
  ...base, category: "props", id, model: id, diameterInch: 5.1, hub: "M5", blades: 3, ...o,
});
const stack = (id: string, o: Partial<StackSheet> = {}): StackSheet => ({
  ...base, category: "aio_fc_esc", id, model: id, mount: "30.5x30.5 M3", escContinuousA: 55, cells: [3, 6], batteryLead: "XT60", ...o,
});
const camera = (id: string, o: Partial<CameraSheet> = {}): CameraSheet => ({
  ...base, category: "camera", id, model: id, link: "analog", widthMm: 19, ...o,
});
const vtx = (id: string, o: Partial<VtxSheet> = {}): VtxSheet => ({
  ...base, category: "vtx", id, model: id, link: "analog", mounts: ["20x20 M2"], ...o,
});
const airUnit = (id: string, o: Partial<AirUnitSheet> = {}): AirUnitSheet => ({
  ...base, category: "vtx_cam_combo", id, model: id, link: "dji_o4_pro", cells: [2, 6], cameraWidthMm: 20, boardMounts: [], controlLinks: ["dji_rc2", "dji_rc3"], ...o,
});
const rx = (id: string, o: Partial<ReceiverSheet> = {}): ReceiverSheet => ({
  ...base, category: "rx", id, model: id, link: "elrs_2_4", ...o,
});
const battery = (id: string, o: Partial<BatterySheet> = {}): BatterySheet => ({
  ...base, category: "battery", id, model: id, cells: 6, connector: "XT60", mah: 1300, dischargeC: 100, ...o,
});
const radio = (id: string, o: Partial<RadioSheet> = {}): RadioSheet => ({
  ...base, category: "radio", id, model: id, links: ["elrs_2_4"], ...o,
});
const goggles = (id: string, o: Partial<GogglesSheet> = {}): GogglesSheet => ({
  ...base, category: "goggles", id, model: id, links: ["dji_o4_pro", "dji_o4"], remotes: ["dji_rc3"], ...o,
});

const digital: BuildTarget = { frameClass: "freestyle_5", cells: "6S", video: "dji" };
const analog: BuildTarget = { frameClass: "freestyle_5", cells: "6S", video: "analog" };

console.log("\nEVERY PAIRWISE RULE REJECTS A REAL MISMATCH");
check("stack holes the frame does not have", pairVerdict(frame("F"), stack("S", { mount: "25.5x25.5 M2" })).ok, false);
check("camera wider than the cage", pairVerdict(frame("F"), camera("C", { widthMm: 28 })).ok, false);
check("nano camera in a 19mm-only cage", pairVerdict(frame("F", { cameraWidthMm: [19] }), camera("C", { widthMm: 14 })).ok, false);
check("motor pattern the arms are not drilled for", pairVerdict(frame("F"), motor("M", { mount: "19x19 M3" })).ok, false);
check("prop larger than the frame clears", pairVerdict(frame("F"), props("P", { diameterInch: 6 })).ok, false);
check("prop two sizes too small", pairVerdict(frame("F"), props("P", { diameterInch: 3 })).ok, false);
check("M5 motor with a 1.5mm-bore prop", pairVerdict(motor("M"), props("P", { hub: "1.5mm" })).ok, false);
check("ESC weaker than the motor's peak", pairVerdict(stack("S", { escContinuousA: 35 }), motor("M", { maxCurrentA: 42 })).ok, false);
check("XT30 battery on an XT60 stack", pairVerdict(stack("S"), battery("B", { connector: "XT30" })).ok, false);
check("6S battery on a 4S-max stack", pairVerdict(stack("S", { cells: [2, 4] }), battery("B")).ok, false);
check("air unit with no mount on the frame", pairVerdict(frame("F", { airUnits: [] }), airUnit("A")).ok, false);
check("air unit rated below the battery", pairVerdict(airUnit("A", { cells: [1, 4] }), battery("B")).ok, false);
check("analog VTX pattern the frame lacks", pairVerdict(frame("F", { stackMount: ["30.5x30.5 M3"], vtxMount: [] }), vtx("V")).ok, false);
check("radio and receiver on different links", pairVerdict(radio("R", { links: ["flysky_afhds"] }), rx("X")).ok, false);
check("DJI goggles on an analog VTX", pairVerdict(goggles("G"), vtx("V")).ok, false);
check("goggles that cannot show the air unit", pairVerdict(goggles("G", { links: ["walksnail"] }), airUnit("A")).ok, false);

check("same spacing, wrong thread: a 20x20 M2 stack on 20x20 M3 holes",
  pairVerdict(frame("F", { stackMount: ["20x20 M3"] }), stack("S", { mount: "20x20 M2" })).ok, false);
check("a VTX on the frame's own VTX mount", pairVerdict(frame("F"), vtx("V", { mounts: ["25.5x25.5 M2"] })).ok, true);
check("a VTX stacked on the FC standoffs when there is no VTX mount",
  pairVerdict(frame("F", { vtxMount: [] }), vtx("V", { mounts: ["30.5x30.5 M3"] })).ok, true);

console.log("\nAND ACCEPTS A REAL MATCH");
check("matched stack", pairVerdict(frame("F"), stack("S")).ok, true);
check("matched camera", pairVerdict(frame("F"), camera("C")).ok, true);
check("matched prop and shaft", pairVerdict(motor("M"), props("P")).ok, true);
check("matched plug and cells", pairVerdict(stack("S"), battery("B")).ok, true);
check("unrelated parts have nothing to disagree on", pairVerdict(rx("X"), props("P")).ok, true);
check("a rule reads the same in either order", pairVerdict(stack("S", { mount: "25.5x25.5 M2" }), frame("F")).ok, false);

console.log("\nA FAILURE SAYS WHY");
const why = pairVerdict(frame("Mark5"), camera("Razer", { widthMm: 28 }));
check("the reason names both parts and the numbers", !why.ok && /Razer/.test(why.reason) && /28mm/.test(why.reason), true);

console.log("\nTHE BUILD'S OWN ANSWERS");
check("a 4S-only stack on a 6S build", fitsBuild(stack("S", { cells: [2, 4] }), [], digital).ok, false);
check("a single motor is not a set", fitsBuild(motor("M", { setOf: 1 }), [], digital).ok, false);
check("an air unit on an analog build", fitsBuild(airUnit("A"), [], analog).ok, false);
check("an analog camera on a digital build", fitsBuild(camera("C"), [], digital).ok, false);
check("a Walksnail unit on a DJI build", fitsBuild(airUnit("A", { link: "walksnail" }), [], digital).ok, false);
check("a receiver for a radio the builder does not own",
  fitsBuild(rx("X", { link: "crossfire" }), [], { ...digital, ownedRadio: "elrs_2_4" }).ok, false);

console.log("\nDEAD ENDS ARE CAUGHT BEFORE THE PICK");
{
  // Frame B drills only 25.5 — and no stack in the catalogue is 25.5. Each step alone looks fine
  // until the stack step, where nothing fits. It must never be offered on the frame step.
  const db: AnySheet[] = [
    frame("A"), frame("B", { stackMount: ["25.5x25.5 M2"] }),
    motor("M"), props("P"), stack("S"), airUnit("AU"), rx("X"), battery("B6"), radio("R"), goggles("G"),
  ];
  const offers = offersFor("frame", [], db, digital);
  check("the frame that strands the build is blocked", offers.find((o) => o.product.id === "B")?.blocked !== null, true);
  check("the frame that completes is offered", offers.find((o) => o.product.id === "A")?.blocked, null);
}

console.log("\nJOINT CONFLICTS — what a step-by-step check misses");
{
  // Stack S30 has an XT30 lead. The catalogue has an XT30 battery (but it is 4S) and a 6S battery
  // (but it is XT60). On a 6S build S30 fits the build, and SOME battery is 6S and SOME is XT30 —
  // but none is both. Only a search over the remaining steps together catches that.
  const db: AnySheet[] = [
    frame("F"), motor("M"), props("P"),
    stack("S60"), stack("S30", { batteryLead: "XT30" }),
    airUnit("AU"), rx("X"),
    battery("B6-XT60"), battery("B4-XT30", { cells: 4, connector: "XT30" }),
    radio("R"), goggles("G"),
  ];
  const chosen = [frame("F"), motor("M"), props("P")];
  const offers = offersFor("aio_fc_esc", chosen, db, digital);
  check("XT30 stack blocked: no battery is both 6S and XT30", offers.find((o) => o.product.id === "S30")?.blocked !== null, true);
  check("XT60 stack offered", offers.find((o) => o.product.id === "S60")?.blocked, null);
}

console.log("\nTHE TAIL: radio and goggles must still be buyable");
{
  // Only a Flysky radio exists. An ELRS receiver fits everything on the steps — but would leave
  // the summary unable to sell a radio that talks to it.
  const db: AnySheet[] = [
    frame("F"), motor("M"), props("P"), stack("S"), airUnit("AU"),
    rx("ELRS"), rx("FLYSKY", { link: "flysky_afhds" }),
    battery("B"), radio("FS-i6X", { links: ["flysky_afhds"] }), goggles("G"),
  ];
  const chosen = [frame("F"), motor("M"), props("P"), stack("S"), airUnit("AU")];
  const offers = offersFor("rx", chosen, db, digital);
  check("ELRS receiver blocked: no radio in the catalogue speaks ELRS", offers.find((o) => o.product.id === "ELRS")?.blocked !== null, true);
  check("Flysky receiver offered", offers.find((o) => o.product.id === "FLYSKY")?.blocked, null);
  check("but an owned ELRS radio unblocks the ELRS receiver",
    offersFor("rx", chosen, db, { ...digital, ownedRadio: "elrs_2_4" }).find((o) => o.product.id === "ELRS")?.blocked, null);
}

console.log("\nEVERY BUILD THE ENGINE CAN PRODUCE IS CLEAN");
{
  const db: AnySheet[] = [
    frame("F1"), frame("F2", { cameraWidthMm: [14], stackMount: ["20x20 M3"], vtxMount: [] }),
    motor("M1"), motor("M2", { maxCurrentA: 60 }),
    props("P1"), props("P2", { hub: "1.5mm" }),
    stack("S1"), stack("S2", { mount: "20x20 M3", escContinuousA: 45 }),
    camera("C19"), camera("C14", { widthMm: 14 }),
    vtx("V20"), vtx("V30", { mounts: ["30.5x30.5 M3"] }),
    rx("X"), battery("B"), radio("R"), goggles("G", { links: ["analog"] }),
  ];
  const builds = [...everyBuild(db, analog)];
  let dirty = 0;
  for (const b of builds) {
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (!pairVerdict(b[i], b[j]).ok) dirty++;
  }
  check("there are complete builds", builds.length > 0, true);
  check("not one pair in any of them conflicts", dirty, 0);
  check("the 60A motor never meets a 45A stack", builds.some((b) => b.some((p) => p.id === "M2") && b.some((p) => p.id === "S2")), false);
  check("the 1.5mm prop never meets the M5 motors", builds.some((b) => b.some((p) => p.id === "P2")), false);
  check("completable agrees with the enumeration",
    completable([], ["frame", "motor", "props", "aio_fc_esc", "camera", "vtx", "rx", "battery", "radio", "goggles"], db, analog),
    builds.length > 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exitCode = 1;
