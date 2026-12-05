/**
 * DESCRIBE MODE — a sentence in, a build out, held to the same guarantee as the step builder.
 *
 *   1. It reads what people say, typed or transcribed ("f4 or five", "speedy B", "04 pro").
 *   2. A part they name is that part or nothing — never another brand's look-alike.
 *   3. Every finished build passes every pairwise rule and fits its own answers.
 *   4. A conflict is only ever about parts THEY named, and says why.
 *   5. A described build opens in the step-by-step builder unchanged.
 */
import { NAMEABLE_PARTS, UNLISTED_PARTS, VERIFIED_PARTS, revalidateContracts } from "../src/lib/compat/catalog";
import { fitsTarget, pairVerdict } from "../src/lib/compat/contracts";
import { assemble, type DescribeResult } from "../src/lib/describe/assemble";
import { handoffBlocker, partsListText, toBuildState } from "../src/lib/describe/handoff";
import { fromCatalogue } from "../src/lib/describe/fromCatalogue";
import { designBuild } from "../src/lib/describe/aiDesign";
import { findListing, findOffers, type Offer } from "../src/lib/describe/findListing";
import { SHOPS, searchShops } from "../src/lib/describe/shops";
import { checkBuild, specsOfSheet } from "../src/lib/describe/aiSheets";
import type { DescribedBuild } from "../src/lib/describe/types";
import type { GeminiAnswer } from "../src/lib/ai/gemini";
import { parseRequest } from "../src/lib/describe/parseRequest";
import { fixTypos, normalize } from "../src/lib/describe/vocabulary";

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

const db = [...VERIFIED_PARTS, ...NAMEABLE_PARTS];
const build = (text: string, options = {}) => assemble(text, VERIFIED_PARTS, NAMEABLE_PARTS, options);
const ids = (r: DescribeResult) => r.rows.map((x) => x.part.id);
const mention = (r: DescribeResult, words: string) => r.request.mentions.find((m) => m.text.toLowerCase().includes(words));

function sound(r: DescribeResult): string | null {
  const parts = r.rows.map((x) => x.part);
  for (let i = 0; i < parts.length; i++) {
    const t = fitsTarget(parts[i], r.target!);
    if (!t.ok) return t.reason;
    for (let j = i + 1; j < parts.length; j++) {
      const v = pairVerdict(parts[i], parts[j]);
      if (!v.ok) return v.reason;
    }
  }
  for (const o of r.owned) for (const p of parts) {
    const v = pairVerdict(o.part, p);
    if (!v.ok) return v.reason;
  }
  return null;
}

console.log("\nSPOKEN AND TYPED WORDS LAND ON THE SAME TOKENS");
check('"f4 or five" → f405', normalize("f4 or five speedy B V5").includes("f405"));
check('"F four oh five" → f405', normalize("F four oh five").includes("f405"));
check('"speedy B" → speedybee', normalize("speedy B stack").includes("speedybee"));
check('"04 pro" → o4 pro', normalize("04 pro air unit").includes("o4 pro"));
check('"five inch" / 5" / 5in → 5inch', ["five inch", '5"', "5in", "5-inch"].every((s) => normalize(s).includes("5inch")));
check('"six s" / "6 cell" → 6s', ["six s", "6 cell", "6S"].every((s) => normalize(s).includes("6s")));

console.log("\nTHE USER'S OWN SENTENCE");
{
  const r = build("I want a five inch drone with uh, f4 or five speedy B V5 stack and um neon motors uh and uh 04 pro air unit");
  // The video comes from the O4 Pro they named, so it's the build that says DJI, not a separate answer.
  check("reads a 5\" build, on DJI video because of the O4 Pro", r.request.frameClass === "freestyle_5" && r.target?.video === "dji");
  check("the O4 Pro air unit is matched", mention(r, "04 pro")?.parts[0]?.id === "dji-o4-air-unit-pro");
  const stack = mention(r, "speedy");
  check("a SpeedyBee stack is never mapped to another brand's F405", stack !== undefined && (stack.status === "unknown" || stack.parts.every((p) => p.brand === "SpeedyBee")),
    stack?.parts.map((p) => p.id).join(", "));
  check('"neon motors" is reported, not swapped', mention(r, "neon")?.status === "unknown");
  check("the unknown parts are said out loud", r.notes.some((n) => n.includes("neon motors")));
  check("it still builds, around the O4 Pro", r.status === "built" && ids(r).includes("dji-o4-air-unit-pro"));
  check("and the build is sound", r.status === "built" && sound(r) === null, sound(r) ?? "");
}

console.log("\nNAMED PARTS ARE KEPT; OWNED GEAR IS NOT BOUGHT");
{
  const r = build("5 inch 6S with the SoloGood F405 stack, XING2 2207 1855kv motors and an O4 Pro. I have a Boxer and DJI Goggles 3");
  check("built", r.status === "built", r.notes.join(" | "));
  for (const id of ["sologood-f405-55a-stack", "iflight-xing2-2207-1855kv-4pcs", "dji-o4-air-unit-pro"]) {
    check(`keeps ${id}`, ids(r).includes(id) && r.rows.find((x) => x.part.id === id)?.origin === "named");
  }
  check("the Boxer and Goggles 3 are owned, not in the parts to buy",
    r.owned.map((o) => o.part.id).sort().join() === "dji-goggles-3,radiomaster-boxer-elrs" && !r.rows.some((x) => x.category === "radio" || x.category === "goggles"));
  check("sound", sound(r) === null, sound(r) ?? "");
  check("the total adds up", Math.abs(r.totalUsd - r.rows.reduce((s, x) => s + (x.part.listing?.price.amount ?? 0), 0)) < 0.01);
}

console.log("\nCONFLICTS ARE ABOUT THE BUILDER'S OWN PARTS, AND SAY WHY");
{
  const mount = build("volador vd5 frame with xing2 1404 4600kv motors");
  check("frame + motors that don't bolt together → conflict", mount.status === "conflict" && mount.rows.length === 0);
  check("…naming both parts and the hole patterns", mount.conflicts[0]?.mentions.length === 2 && /16x16|9x9/.test(mount.conflicts[0]?.reason ?? ""),
    mount.conflicts[0]?.reason);

  const video = build("o4 pro with runcam phoenix 2 camera");
  check("a DJI air unit + an analog camera → conflict about video", video.status === "conflict" && /video/i.test(video.conflicts[0]?.reason ?? ""),
    video.conflicts[0]?.reason);

  const cells = build("XING2 1404 motors and a zeee 6s 1500mah battery");
  check("3–4S motors + a 6S pack → conflict naming both", cells.status === "conflict" && cells.conflicts.some((c) => c.mentions.length === 2),
    cells.conflicts.map((c) => c.reason).join(" | "));
  check('the "6S" said inside the battery picks the 6S pack, not the 4S one',
    mention(cells, "zeee")?.parts.every((p) => p.category === "battery" && p.cells === 6) === true);

  const two = build("SoloGood F405 stack and the SoloGood F722 stack");
  check("two stacks named → conflict: a quad takes one", two.status === "conflict" && /takes one/.test(two.conflicts[0]?.reason ?? ""));

  const spec = build("5 inch with the matrix 1s 5in1");
  check("a whoop board on a 5\" → conflict that cites the 5\" they asked for", spec.status === "conflict" && /5" Freestyle/.test(spec.conflicts[0]?.reason ?? ""),
    spec.conflicts[0]?.reason);

  const ignored = build("volador vd5 frame with xing2 1404 4600kv motors", { ignore: [1] });
  check('"Build without" the motors → a build around the frame', ignored.status === "built" && ids(ignored).includes("flyfish-volador2-vd5-o4pro") && sound(ignored) === null);
}

console.log("\nNO CONFLICT IS INVENTED WHEN THE BUILDER NAMED NOTHING");
{
  for (const s of ["cheap 3 inch toothpick analog", "durable 7 inch", "a whoop", "cinewhoop", "5 inch line of sight"]) {
    const r = build(s);
    check(`"${s}" → built, no conflicts, sound`, r.status === "built" && r.conflicts.length === 0 && sound(r) === null,
      `${r.status} ${r.notes.join(" | ")} ${sound(r) ?? ""}`);
  }
  const closed = build("a 2S whoop");
  check("a combination with no verified build says so and points to one that exists",
    closed.status === "unbuildable" && closed.conflicts.length === 0 && /Whoop \(65-75mm\) on 1S/.test(closed.notes.join(" ")), closed.notes.join(" | "));
  const digitalWhoop = build("a whoop with digital video");
  check("a digital whoop builds, on the plain DJI O4", digitalWhoop.status === "built" && ids(digitalWhoop).includes("dji-o4-air-unit") && sound(digitalWhoop) === null,
    `${digitalWhoop.status} ${digitalWhoop.notes.join(" | ")}`);
}

console.log("\nSIZE WORDS DESCRIBE THE AIRFRAME — 'MINI WHOOP' IS A WHOOP");
{
  // 2026-10-11: with the shop catalogue in, "mini" matched a part with Mini in its name, so "I want
  // a mini whoop" built a 5" and "analog mini whoop" lost the analog too.
  for (const [s, video] of [["I want a mini whoop", undefined], ["a mini whoop with analog video", "analog"], ["analog mini whoop", "analog"], ["I want a micro whoop, digital", "dji"]] as const) {
    const r = build(s);
    check(`"${s}" → a whoop${video ? `, ${video}` : ""}`, r.status === "built" && r.target?.frameClass === "whoop" && (!video || r.target?.video === video) && sound(r) === null,
      `${r.status} ${JSON.stringify(r.target)} ${r.notes.join(" | ")}`);
  }
}

console.log("\nTYPOS ARE READ, AND SAID — NEVER A QUIET DEFAULT");
{
  // 2026-11-15: a misspelt size or video word used to read as nothing, so "3 inchs anolog" and
  // "mini whop anlog" both quietly built the default 5" DJI.
  const cases: Array<[string, string, string]> = [
    ["3 inchs anolog", "toothpick_3", "analog"],
    ["mini whop anlog", "whoop", "analog"],
    ["5 in freestyle walksnal", "freestyle_5", "walksnail"],
    ["5 inhc freestlye walk snail", "freestyle_5", "walksnail"],
    ["toothpik analgo", "toothpick_3", "analog"],
    ["cinewoop dji", "cinewhoop", "dji"],
    ["5 inch dij o4", "freestyle_5", "dji"],
    ["7 inche long range analoge", "long_range_7", "analog"],
  ];
  for (const [s, frameClass, video] of cases) {
    const r = build(s);
    check(`"${s}" → ${frameClass}, ${video}`, r.status === "built" && r.target?.frameClass === frameClass && r.target?.video === video && sound(r) === null,
      `${r.status} ${JSON.stringify(r.target)} ${r.notes.join(" | ")}`);
  }
  check('"hd zero" and "hdzro" both read as HDZero', normalize("hd zero").includes("hdzero") && normalize("hdzro").includes("hdzero"));
  check('each fix is said: "anolog" read as "analog"', build("3 inchs anolog").notes.some((n) => /anolog.*analog/.test(n)));
  check("a misspelt budget word still sets the priority", build("budjet 5 inch analog").request.priority === "budget");

  // A video system said on its own is the build's video — not a part they named that we lack.
  for (const s of ["5 inch freestyle, walksnail", "5 inch, dji", "5 inch walksnail", "5 inhc freestlye, walksnal"]) {
    const r = build(s);
    check(`"${s}" names no unknown part`, r.request.mentions.every((m) => m.status !== "unknown"), r.request.mentions.map((m) => `${m.text}: ${m.status}`).join(", "));
  }
  check('"walksnail goggles" is still a part', build("5 inch with walksnail goggles").request.mentions.some((m) => m.category === "goggles"));

  // Real words near a fixable one stay what they are.
  for (const [s, word] of [["flight controller", "flight"], ["a number of motors", "number"], ["it's cheap though", "though"], ["german motors", "german"]] as const) {
    check(`"${word}" is left alone`, normalize(s).split(" ").includes(word), normalize(s));
  }
  // The fixer must never move a real part's own words.
  const fixesIn = (p: (typeof db)[number]) => fixTypos(`${p.brand} ${p.model}`.toLowerCase()).fixes;
  const moved = db.filter((p) => fixesIn(p).length > 0);
  check("no part's own brand or model words are changed by the typo fixer", moved.length === 0,
    moved.slice(0, 6).map((p) => `${p.brand} ${p.model}: ${fixesIn(p).map((f) => `${f.said}→${f.readAs}`).join(", ")}`).join(" | "));
}

console.log("\nTHE CANOPY IS A PART, AND A SIZE SAID WITH A PART STILL COUNTS");
{
  // 2026-11-15: a DJI whoop's canopy was a note under the list, so the build looked like a bare
  // frame; and "o4 pro whoop" built a 5" because the whoop was swallowed into the O4 Pro's name.
  const w = build("dji whoop");
  const frame = w.rows.find((x) => x.category === "frame")?.part;
  check("a DJI whoop that needs a separately sold canopy carries it as a part", Boolean(w.mount?.listing && /canopy/i.test(w.mount.name)),
    `${frame?.model} → ${JSON.stringify(w.mount)}`);
  check("…counted in the total", Math.abs(w.totalUsd - (w.rows.reduce((s, x) => s + (x.part.listing?.price.amount ?? 0), 0) + (w.mount?.listing?.price.amount ?? 0))) < 0.01);
  check("…and not also left as a note", !w.notes.some((n) => /mount|canopy/i.test(n)), w.notes.join(" | "));
  const described = fromCatalogue("dji whoop");
  check("the described build and its copied list name it under the frame", Boolean(described.mount) && partsListText(described).split("\n")[1]?.includes(described.mount!.name),
    partsListText(described).split("\n").slice(0, 3).join(" / "));

  // No whoop in the catalogue carries the O4 Pro, so the honest answer is "not yet" — never a 5".
  const o4whoop = build("o4 pro whoop");
  check('"o4 pro whoop" is read as a whoop, never quietly built as a 5"', o4whoop.request.frameClass === "whoop" && o4whoop.target?.frameClass !== "freestyle_5",
    `${o4whoop.status} ${JSON.stringify(o4whoop.target)} ${o4whoop.notes.join(" | ")}`);
  const o4w = build("o4 air unit whoop");
  check('"o4 air unit whoop" builds a whoop around the O4', o4w.status === "built" && o4w.target?.frameClass === "whoop" && sound(o4w) === null,
    `${o4w.status} ${JSON.stringify(o4w.target)} ${o4w.notes.join(" | ")}`);
}

console.log("\nDJI GOGGLES ON A DIGITAL WHOOP — AS DJI LISTS THEM");
{
  // 2026-11-15: "mini whoop digital with DJI Integra goggles" couldn't be built: the catalogue had
  // Goggles 2, Integra and N3 showing only the O4 Pro, where DJI lists them for the plain O4 too.
  for (const s of ["mini whoop digital with DJI Integra goggles", "mini whoop digital, I have DJI Integra goggles", "dji whoop, I have dji goggles n3", "dji whoop, I have dji goggles 2"]) {
    const r = build(s);
    check(`"${s}" → a whoop on the plain O4`, r.status === "built" && r.target?.frameClass === "whoop" && ids(r).includes("dji-o4-air-unit") && sound(r) === null,
      `${r.status} ${r.notes.join(" | ")}`);
  }
  const integra = build("mini whoop digital with DJI Integra goggles");
  check("the Integra they named is the build's goggles", integra.rows.some((x) => x.category === "goggles" && x.part.id === "dji-goggles-integra"));
}

console.log("\nGEAR THE BUILDER OWNS IS RESPECTED");
{
  const flysky = build("I have a flysky fs-i6x, build a whoop");
  check("a FlySky radio can't bind the whoop board's ELRS receiver — said, not hidden",
    flysky.status === "unbuildable" && /FlySky/.test(flysky.notes.join(" ")), flysky.notes.join(" | "));
  const analog = build("I have DJI goggles 3 and want an analog 5 inch");
  check("DJI goggles + analog → the goggles are the reason", analog.status === "unbuildable" && /goggles cannot show analog/.test(analog.notes.join(" ")));
  const pocket = build("a whoop, I have a radiomaster pocket");
  check("owned ELRS radio → whoop builds, no radio bought", pocket.status === "built" && !pocket.rows.some((x) => x.category === "radio") && sound(pocket) === null);
}

console.log("\nPRIORITY AND SWAPS");
{
  const cheap = build("cheap 5 inch");
  const fast = build("fast 5 inch");
  check("cheap and fast give different builds", ids(cheap).join() !== ids(fast).join());
  const base = build("5 inch");
  const battery = base.rows.find((x) => x.category === "battery")!;
  const alt = battery.alternatives[0];
  check("a filled part offers alternatives that fit", Boolean(alt));
  if (alt) {
    const swapped = build("5 inch", { pins: { battery: alt.id } });
    check("swapping one in keeps it, and the build stays sound",
      swapped.status === "built" && ids(swapped).includes(alt.id) && sound(swapped) === null);
  }
}

console.log("\nEVERY EXAMPLE OPENS IN THE STEP-BY-STEP BUILDER UNCHANGED");
for (const s of ["5 inch 6S with the SoloGood F405 stack and an O4 Pro. I have a Boxer and DJI Goggles 3", "cheap 3 inch toothpick analog", "a whoop, I have a radiomaster pocket", "durable 7 inch", "cinewhoop", "5 inch line of sight"]) {
  const r = fromCatalogue(s);
  const state = toBuildState(r);
  const settled = state ? revalidateContracts(state) : null;
  check(`"${s}"`, Boolean(settled) && settled!.cleared.length === 0, settled?.cleared.map((c) => `${c.label}: ${c.reason}`).join(" | ") ?? "no state");
}

console.log("\nPARSER EDGE CASES");
{
  check("empty text → empty", build("").status === "empty");
  check("nonsense → no parts invented", build("hello there").rows.every((x) => x.origin !== "named"));
  check("unknown brand + known noun is reported", parseRequest("lumenier frame", db).mentions[0]?.status === "unknown");
  const r = parseRequest("I have a Boxer but I want DJI goggles 3", db);
  check('"I have X but I want Y" → X owned, Y wanted',
    r.mentions.find((m) => m.category === "radio")?.owned === true && r.mentions.find((m) => m.category === "goggles")?.owned === false);
}


// ── The Gemini path, with stand-ins for Gemini and the shops ────────────────────────────────

type Fake = { understand: unknown; suggest?: unknown; confirm?: unknown; urlsRead?: string[] };
function fakeGemini(f: Fake) {
  const calls = { understand: 0, suggest: 0, confirm: 0, prompts: [] as string[] };
  const generate = async (o: { system: string; prompt: unknown }): Promise<GeminiAnswer> => {
    calls.prompts.push(String(o.prompt));
    if (o.system.startsWith("You read FPV part makers")) {
      calls.confirm++;
      return { data: f.confirm ?? { pages: [] }, model: "fake", urlsRead: f.urlsRead ?? [] };
    }
    if (o.system.startsWith("You pick real FPV parts")) {
      calls.suggest++;
      return { data: f.suggest ?? { parts: [] }, model: "fake", urlsRead: [] };
    }
    calls.understand++;
    return { data: f.understand, model: "fake", urlsRead: [] };
  };
  return { generate, calls };
}
const listingFor = (id: string, title: string, amount: number, seller = "Pyrodrone") => ({
  id, providerId: "shop", title, imageUrl: "", price: { amount, currency: "USD" }, purchaseUrl: `https://${seller.toLowerCase()}.com/products/${id}`,
  seller: { name: seller, verified: true }, inStock: true, fetchedAt: "",
});
/** Shops that sell only the SpeedyBee stack; everything else comes from the verified listings. */
const fakeOffers = async (q: { slot: string; brand: string; model: string; verifiedId?: string }): Promise<Offer[]> => {
  const out: Offer[] = [];
  const v = q.verifiedId ? VERIFIED_PARTS.find((p) => p.id === q.verifiedId)?.listing : null;
  if (/speedybee/i.test(q.brand) && /v5/i.test(q.model)) out.push({ listing: listingFor("sb-v5", "SpeedyBee F405 V5 Stack", 119.99, "Rotor Riot"), quantity: 1, source: "shop" });
  if (v) out.push({ listing: v, quantity: 1, source: "verified" });
  return out;
};

const SENTENCE = "I want a five inch drone with uh, f4 or five speedy B V5 stack and um neon motors uh and uh 04 pro air unit";
const item = (said: string, slot: string, brand: string, model: string, extra: Record<string, unknown> = {}) => ({
  said, readAs: `${brand} ${model}`, confidence: "sure", owned: false, slot, brand, model, matchTerms: [] as string[], makerUrl: "", specs: {}, ...extra,
});
const heard = (items: unknown[], extra: Record<string, unknown> = {}) => ({ frameClass: "unsaid", cells: "unsaid", video: "unsaid", priority: "neutral", budgetUsd: 0, items, ...extra });
const userHeard = heard(
  [
    item("f4 or five speedy B V5 stack", "aio_fc_esc", "SpeedyBee", "F405 V5 55A 30x30 Stack", {
      matchTerms: ["speedybee", "f405", "v5"], makerUrl: "https://www.speedybee.com/speedybee-f405-v5-55a-stack/", specs: { mount: "30.5x30.5 M4", escContinuousA: 55 },
    }),
    item("neon motors", "motor", "MEPS", "SZ2207 1950KV Neon Green (set of 4)", {
      confidence: "guess", matchTerms: ["meps", "sz2207"], specs: { mount: "16x16 M3", shaft: "M5", kv: 1950, cellsMin: 4, cellsMax: 6, stator: "2207" },
    }),
    item("04 pro air unit", "vtx_cam_combo", "DJI", "O4 Air Unit Pro", { matchTerms: ["dji", "o4", "pro"] }),
  ],
  { frameClass: "freestyle_5" }
);

(async () => {
  console.log("\nGEMINI PATH: THE USER'S OWN SENTENCE");
  {
    const g = fakeGemini({
      understand: userHeard,
      confirm: { pages: [{ index: 3, readable: true, specs: { mount: "30.5x30.5", cellsMin: 3, cellsMax: 6, escContinuousA: 55 }, quotes: [{ fact: "voltage", says: "Input Voltage 3-6S LiPo battery" }] }] },
      urlsRead: ["https://www.speedybee.com/speedybee-f405-v5-55a-stack/"],
    });
    let partial: DescribedBuild | null = null;
    const b = await designBuild(SENTENCE, { generate: g.generate, offers: fakeOffers, onPartial: (p) => (partial = p) });
    check("built", b.status === "built", `${b.status} ${b.conflicts.map((c) => c.reason).join(" | ")}`);
    check("every slot a 5\" DJI build needs has a part — none left out", Boolean(b.slots?.length) && b.slots!.every((s) => s.filled),
      b.slots?.filter((s) => !s.filled).map((s) => `${s.slot}: ${s.reason}`).join(" | "));
    for (const slot of ["frame", "motor", "props", "aio_fc_esc", "vtx_cam_combo", "rx", "battery", "radio", "goggles"]) {
      check(`…including the ${slot}`, b.parts.some((p) => p.slot === slot));
    }
    const named = b.parts.filter((p) => p.named);
    check("all three named parts are kept", named.length === 3, named.map((p) => p.model).join(", "));
    const stack = b.parts.find((p) => p.slot === "aio_fc_esc")!;
    check("the SpeedyBee F405 V5 stack is in, not a SoloGood or a V4", stack.brand === "SpeedyBee" && /V5/.test(stack.model));
    check("…bought where it's cheapest: the shop that ships worldwide", stack.listing?.seller.name === "Rotor Riot" && stack.listingSource === "shop");
    check("…its specs read from SpeedyBee's own page, with the quote", stack.specSource === "maker" && stack.sources[0]?.says?.includes("3-6S") === true);
    check("…and its screw thread is flagged, not assumed", stack.unconfirmed.some((u) => /thread/.test(u)) && stack.facts.every((f) => !/M4/.test(f.value)),
      `${stack.facts.map((f) => f.value).join(", ")} | ${stack.unconfirmed.join(", ")}`);
    const air = b.parts.find((p) => p.slot === "vtx_cam_combo")!;
    check("\"04 pro air unit\" is matched to the verified O4 Air Unit Pro", air.verifiedId === "dji-o4-air-unit-pro" && air.specSource === "verified");
    const motor = b.parts.find((p) => p.slot === "motor")!;
    check("a part no shop has gets a search link, never a made-up listing", motor.listing === null && motor.searchUrl.startsWith("https://www.amazon.com/s?k="));
    check("the guess for \"neon motors\" is shown as a guess", b.reading.find((r) => r.said === "neon motors")?.confidence === "guess" && b.notes.some((n) => n.includes("neon motors")));
    check("the parts it filled came from the checked catalogue", b.parts.filter((p) => !p.named && !p.owned).every((p) => p.filledBy === "catalogue" && p.verifiedId));
    check("an early result came first, with every part already chosen", partial !== null && (partial as DescribedBuild).pending === true && (partial as DescribedBuild).parts.length === b.parts.length);
    check("one small Gemini call to understand, one to read the maker's page, none to design", g.calls.understand === 1 && g.calls.confirm === 1 && g.calls.suggest === 0);
    check("the understand prompt is just the sentence (fast)", g.calls.prompts[0].length < 400 && g.calls.prompts[0].includes("speedy B V5"));
    const sound = checkBuild(b.parts.filter((p) => p.verifiedId).map((p) => {
      const sheet = VERIFIED_PARTS.find((v) => v.id === p.verifiedId)!;
      return { slot: p.slot, name: `${p.brand} ${p.model}`, specs: specsOfSheet(sheet), sheet };
    }), b.target!);
    check("the catalogue parts don't clash with each other", sound.clashes.length === 0, sound.clashes.map((c) => c.reason).join(" | "));
    check("the total counts only parts with a listing", Math.abs(b.totalUsd - b.parts.reduce((s, p) => s + (p.listing && !p.owned ? p.listing.price.amount * p.quantity : 0), 0)) < 0.01);
  }

  console.log("\nGEMINI PATH: A SLOT THE CATALOGUE CAN'T FILL GOES TO GEMINI, NEVER MISSING");
  {
    // A named 5" frame whose arms take 12x12 motors: no verified 5" motor mounts 12x12.
    const frameOnly = heard([
      item("Acme 12 frame", "frame", "Acme", "Twelve 5 Frame", { specs: { frameClass: "freestyle_5", motorMounts: ["12x12"], stackMounts: ["30.5x30.5"], maxPropInch: 5.1, cameraWidthsMm: [19, 20], airUnits: ["dji_o4_pro"] } }),
    ], { frameClass: "freestyle_5", cells: "6S", video: "dji" });
    const withSuggest = fakeGemini({
      understand: frameOnly,
      suggest: { parts: [{ slot: "motor", brand: "Acme", model: "1606 1900KV (set of 4)", matchTerms: ["acme", "1606"], makerUrl: "", why: "12x12 mount", specs: { mount: "12x12", shaft: "M5", kv: 1900, cellsMin: 4, cellsMax: 6 } }] },
    });
    const b = await designBuild("a 5 inch on the Acme 12 frame", { generate: withSuggest.generate, offers: fakeOffers });
    const motor = b.parts.find((p) => p.slot === "motor");
    check("the motor slot is filled — by Gemini, since nothing checked fits", b.status === "built" && motor?.filledBy === "gemini", `${b.status} ${motor?.model} ${b.notes.join(" | ")}`);
    check("Gemini was asked for that one part only", withSuggest.calls.suggest === 1 && withSuggest.calls.prompts.some((p) => p.includes("PICK ONE PART FOR EACH OF:\n- motor")));
    check("every slot filled", Boolean(b.slots?.every((s) => s.filled)), b.slots?.filter((s) => !s.filled).map((s) => s.slot).join(", "));

    const noSuggest = fakeGemini({ understand: frameOnly, suggest: { parts: [] } });
    const gap = await designBuild("a 5 inch on the Acme 12 frame", { generate: noSuggest.generate, offers: fakeOffers });
    const motorSlot = gap.slots?.find((s) => s.slot === "motor");
    check("if Gemini can't fill it either, the gap is shown with the reason — never hidden", motorSlot?.filled === false && Boolean(motorSlot?.reason) && gap.notes.some((n) => n.includes("motors")),
      JSON.stringify(motorSlot));
  }

  console.log("\nGEMINI PATH: NAMED PARTS THAT DON'T FIT → CONFLICT, NOTHING SWAPPED");
  {
    const g = fakeGemini({
      understand: heard([
        item("Volador VD5 frame", "frame", "FlyFishRC", "Volador II VD5 O4 Pro Deadcat", { matchTerms: ["flyfishrc", "volador", "vd5"] }),
        item("tiny 1404 motors", "motor", "Acme", "1404 3800KV", { specs: { mount: "9x9", shaft: "1.5mm", kv: 3800, cellsMin: 3, cellsMax: 4 } }),
      ]),
    });
    const b = await designBuild("Volador VD5 frame with tiny 1404 motors", { generate: g.generate, offers: fakeOffers });
    check("conflict, with no parts list", b.status === "conflict" && b.parts.length === 0);
    check("…naming the two parts the builder said", b.conflicts.some((c) => c.said.includes("Volador VD5 frame") && c.said.includes("tiny 1404 motors")), JSON.stringify(b.conflicts));
    check("…and why (the hole patterns)", b.conflicts.some((c) => /9x9|16x16/.test(c.reason)), b.conflicts.map((c) => c.reason).join(" | "));
    check("nothing else was asked of Gemini", g.calls.suggest === 0 && g.calls.confirm === 0);

    const two = fakeGemini({ understand: heard([item("SoloGood F405 stack", "aio_fc_esc", "SoloGood", "F405 55A Stack", { matchTerms: ["sologood", "f405"] }), item("SoloGood F722 stack", "aio_fc_esc", "SoloGood", "F722 60A Stack", { matchTerms: ["sologood", "f722"] })]) });
    const t2 = await designBuild("SoloGood F405 stack and the SoloGood F722 stack", { generate: two.generate, offers: fakeOffers });
    check("two stacks named → conflict: a quad takes one", t2.status === "conflict" && /takes one/.test(t2.conflicts[0]?.reason ?? ""));
  }

  console.log("\nGEMINI PATH: WHAT GEMINI SAYS IS CHECKED, NOT TRUSTED");
  {
    const g = fakeGemini({ understand: heard([item("O4 air unit", "vtx_cam_combo", "DJI", "O4 Air Unit", { matchTerms: ["dji", "o4"] })]) });
    const b = await designBuild("5 inch with an O4 air unit", { generate: g.generate, offers: fakeOffers });
    check("the non-Pro O4 is never matched to the verified O4 Pro", b.parts.find((p) => p.slot === "vtx_cam_combo")?.verifiedId !== "dji-o4-air-unit-pro");
    const page = fakeGemini({
      understand: userHeard,
      confirm: { pages: [{ index: 3, readable: true, specs: { cellsMin: 3, cellsMax: 6 }, quotes: [] }] },
      urlsRead: ["https://example.com/some-other-page"],
    });
    const notRead = await designBuild(SENTENCE, { generate: page.generate, offers: fakeOffers });
    check("specs 'from a page' the tool never fetched don't count as the maker's", notRead.parts.find((p) => p.slot === "aio_fc_esc")?.specSource === "gemini");
    const dropped = await designBuild(SENTENCE, { generate: fakeGemini({ understand: userHeard }).generate, offers: fakeOffers, drop: ["neon motors"] });
    check("\"Build without\" leaves that part out and fills the slot from the catalogue", dropped.status === "built" && dropped.parts.find((p) => p.slot === "motor")?.filledBy === "catalogue");
    const cheap = await designBuild("a 5 inch under $400", { generate: fakeGemini({ understand: heard([], { budgetUsd: 400 }) }).generate, offers: fakeOffers });
    check("a budget in the sentence makes it pick cheapest-first", cheap.priority === "budget" && cheap.budgetUsd === 400);
  }

  console.log("\nOFFLINE: NO GEMINI → THE VERIFIED CATALOGUE, AND IT SAYS SO");
  {
    const b = fromCatalogue(SENTENCE, [], "Every Gemini model was busy or out of quota just now.");
    check("built from the catalogue", b.engine === "catalogue" && b.status === "built");
    check("…saying why and what that means", Boolean(b.notes[0]?.includes("busy") && b.notes[0]?.includes("only the verified catalogue")));
    check("…and an all-verified build still opens in step by step", handoffBlocker(b) === null);
  }

  console.log("\nLISTINGS: THE EXACT PRODUCT OR NOTHING");
  {
    const v4 = findListing({ slot: "aio_fc_esc", brand: "SpeedyBee", model: "F405 V4 55A Stack", matchTerms: ["speedybee", "f405", "v4"] }, false);
    check("asking for a V4 never returns the V5", v4.listing?.id !== "amazon-B0HJ1RWGWR");
    const kv = findListing({ slot: "motor", brand: "EMAX", model: "ECO II 2207 1900KV", matchTerms: ["emax", "eco", "2207"] }, true);
    check("a motor listing's selected KV must be the one asked for", kv.listing !== null && /1900kv/i.test(kv.listing.title) && !/-\s*2400kv\s*$/i.test(kv.listing.title), kv.listing?.title);
    check("single motors are bought four at a time", kv.quantity === 4);
    const listing = (id: string, title: string, amount: number) =>
      ({ id, providerId: "amazon", title, imageUrl: "https://example.com/x.jpg", price: { amount, currency: "USD" }, purchaseUrl: `https://www.amazon.com/dp/${id}`, seller: { name: "x", verified: false }, inStock: true, fetchedAt: "" });
    const shop = () => [
      listing("ANTENNA", "DJI O4 Air Unit Pro Antenna", 19.99),
      listing("CABLE", "DJI O4 Air Unit Pro Coaxial Cable 120mm", 12.99),
      listing("MODULE", "DJI O4 Air Unit Pro Camera Module", 109),
      listing("NONPRO", "DJI O4 Air Unit - Digital Transmission System", 139),
      listing("DRONE", "CL2-AIR 6S 5\" Built & Tuned Drone - DJI O4 Pro", 790),
      listing("REAL", "DJI O4 Air Unit Pro for FPV Drone, Digital Transmission System", 239),
    ];
    const cheapest = findListing({ slot: "vtx_cam_combo", brand: "DJI", model: "O4 Air Unit Pro", matchTerms: ["dji", "o4", "pro"] }, true, shop);
    check("no accessory, module, non-Pro or whole drone is offered as the O4 Pro — even when cheaper", cheapest.listing?.id === "REAL", cheapest.listing?.title);
    const offers = await findOffers({ slot: "motor", brand: "EMAX", model: "ECO II 2207 1900KV", matchTerms: ["emax", "eco", "2207"] }, {
      shops: async () => [listingFor("eco-1900", "Emax ECO II Series 2207-1900KV Motor", 15.99)],
      saved: () => [],
    });
    check("shop motors sold singly are priced as a set of four", offers[0]?.quantity === 4 && offers[0]?.source === "shop");
    // 2026-10-11: the Boxer radio was offered as a RadioMaster RP4TD receiver — "RadioMaster … ELRS" in both.
    const boxer = await findOffers({ slot: "radio", brand: "RadioMaster", model: "Boxer ELRS", matchTerms: ["radiomaster", "elrs"] }, {
      shops: async () => [listingFor("rp4td", "RadioMaster RP4TD ELRS 2.4GHz Diversity Receiver", 33.99), listingFor("er8", "RadioMaster ER8 2.4GHz ELRS PWM Receiver", 21.99)],
      saved: () => [],
    });
    check("a receiver is never offered as the radio", boxer.length === 0, boxer.map((o) => o.listing.title).join(" | "));
    const bores = await findOffers({ slot: "props", brand: "Gemfan", model: "2015 2-blade", verifiedId: "gemfan-2015" }, {
      shops: async () => [listingFor("g2015-1mm", "Gemfan Hurricane 2015-2 PC 1mm shaft Durable 2-Blade Prop 4CW+4CCW", 5.99)],
      saved: () => [],
    });
    check("a prop listing for a different shaft bore is never offered", bores.every((o) => !/1mm shaft/.test(o.listing.title)), bores.map((o) => o.listing.title).join(" | "));
    const fakeShop: typeof fetch = async () =>
      new Response(JSON.stringify({ resources: { results: { products: [{ title: "HGLRC 2-inch Talon frame for cinewhoop", handle: "talon", price: "2.00", price_max: "24.99", available: true }] } } }), { status: 200 });
    const priced = await searchShops("hglrc talon", fakeShop);
    check("a shop page with a $2 spare beside the frame shows the frame's price, not $2", priced.length > 0 && priced.every((l) => l.price.amount === 24.99), priced.map((l) => l.price.amount).join(", "));
    const shipping = SHOPS.filter((s) => s.shipsGlobally);
    // Its own words that it ships abroad — or, where a store has no shipping sentence, its own
    // country selector selling to Israel.
    check("every shop searched shows its own words that it ships internationally",
      shipping.length > 0 && shipping.every((s) => s.evidence && /international|worldwide|most countries|remote countries|outside of the united states|israel/i.test(s.evidence.says)),
      shipping.filter((s) => !/international|worldwide|most countries|remote countries|outside of the united states|israel/i.test(s.evidence?.says ?? "")).map((s) => s.name).join(", "));
  }

  console.log("\nA COMPLETE LIST, NO BUY LINKS, NO LINE OF SIGHT (2026-11-16)");
  {
    for (const sentence of ["a mini whoop, DJI", "analog mini whoop"]) {
      const b = fromCatalogue(sentence);
      check(`“${sentence}” builds`, b.status === "built", b.notes.join(" | "));
      const hasRx = b.parts.some((p) => p.slot === "rx") || (b.builtIn ?? []).some((x) => x.slot === "rx");
      check(`…and says where its receiver is (bought, or built into another part)`, hasRx, JSON.stringify(b.builtIn));
      check(`…every built-in part sits under a part that is in the list`, (b.builtIn ?? []).every((x) => b.parts.some((p) => p.slot === x.bySlot)));
      const text = partsListText(b);
      check(`…its copied list has no links`, !/https?:\/\//.test(text), text.match(/https?:\/\/\S+/)?.[0] ?? "");
      const goggles = b.parts.find((p) => p.slot === "goggles");
      check(`…its goggles are goggles, at a goggles price`, !goggles?.listing || goggles.listing.price.amount > 40, `${goggles?.model} $${goggles?.listing?.price.amount}`);
      const airUnit = b.parts.find((p) => p.slot === "vtx_cam_combo");
      check(`…its air unit, if it has one, is priced like an air unit`, !airUnit?.listing || airUnit.listing.price.amount > 60, `${airUnit?.model} $${airUnit?.listing?.price.amount}`);
    }
    const los = fromCatalogue("5 inch line of sight");
    check("“line of sight” no longer makes a drone with no camera", los.status === "built" && los.target?.video !== "none", `${los.status} ${los.target?.video}`);
    check("…and the builder is told every build here is FPV", los.notes.some((n) => /flown FPV/.test(n)), los.notes.join(" | "));
    check("no sentence reads as a no-camera build", ["no camera 5 inch", "3 inch los", "whoop no fpv"].every((s) => parseRequest(s, NAMEABLE_PARTS).video !== "none"));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
})();
