/**
 * The shop: what counts as a pre-built drone, what is labelled a kit, what the shop sells and the
 * saved price (and date) it shows, and search.  npm run test:prebuilt
 */
import { readPrebuilt } from "../src/lib/prebuilt/read";
import { SHOP_ITEMS } from "../src/lib/shop/items";
import { CATALOGUED_PARTS, VERIFIED_PARTS } from "../src/lib/compat/catalog";
import { sameName } from "../src/lib/harvest/identity";
import { versionFacts } from "../src/lib/harvest/extract";
import { DIRECT_LISTINGS } from "../src/data/directListings";
import { matchesSearch, searchText, searchTokens } from "../src/lib/shop/search";
import { classify, type ShopProduct } from "../src/lib/harvest/classify";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "✓" : "✗"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
}

const SHOP = { name: "Test Shop", host: "shop.test" };
const product = (title: string, variants: string[] = ["Default Title"], body = "", type = ""): ShopProduct => ({
  id: 1,
  title,
  handle: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  body_html: body,
  vendor: "Brand",
  product_type: type,
  tags: [],
  variants: variants.map((t, i) => ({ id: i, title: t, price: "1", available: true })),
  images: [{ src: "https://cdn.shopify.com/x.jpg" }],
});
const read = (p: ShopProduct) => readPrebuilt(p, SHOP).drone;


console.log("\nWHAT COUNTS AS A PRE-BUILT DRONE");
check("a BNF quad is a drone", read(product('iFlight Nazgul XL5 ECO V1.1 5" Analog 5.8G 1.6W VTX - 6S BNF'))?.kind === "drone");
check("a frame kit is left out", read(product('EMAX BUZZ 5" Freestyle FPV Drone Frame Kit')) === null);
check("props made for a cinewhoop are left out", read(product("HQProp D90MMX3 for Cinewhoop Grey (2CW+2CCW)")) === null);
check("a 'DJI PNP' flight stack is left out", read(product("HobbyWing XRotor F7/45A HD AM32 Stack DJI PNP - 20x20mm")) === null);
check("a PX4 development kit is left out", read(product("PX4 Development Kit - X500 v2")) === null);
check("an LED strip for a drone is left out", read(product("DeepSpaceFPV PHLUX LED Light Strip 3-5V For 5 inch FPV Racing Drone")) === null);

console.log("\nKITS ARE LABELLED AS KITS");
const kit = read(product("BetaFPV Meteor75 Pro Analog FPV RTF Kit ELRS 2.4GHz with VR03 Goggles & LiteRadio 2 SE"));
check("an RTF kit is a kit", kit?.kind === "kit");
check("its contents come from the page", Boolean(kit?.kitContents.includes("goggles") && kit?.kitContents.includes("radio")), JSON.stringify(kit?.kitContents));
check("a 'developer kit' BNF is a drone, not a kit", read(product("NewBeeDrone LionBee 3inch 1S Analog ELRS 2.4GHz BNF AIO developer kit"))?.kind === "drone");
check("every kit in the shop is an RTF / ready-to-fly box", SHOP_ITEMS.filter((d) => d.drone?.kind === "kit").every((d) => /rtf|ready[- ]to[- ]fly|kit|combo|set/i.test(d.name)));

console.log("\nFACTS READ FROM THE PAGE");
const pnpWithElrs = read(product('BetaFPV Pavo20 Pro II 2.2" 4S PNP Cinewhoop Quadcopter (DJI O4 Pro Ready) - ELRS 2.4G'));
check("'PNP (DJI O4 Pro Ready) - ELRS 2.4G' has an ELRS receiver and no air unit",
  pnpWithElrs?.versions[0].rx.kind === "link" && pnpWithElrs.versions[0].video.kind === "none", JSON.stringify(pnpWithElrs?.versions));
const o4pro = read(product("IFlight Helion 10 O4 6S HD 10 inch Long Range Drone W/ DJI O4 Pro FPV System", ["ELRS 2.4GHz"]));
check("'O4 … W/ DJI O4 Pro' is the O4 Pro", o4pro?.versions[0].video.kind === "link" && o4pro.versions[0].video.link === "dji_o4_pro");
const talon = read(product('HGLRC Talon Pro Analog/ HD FPV 3 inch Cinewhoop', ["Analog - 800mW", "HD - Draco A1 Lite+"]));
check("'Analog/ HD' is analog only in its analog version", talon?.versions.some((v) => v.video.kind === "unknown") === true && talon.versions.some((v) => v.video.kind === "link"));
check("'5 in 1 AIO' is not a 5-inch drone", read(product("Emax Tinyhawk Nanoscout HDZero BNF 65mm 08015 Motor 5 in 1 AIO FPV Racing Drone 2.4G ELRS"))?.size.group === "whoop");
check("'Hawk Apex 5inch … HD zero whoop' is a 5-inch, not a whoop", read(product("Emax Hawk Apex 5inch FPV Racing Drone BNF HD zero whoop Runcam Nano"))?.size.group === "five");

console.log("\nTHE SHOP");
const drones = SHOP_ITEMS.filter((i) => i.department === "drones");
const parts = SHOP_ITEMS.filter((i) => i.department !== "drones");
check("the shop sells the pre-built drones", drones.length > 800, `${drones.length}`);
check("…and the parts on sale", parts.length > 500, `${parts.length}`);
check("every department has something", (["frames", "motors", "props", "stacks", "cameras", "vtx", "air_units", "receivers", "batteries", "radios", "goggles"] as const).every((d) => SHOP_ITEMS.some((i) => i.department === d)));
check("only the three lineup radios are sold", SHOP_ITEMS.filter((i) => i.department === "radios").length === 3, SHOP_ITEMS.filter((i) => i.department === "radios").map((i) => i.name).join("; "));
check("item ids are unique", new Set(SHOP_ITEMS.map((i) => i.id)).size === SHOP_ITEMS.length);
check("nothing is read from a shop that keeps bots out (geprc.com)", !SHOP_ITEMS.some((i) => i.url.includes("geprc.com")));
check("every drone carries the price it was read at", SHOP_ITEMS.filter((i) => i.department === "drones").every((i) => (i.savedCents ?? 0) > 0),
  SHOP_ITEMS.filter((i) => i.department === "drones" && !((i.savedCents ?? 0) > 0)).map((i) => i.name).slice(0, 3).join("; "));
check("Amazon items show their saved Amazon price", SHOP_ITEMS.filter((i) => i.shop === "Amazon").every((i) => i.savedCents !== null));
// The static site can't ask a shop again, so every price says when it was read.
const badDate = SHOP_ITEMS.filter((i) => Number.isNaN(Date.parse(i.pricedOn)));
check("every item says when its price was read", badDate.length === 0, badDate.map((i) => i.name).slice(0, 3).join("; "));

console.log("\nLISTED PARTS (sold as listed, not checked for builds)");
const listed = parts.filter((i) => i.checked === false);
const checkedIds = new Set(VERIFIED_PARTS.map((p) => p.listing?.id).filter(Boolean));
check("the shop lists parts beyond the checked ones", listed.length > 400, `${listed.length}`);
check("no listed part is one the builder offers", listed.every((i) => !checkedIds.has(i.id)));
check("no props, radios or batteries are added (the user's balance rule)", !listed.some((i) => ["props", "radios", "batteries"].includes(i.department)));
const perDept = (d: string) => listed.filter((i) => i.department === d).length;
check("motors and frames are capped so they don't swamp the shop", perDept("motors") <= 105 && perDept("frames") <= 110, `motors ${perDept("motors")}, frames ${perDept("frames")}`);
check("goggles, cameras, VTXs, air units, receivers and flight controllers all grew", ["goggles", "cameras", "vtx", "air_units", "receivers", "stacks"].every((d) => perDept(d) > 0));
check("prices stay in the shop's own currency — only the UK shop is in pounds", SHOP_ITEMS.every((i) => (i.currency === "GBP") === (i.shop === "Unmanned Tech")));
const PIECE = /\b(nuts?|spacers?|screws?|cages?|plates?|adapters?|defective)\b/i;
check("no listed part is a piece or accessory", !listed.some((i) => PIECE.test(i.name)), listed.filter((i) => PIECE.test(i.name)).map((i) => i.name).slice(0, 3).join("; "));
check("no listed receiver is just an antenna", !listed.some((i) => i.department === "receivers" && /antennas?\s*$/i.test(i.name)));
check("every part carries the price it was read at", parts.every((i) => typeof i.savedCents === "number" && i.savedCents > 0));

console.log("\nGOGGLES ARE GOGGLES, AND DJI'S OWN LIST SAYS WHAT THEY SHOW (2026-11-15)");
check("a foam pad named after the goggles it fits is not goggles", classify(product("DJI Goggles 2 - Integra Sponge Foam Padding V2 Type B (Narrow)")).category === null);
check("…nor foam, a face plate or a head strap", ["Avatar Goggles L Foam", "DJI Goggles 3 Head Strap", "Goggles X Face Plate"].every((s) => classify(product(s)).category === null));
check("real goggles still are", ["DJI Goggles Integra", "DJI Goggles N3 1080p 54° FOV Digital HD FPV Goggles", "Walksnail Avatar HD Goggles X"].every((s) => classify(product(s)).category === "goggles"));
check("no foam, padding or strap is catalogued as goggles", !CATALOGUED_PARTS.some((p) => p.category === "goggles" && /\b(foam|padding|sponge|straps?)\b/i.test(p.model)));
// DJI's O4 page lists Goggles 2, Integra and N3 under the plain O4 Air Unit, not only the Pro.
for (const id of ["dji-goggles-2", "dji-goggles-integra", "dji-goggles-n3"]) {
  const g = CATALOGUED_PARTS.find((p) => p.id === id);
  check(`${id} shows the plain O4`, g?.category === "goggles" && g.links.includes("dji_o4"));
}
check("every catalogued DJI Goggles N3 shows the plain O4",
  CATALOGUED_PARTS.filter((p) => p.category === "goggles" && /goggles\s*n3/i.test(p.model)).every((p) => p.category === "goggles" && p.links.includes("dji_o4")));

console.log("\nA SPARE IS NEVER SOLD AS THE PART (2026-11-16)");
// A shop page often sells a part and its spares as options of one product. The cheapest option was
// the one listed, so a frame cost a duct's $3.49 and an air unit a cooling fan's $7.99.
check("a board, a cover or a receiver module for goggles is not goggles",
  ["Goggles X Extension Board", "Avatar Goggles L Top Cover", "TBS Fusion Goggle VRx Video Receiver Module", "Walksnail Goggles X Extension Module"].every((s) => classify(product(s)).category === null));
check("goggles sold with a module or a kit still are goggles",
  ["Skyzone Cobra X V4 5.8GHz Diversity FPV Goggles With Steadyview Module & 60 FPS DVR", "Walksnail Avatar HD Goggles X + GM3 V2"].every((s) => classify(product(s)).category === "goggles"));
check("a receiver's plate or adapter is not a receiver",
  ["TBS VTx Rx Plate", "TBS Crossfire Nano Diversity Rx Receiver Adapter"].every((s) => classify(product(s)).category === null));
check("a radio's main board is not a radio", classify(product("LiteRadio 2 SE Radio Transmitter Main Board")).category === null);
check("a radio still is", classify(product("LiteRadio 3 Radio Transmitter")).category === "radio");
const SPARE_NAMED = /\((?:[^()]*\b(?:whoop duct|cooling fan|small foam|nd ?\d+|extension board|top cover|plates?|strap|cable tie|patch antenna|camera only)\b[^()]*)\)\s*$/i;
const spares = CATALOGUED_PARTS.filter((p) => p.origin && p.listing && SPARE_NAMED.test(p.listing.title) && !/\bwith\b/i.test(p.listing.title.match(/\(([^()]*)\)\s*$/)?.[1] ?? ""));
check("no catalogued part is listed as its own duct, fan, foam, filter, plate or strap", spares.length === 0, spares.map((p) => p.listing!.title).slice(0, 3).join("; "));
// What a real one costs, at the least: a frame under $4, goggles under $60 or an air unit under $60 is a spare.
const FLOOR: Partial<Record<string, number>> = { goggles: 40, vtx_cam_combo: 60, radio: 20, frame: 4, aio_fc_esc: 15, vtx: 12, camera: 8 };
const tooCheap = CATALOGUED_PARTS.filter((p) => p.listing && FLOOR[p.category] !== undefined && p.listing.price.amount < FLOOR[p.category]!);
check("no goggles, air unit, radio, board, frame, VTX or camera is priced like a spare", tooCheap.length === 0, tooCheap.map((p) => `${p.listing!.title} $${p.listing!.price.amount}`).slice(0, 4).join("; "));
// Analog video here means 5.8GHz; a 1.2GHz or 3.3GHz VTX, or a 4.9GHz version of goggles, sees none of it.
const OFF_BAND = /(?<![\d.])(?:1\.[23]|3\.3)\s*g(?:hz)?\b|\b4\.9\s*g(?:hz)?\b(?!\s*[-~–]\s*6)|\(5\.0g\b/i;
const offBand = CATALOGUED_PARTS.filter((p) => (p.category === "vtx" || p.category === "goggles") && p.listing && OFF_BAND.test(p.listing.title) && !/5\.8\s*g/i.test(p.listing.title));
check("no VTX or goggles for another video band is catalogued as 5.8GHz analog", offBand.length === 0, offBand.map((p) => p.listing!.title).slice(0, 3).join("; "));
const hdo = CATALOGUED_PARTS.filter((p) => p.category === "goggles" && /\bhdo\+?/i.test(p.model));
check("Fat Shark's analog HDO+ goggles are not catalogued as Walksnail", hdo.every((p) => p.category === "goggles" && !p.links.includes("walksnail")), hdo.map((p) => p.model).join("; "));
check("Caddx's Ascent goggles (their own system) are not catalogued as Avatar goggles", !CATALOGUED_PARTS.some((p) => p.category === "goggles" && /\bascent\b/i.test(p.model)));

console.log("\nNO DIGITAL GEAR SOLD AS ANALOG (the VR04 HD bug, 2026-10-19)");
check("'VR04' and 'VR04 HD' goggles are two products, not one", !sameName({ brand: "BETAFPV", model: "VR04 FPV Goggles" }, { brand: "BETAFPV", model: "VR04 HD FPV Goggles" }));
check("the same product at two shops still merges", sameName({ brand: "BETAFPV", model: "VR04 FPV Goggles" }, { brand: "BETAFPV", model: "VR04 FPV Goggles (White)" }));
check("a version named 'VR04 HD' is its own version with an unknown video system", versionFacts("VR04 HD").unnamedDigital === true && !versionFacts("VR04").unnamedDigital);
check("a version that names its system is not 'unnamed'", !versionFacts("DJI O4 Pro").unnamedDigital);
const analogGear = CATALOGUED_PARTS.filter((p) => (p.category === "goggles" && p.links.length === 1 && p.links[0] === "analog") || p.category === "camera" || p.category === "vtx");
// "HD" alone can be marketing on analog gear (Skyzone's "SKY04O PRO … 5.8Ghz 48CH Steadyview … HD
// Racing Headset"): flagged only when the listing says HD/digital and nothing analog.
const SAYS_ANALOG = /\b(analog(?:ue)?|5\.8\s*g(?:hz)?|48\s*ch|steadyview|rapidfire|fusion)\b/i;
const soldAsHd = analogGear.filter((p) => p.listing && /\b(hd|digital)\b/i.test(p.listing.title) && !SAYS_ANALOG.test(p.listing.title));
check("no analog-only goggles, camera or VTX is sold with an HD/digital listing", soldAsHd.length === 0, soldAsHd.map((p) => `${p.model} → ${p.listing!.title}`).slice(0, 3).join("; "));

console.log("\nAN AIR UNIT ALWAYS HAS SOMEWHERE TO GO (the Air75 II bug, 2026-10-20)");
const air75 = CATALOGUED_PARTS.find((p) => p.category === "frame" && /air75 ii/i.test(p.model));
check("the Air75 II frame's O4 canopy is sold separately, not included",
  air75?.category === "frame" && air75.airUnits.some((u) => u.link === "dji_o4" && !u.included && u.mountListingId === "betafpv-canopy-o4-air-unit"), JSON.stringify(air75?.category === "frame" ? air75.airUnits : null));
check("the separately sold canopy is a real listing the build can buy", Boolean(DIRECT_LISTINGS["betafpv-canopy-o4-air-unit"]?.purchaseUrl));
const canopyListed = CATALOGUED_PARTS.filter((p) => p.category === "frame" && p.origin && p.airUnits.some((u) => u.included) && p.sources.some((s) => s.says.some((l) => /^canop(?:y|ies)\s*[:|]/i.test(l.trim()) && /\b(o3|o4|walksnail|avatar|hd ?zero)\b/i.test(l))));
check("no harvested frame counts a 'Canopy: …' list of options as a mount in the box", canopyListed.length === 0, canopyListed.map((p) => p.model).join("; "));

console.log("\nSEARCH");
const texts = new Map(SHOP_ITEMS.map((i) => [i.id, searchText(i)]));
const find = (q: string, dept = "drones") => SHOP_ITEMS.filter((i) => i.department === dept && matchesSearch(texts.get(i.id)!, searchTokens(q)));
const minis = find("mini whoop");
check("'mini whoop' finds whoops", minis.length > 50 && minis.every((d) => /whoop/i.test(`${d.name} ${d.tags.join(" ")}`)), `${minis.length}`);
const fives = find("5 inch");
check("'5 inch' finds 5\" drones and never a 3.5\"", fives.length > 10 && fives.every((d) => !/3\.5/.test(d.tags[0])), fives.filter((d) => /3\.5/.test(d.tags[0])).map((d) => d.name).join("; "));
check("'seven inch' finds 7\" drones", find("seven inch").length > 0);
check("'DJI O4' finds O4 drones", find("DJI O4").length > 10);
check("'2207' finds 2207 motors", find("2207", "motors").length > 5);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
