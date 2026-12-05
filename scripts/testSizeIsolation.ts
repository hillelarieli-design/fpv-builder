/**
 * Size-class isolation suite.
 *
 * Promoted from the one-off leak audit that drove this feature: the audit is gone, but every
 * leak and false-negative it caught is pinned here so none of them can come back.
 * Corpus is deliberately mixed:
 *   - REAL cached Amazon titles (.cache/amazon/responses.json) — 118 live listings that are
 *     the actual source of the leaks this system exists to stop.
 *   - Fixture titles modelled on real product naming for the four size classes the live
 *     cache has no data for. These are clearly labelled as fixtures; they exist to exercise
 *     the inference, not to stand in as catalog data.
 *
 * The audit asserts BOTH directions. A filter that returned [] for everything would trivially
 * have "zero leaks", so in-class retention is asserted just as hard as out-of-class exclusion.
 */
import fs from "fs";
import path from "path";
import { filterParts, inferSizeClass } from "../src/lib/filters";
import { SIZE_CLASSES, SIZE_DEPENDENT_CATEGORIES, PROP_DIAMETER_RANGE, type SizeClass } from "../src/types/parts";
import type { ProductListing } from "../src/types/product";
import type { PartCategory } from "../src/types/taxonomy";

let pass = 0;
let fail = 0;
const failures: string[] = [];
function check(name: string, condition: boolean, detail?: string) {
  if (condition) { pass++; }
  else { fail++; failures.push(`${name}${detail ? `\n      ${detail}` : ""}`); }
}

function listing(title: string, id: string, spec: Record<string, unknown> = {}): ProductListing {
  return {
    id, providerId: "amazon", title,
    imageUrl: "https://m.media-amazon.com/images/I/x.jpg",
    price: { amount: 29.99, currency: "USD" },
    purchaseUrl: "https://www.amazon.com/dp/" + id,
    seller: { name: "Amazon", verified: false }, inStock: true,
    matchedSpec: spec as ProductListing["matchedSpec"], fetchedAt: "2026-08-27",
  };
}

// ---- Real live titles from the Amazon response cache -------------------------------------
const realTitles: string[] = [];
const cachePath = path.join(process.cwd(), ".cache/amazon/responses.json");
if (fs.existsSync(cachePath)) {
  const cache = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  for (const entry of Object.values(cache)) {
    const arr = Array.isArray(entry) ? entry : ((entry as { value?: unknown[] }).value ?? []);
    for (const item of arr as { title?: string; asin?: string }[]) {
      if (item?.title) realTitles.push(item.title);
    }
  }
}

// ---- Fixture titles, modelled on real product naming, one set per size class --------------
const FIXTURES: Record<SizeClass, { frames: string[]; motors: string[]; props: string[] }> = {
  "1.5-2inch": {
    frames: ["BetaFPV Meteor75 Pro 1.6inch Whoop Frame Kit 75mm Brushless", "HappyModel Mobula8 2 inch Micro Whoop Frame"],
    motors: ["BetaFPV 1102 18000KV Brushless Motor for 2inch Whoop", "HappyModel EX1203 6000KV Motor 2 inch"],
    props: ["Gemfan 2015 2 inch 3-Blade Propellers for Micro Drone", "HQProp 1.6x1.6x3 1.6 inch Props"],
  },
  "3inch": {
    frames: ["iFlight Nazgul Evoque F3 3inch Toothpick Frame Kit 140mm", "GEPRC Smart 35 3 inch Carbon Frame"],
    motors: ["iFlight XING 1404 3800KV Motor for 3inch Toothpick Build", "T-Motor F1404 3800KV 3 inch Brushless Motor"],
    props: ["Gemfan 3016 3 inch Tri-Blade Propeller Set", "HQProp T3x1.8x3 3 inch Props"],
  },
  "3.5inch": {
    frames: ["Volador VX3.5 O4 Pro Quashed-X 3.5\" Carbon FPV Drone Frame Kit", "GEPRC Cinelog35 3.5 inch Cinewhoop Ducted Frame"],
    motors: ["iFlight XING2 1606 3600KV Motor for 3.5inch Cinewhoop", "T-Motor F1507 3800KV 3.5 inch Motor"],
    props: ["HQProp 3.5x2.5x3 3.5 inch Propellers Cinewhoop", "Gemfan D51 3.5 inch Ducted Props"],
  },
  "5inch": {
    frames: ["TBS Source One V5 5 inch FPV Freestyle Frame Kit 220mm", "iFlight Nazgul5 V3 5inch Frame Kit"],
    motors: ["iFlight XING2 2207 1855KV 5inch Freestyle Motor 6S", "T-Motor F60 Pro IV 2207 1750KV Motor"],
    props: ["HQProp 5043 5 inch 3-Blade Propellers", "Gemfan 51466 5.1 inch Freestyle Props"],
  },
  "7inch": {
    frames: ["iFlight Chimera7 Pro 7inch Long Range Frame Kit 295mm", "HXBER Mark4 7 inch 295mm Carbon Frame"],
    motors: ["iFlight XING2 2809 1250KV 7inch Long Range Motor 6S", "T-Motor F90 2806.5 1300KV 7 inch Motor"],
    props: ["HQProp 7x4x3 7 inch Long Range Propellers", "Gemfan 7040 7 inch Props"],
  },
};

const CATEGORY_OF: Record<"frames" | "motors" | "props", PartCategory> = {
  frames: "frame", motors: "motor", props: "props",
};

console.log(`corpus: ${realTitles.length} real live titles + fixtures for ${SIZE_CLASSES.length} classes\n`);

// ===========================================================================================
// C1. For every size class × every size-dependent category: ZERO out-of-class survivors.
// ===========================================================================================
for (const cls of SIZE_CLASSES) {
  for (const category of SIZE_DEPENDENT_CATEGORIES) {
    // Whole corpus: every fixture of every class, plus every real title.
    const corpus: ProductListing[] = [
      ...realTitles.map((t, i) => listing(t, `real-${i}`)),
      ...SIZE_CLASSES.flatMap((c) =>
        (["frames", "motors", "props"] as const).flatMap((kind) =>
          FIXTURES[c][kind].map((t, i) => listing(t, `fix-${c}-${kind}-${i}`))
        )
      ),
    ];

    const survivors = filterParts(corpus, { sizeClass: cls, category });
    const leaks = survivors.filter((l) => {
      const inf = inferSizeClass(l, category);
      if (inf.sizeClass === "universal") return false;
      return !inf.candidates.includes(cls);
    });

    check(
      `[${cls}/${category}] zero out-of-class survivors`,
      leaks.length === 0,
      leaks.slice(0, 3).map((l) => `LEAK: ${l.title.slice(0, 80)}`).join("\n      ")
    );
  }
}

// ===========================================================================================
// C2. Explicit diameterInch assertion: a 5-inch build yields zero props with diameter != 5.
//     Run for all five classes against their own physical range.
// ===========================================================================================
for (const cls of SIZE_CLASSES) {
  const propCorpus = SIZE_CLASSES.flatMap((c) =>
    FIXTURES[c].props.map((t, i) => {
      // Attach the real diameter the title states, as the parser would.
      const m = t.match(/(\d+(?:\.\d+)?)\s*inch/i);
      return listing(t, `prop-${c}-${i}`, m ? { propSizeInch: parseFloat(m[1]) } : {});
    })
  );

  const survivors = filterParts(propCorpus, { sizeClass: cls, category: "props" });
  const { min, max } = PROP_DIAMETER_RANGE[cls];
  const wrongDiameter = survivors.filter((l) => {
    const d = l.matchedSpec?.propSizeInch;
    return typeof d === "number" && (d < min || d > max);
  });

  check(
    `[${cls}/props] zero survivors with diameterInch outside ${min}-${max}`,
    wrongDiameter.length === 0,
    wrongDiameter.map((l) => `${l.title.slice(0, 60)} -> ${l.matchedSpec?.propSizeInch}`).join("\n      ")
  );
}

// ===========================================================================================
// C3. RETENTION — the gate must not simply empty the list. Each class's own fixtures must
//     survive its own filter. This is what stops a "return []" implementation passing.
// ===========================================================================================
for (const cls of SIZE_CLASSES) {
  for (const kind of ["frames", "motors", "props"] as const) {
    const category = CATEGORY_OF[kind];
    const own = FIXTURES[cls][kind].map((t, i) => listing(t, `own-${cls}-${kind}-${i}`));
    const survivors = filterParts(own, { sizeClass: cls, category });
    check(
      `[${cls}/${kind}] in-class parts are RETAINED (${survivors.length}/${own.length})`,
      survivors.length === own.length,
      own.filter((o) => !survivors.includes(o)).map((o) => `DROPPED: ${o.title.slice(0, 70)}`).join("\n      ")
    );
  }
}

// ===========================================================================================
// C4. Size-agnostic categories are never filtered (a nano RX fits every build).
// ===========================================================================================
for (const cls of SIZE_CLASSES) {
  const agnostic = [
    listing("BetaFPV ELRS Nano Receiver 2.4GHz", "rx-1"),
    listing("TBS Unify Pro32 Nano 5.8GHz VTX 500mW", "vtx-1"),
    listing("RunCam Nano 3 FPV Camera 14mm", "cam-1"),
  ];
  for (const category of ["rx", "vtx", "camera"] as PartCategory[]) {
    const survivors = filterParts(agnostic, { sizeClass: cls, category });
    check(`[${cls}/${category}] size-agnostic category untouched`, survivors.length === agnostic.length);
  }
}

// ===========================================================================================
// C5. Real-world regression: the exact leaks measured on live Amazon data for a 5" build.
// ===========================================================================================
{
  const knownLeaks = [
    "295mm FPV Racing Drone Frame 7inch Carbon Fiber Quadcopter FPV Freestyle Frame with 5mm Arms",
    "2inch APEX FPV Drone Frame Kit Quadcopter 95MM Wheelbase Compatible with DJI O4 Air Unit",
    "Volador VX3.5 O4 Pro Quashed-X 3.5\" Carbon FPV Drone Frame Kit w/TPU Parts",
  ].map((t, i) => listing(t, `known-leak-${i}`));
  const survivors = filterParts(knownLeaks, { sizeClass: "5inch", category: "frame" });
  check(
    "known live 5-inch frame leaks (7\", 2\", 3.5\") are all excluded",
    survivors.length === 0,
    survivors.map((l) => `STILL LEAKING: ${l.title.slice(0, 70)}`).join("\n      ")
  );

  const knownMotorLeaks = [
    "HGLRC Specter 1804-2450KV 4-6S Brushless Motor for 3-3.5Inch FPV Freestyle",
    "F90 2806.5 1300KV 1500KV 5-6S Long Range Brushless Motor Compatible with 7 inch",
  ].map((t, i) => listing(t, `known-motor-leak-${i}`));
  const motorSurvivors = filterParts(knownMotorLeaks, { sizeClass: "5inch", category: "motor" });
  check(
    "known live 5-inch motor leaks (3.5\", 7\") are excluded",
    motorSurvivors.length === 0,
    motorSurvivors.map((l) => `STILL LEAKING: ${l.title.slice(0, 70)}`).join("\n      ")
  );

  // And the in-class ones must still be there. Skipped on a fresh checkout, where the
  // Amazon response cache does not exist yet — the fixture assertions above still run.
  if (realTitles.length > 0) {
    const realFrames = realTitles.map((t, i) => listing(t, `rf-${i}`));
    const kept = filterParts(realFrames, { sizeClass: "5inch", category: "frame" });
    check(`real 5" frame corpus retains in-class listings (${kept.length} kept)`, kept.length >= 20,
      `only ${kept.length} of ${realFrames.length} retained — gate may be over-filtering`);
  }
}

// ===========================================================================================
// C7. A stator code is the physical truth and outranks an ambiguous application note.
//     "for 6inch Propeller" names a size that belongs to NO class, so the stator decides —
//     and it must decide correctly in both directions, not just default to 5".
// ===========================================================================================
{
  const fiveInchStator = listing("FS 2207.5 1750KV 2550KV Brushless Motor 4~6S Lipo for 6inch Propeller", "s1");
  const sevenInchStator = listing("XING2 2806 1300KV Brushless Motor for 6inch Propeller", "s2");

  check(
    "2207 stator + ambiguous '6inch' note -> 5inch",
    inferSizeClass(fiveInchStator, "motor").candidates.includes("5inch")
  );
  check(
    "2806 stator + identical '6inch' note -> 7inch, NOT 5inch",
    inferSizeClass(sevenInchStator, "motor").candidates.includes("7inch") &&
      !inferSizeClass(sevenInchStator, "motor").candidates.includes("5inch"),
    `got [${inferSizeClass(sevenInchStator, "motor").candidates.join(",")}]`
  );
  check(
    "the 2806 motor is excluded from a 5\" build",
    filterParts([sevenInchStator], { sizeClass: "5inch", category: "motor" }).length === 0
  );
}

// ===========================================================================================
// C8. Stator physics beats a seller's breadth-of-fit claim. Found by an independent audit
//     (no shared code with filters.ts) against 702 real live titles: this 28mm-stator 7"
//     motor advertises "5/6/7inch" and the inch list alone put it in front of 5" builders.
// ===========================================================================================
{
  const f90 = listing(
    "F90 2806.5 1300KV 1500KV 5-6S Long Range Brushless Motor Compatible with RC FPV Racing Freestyle 5/6/7inch Long Range Drones",
    "f90"
  );
  const inf = inferSizeClass(f90, "motor");
  check(
    "2806 stator ∩ '5/6/7inch' claim resolves to 7inch only",
    inf.candidates.length === 1 && inf.candidates[0] === "7inch",
    `got [${inf.candidates.join(",")}] signal=${inf.signal}`
  );
  check("F90 excluded from a 5\" build", filterParts([f90], { sizeClass: "5inch", category: "motor" }).length === 0);
  check("F90 retained for a 7\" build", filterParts([f90], { sizeClass: "7inch", category: "motor" }).length === 1);

  // A flat contradiction between signals must claim nothing rather than pick a side — a prop
  // model number ("2015") scans as a 20mm stator and would otherwise hijack the verdict.
  const contradiction = listing("8pcs 3-Blade Props high-Speed Propellers, 7inch 180mm CW CCW for Racing Drone 2015", "contra");
  const cInf = inferSizeClass(contradiction, "motor");
  check(
    "contradictory stator vs inch signals yield no claim, not a coin flip",
    cInf.candidates.length === 0,
    `got [${cInf.candidates.join(",")}] signal=${cInf.signal}`
  );
  check(
    "the contradictory listing appears in NO size class",
    SIZE_CLASSES.every((c) => filterParts([contradiction], { sizeClass: c, category: "motor" }).length === 0)
  );
}

// ===========================================================================================
// C6. Inference repairs found by auditing the "unknown" bucket against real live titles.
//     Each of these was a genuine FALSE NEGATIVE: a part that fits the build, hidden anyway.
// ===========================================================================================
{
  const cases: { title: string; category: PartCategory; expect: SizeClass; why: string }[] = [
    { title: "GEPRC SPEEDX2 2207E 1960KV Motor", category: "motor", expect: "5inch", why: "stator code with letter SUFFIX" },
    { title: "DYS 4pcs X2807 1300KV 1700KV FPV Brushless Motor", category: "motor", expect: "7inch", why: "stator code with letter PREFIX" },
    { title: "4pcs Surpass B2807 1300KV Brushless Motors CW/CCW for 5-6S", category: "motor", expect: "7inch", why: "letter-prefixed stator" },
    { title: "HGLRC Rekon 5 Lite Frame Kit 206mm for FPV Racing Drone Quad", category: "frame", expect: "5inch", why: "wheelbase, no inch token" },
    { title: "iFlight Chimera7 Pro Long Range Frame Kit 295mm", category: "frame", expect: "7inch", why: "wheelbase, no inch token" },
  ];
  for (const c of cases) {
    const inf = inferSizeClass(listing(c.title, "repair"), c.category);
    check(
      `repair [${c.why}] "${c.title.slice(0, 42)}" -> ${c.expect}`,
      inf.candidates.includes(c.expect),
      `got candidates=[${inf.candidates.join(",")}] signal=${inf.signal}`
    );
  }

  // Reverse-direction leak: a 5"-class motor advertised "for 5-6 inch" must not be offered
  // for a 7" build just because 6 is numerically close to 7.
  const fiveToSix = [
    listing("Surpass Hobby S2207 Brushless Motor 1950KV for 5-6Inch RC Models FPV", "5-6a"),
    listing("SPARKHOBBY XING-E Pro 2306 1700KV 6S Motor for 5-6inch Propeller", "5-6b"),
  ];
  check(
    '"5-6 inch" motors are RETAINED for a 5" build',
    filterParts(fiveToSix, { sizeClass: "5inch", category: "motor" }).length === 2
  );
  check(
    '"5-6 inch" motors are EXCLUDED from a 7" build (reverse leak)',
    filterParts(fiveToSix, { sizeClass: "7inch", category: "motor" }).length === 0,
    filterParts(fiveToSix, { sizeClass: "7inch", category: "motor" })
      .map((l) => `LEAKED INTO 7": ${l.title.slice(0, 60)}`).join("\n      ")
  );

  // The looser stator boundary must NOT start reading KV figures as stator codes.
  const kvTraps: { title: string; mustNotInclude: SizeClass }[] = [
    { title: "T-Motor F60 Pro 1750KV Brushless Motor", mustNotInclude: "3inch" },
    { title: "Brushless Motor 1960KV 6S", mustNotInclude: "5inch" },
  ];
  for (const t of kvTraps) {
    const inf = inferSizeClass(listing(t.title, "kv-trap"), "motor");
    check(
      `KV figure not misread as a stator: "${t.title.slice(0, 40)}"`,
      inf.signal !== "stator",
      `signal=${inf.signal} candidates=[${inf.candidates.join(",")}]`
    );
  }
}

console.log(`${pass} passed, ${fail} failed`);
if (failures.length) {
  console.log("\nFAILURES:");
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exitCode = 1;
}
