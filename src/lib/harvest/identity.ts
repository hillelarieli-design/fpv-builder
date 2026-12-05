import { norm } from "./text";

/**
 * WHO MADE IT, AND IS IT THE SAME PRODUCT. A shop's "vendor" field is not a brand (Holybro's says
 * "PCBA", CNHL's names a battery series, Rotor Riot puts its own name on what it resells), so the
 * brand is read from the title against the FPV makers below, and a maker's own store stands in
 * for a title that names no one.
 */

const BRANDS: Array<[string, RegExp]> = [
  ["BETAFPV", /^beta\s?fpv\b/],
  ["iFlight", /^iflight\b/],
  ["GEPRC", /^geprc\b/],
  ["TBS", /^(tbs|team black ?sheep)\b/],
  ["T-Motor", /^(t-?motor|t-?hobby|tmotor)\b/],
  ["RadioMaster", /^radio ?master\b/],
  ["Gemfan", /^gemfan\b/],
  ["HQProp", /^hq ?prop\b|^hq\b/],
  ["GNB", /^(gaoneng|gnb)\b/],
  ["Tattu", /^tattu\b/],
  ["CNHL", /^cnhl\b/],
  ["Bonka", /^bonka\b/],
  ["DOGCOM", /^dogcom\b/],
  ["Ovonic", /^ovonic\b/],
  ["Auline", /^auline\b/],
  ["Hypetrain", /^hypetrain\b/],
  ["Pirat", /^pirat\b/],
  ["Emax", /^emax\b/],
  ["RCINPOWER", /^rcinpower\b/],
  ["VCI", /^vci\b/],
  ["Xnova", /^xnova\b/],
  ["Hyperlite", /^hyperlite\b/],
  ["BrotherHobby", /^brother ?hobby\b/],
  ["SpeedyBee", /^speedy ?bee\b/],
  ["Foxeer", /^foxeer\b/],
  ["Caddx", /^caddx(?:fpv)?\b/],
  ["Walksnail", /^walksnail\b/],
  ["DJI", /^dji\b/],
  ["HDZero", /^hd ?zero\b/],
  ["RunCam", /^runcam\b/],
  ["Happymodel", /^happy ?model\b/],
  ["Flywoo", /^flywoo\b/],
  ["FlyFishRC", /^fly ?fish ?(?:-?rc)?\b/],
  ["Diatone", /^(diatone|mamba)\b/],
  ["AxisFlying", /^axis ?flying\b/],
  ["Lumenier", /^lumenier\b/],
  ["ImpulseRC", /^impulse ?rc\b/],
  ["Armattan", /^armattan\b/],
  ["Quadifier", /^quadifier\b/],
  ["Five33", /^five33\b/],
  ["Holybro", /^holybro\b|^kakute\b/],
  ["Matek", /^matek\b/],
  ["JHEMCU", /^jhemcu\b/],
  ["Sequre", /^sequre\b/],
  ["MicoAir", /^micoair\b/],
  ["DarwinFPV", /^darwin ?fpv\b/],
  ["HGLRC", /^hglrc\b/],
  ["Skyzone", /^sky ?zone\b/],
  ["Fat Shark", /^fat ?shark\b/],
  ["Orqa", /^orqa\b/],
  ["Jumper", /^jumper\b/],
  ["FrSky", /^frsky\b/],
  ["FlySky", /^fly ?sky\b/],
  ["Azure Power", /^azure\b/],
  ["DAL", /^dal(?:prop)?\b/],
  ["Ethix", /^ethix\b/],
  ["NewBeeDrone", /^newbee ?drone\b/],
  ["Sub250", /^sub250\b/],
  ["Shen Drones", /^shen ?drones?\b/],
  ["FPVCycle", /^fpv ?cycle\b/],
  ["Quadmula", /^quadmula\b/],
  ["Rotor Riot", /^rotor ?riot\b/],
  ["Pyrodrone", /^pyrodrone\b/],
  ["Aikon", /^aikon\b/],
  ["FETtec", /^fettec\b/],
  ["Hobbywing", /^hobby ?wing\b/],
  ["Radiolink", /^radiolink\b/],
  ["Kayou", /^kayou\b/],
  ["Catalyst Machineworks", /^catalyst\b/],
  ["Vifly", /^vifly\b/],
  ["Mobula", /^mobula\b/],
  ["TrueRC", /^true ?rc\b/],
  ["Uranus", /^uranus\b/],
];

/** Stores run by one maker: a title there that names no brand is that maker's product. */
const MAKER_STORE: Record<string, string> = {
  "betafpv.com": "BETAFPV",
  "www.hglrc.com": "HGLRC",
  "www.diatone.us": "Diatone",
  "www.flyfish-rc.com": "FlyFishRC",
  "www.skyzonefpv.com": "Skyzone",
  "caddxfpv.com": "Caddx",
  "shop.holybro.com": "Holybro",
  "www.chinahobbyline.com": "CNHL",
  "www.fpvcycle.com": "FPVCycle",
  "www.quadmula.com": "Quadmula",
  "shop.emaxmodel.com": "Emax",
};

function brandIn(text: string): string | null {
  const n = norm(text);
  for (const [name, re] of BRANDS) if (re.test(n)) return name;
  return null;
}

/** The maker of a shop product, and its name without the maker in front. */
export function brandAndModel(title: string, vendor: string, host: string): { brand: string; model: string } {
  const clean = title.replace(/\s+-\s+(choose|select|pick)\b.*$/i, "").trim();
  const fromTitle = brandIn(clean);
  if (fromTitle) {
    const words = clean.split(/\s+/);
    // Drop the brand's words from the front of the title.
    let i = 0;
    while (i < Math.min(3, words.length - 1) && brandIn(words.slice(0, i + 1).join(" ")) !== fromTitle) i++;
    return { brand: fromTitle, model: words.slice(i + 1).join(" ") || clean };
  }
  const brand = brandIn(vendor) ?? MAKER_STORE[host] ?? vendor.trim();
  return { brand, model: clean };
}

const NOISE = new Set(
  "fpv drone drones racing freestyle motor motors brushless frame frames kit prop props propeller propellers battery batteries lipo lihv the for with w and of a an new version edition pcs pc pack packs set sets piece pieces choose color colour colors black white red blue green yellow orange purple pink grey gray clear transparent titanium gold silver teal cyan quad quadcopter compatible".split(
    " "
  )
);

/** The words that name a product, without colour, packaging or category filler. */
export function nameTokens(text: string): string[] {
  return norm(text)
    .replace(/[()[\],/|+&]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[-–.]+|[-–.:]+$/g, ""))
    .filter((w) => w.length > 0 && !NOISE.has(w));
}

/**
 * What a name says comes WITH the product: the words after each "+" ("Goggles X + GT2 Kit + GM3
 * V2" → gt2 kit gm3 v2), and "combo". The goggles alone and the goggles with a kit are two things
 * to buy, though every word of one name is in the other.
 */
function bundleWords(model: string): string {
  const n = norm(model);
  const after = n.split("+").slice(1).flatMap((s) => nameTokens(s.replace(/[(（].*$/, "")));
  return [...new Set([...after, ...(/\bcombo\b/.test(n) ? ["combo"] : [])])].sort().join(" ");
}

/**
 * Words that name a video system. "VR04 FPV Goggles" (analog) and "VR04 HD FPV Goggles" (BetaFPV's
 * digital ArtLynk only) share every other word, and were merged into one part sold with the HD
 * listing on an analog build. A system word on one name and not the other is a different product.
 */
const SYSTEM_WORDS = new Set(["hd", "digital", "analog", "analogue", "o3", "o4", "walksnail", "avatar", "hdzero", "vista", "artlynk", "p1"]);
const systemWords = (model: string) => nameTokens(model).filter((w) => SYSTEM_WORDS.has(w)).sort().join(" ");

/** Whether two products' names are the same product: one maker, and nearly the same naming words. */
export function sameName(a: { brand: string; model: string }, b: { brand: string; model: string }): boolean {
  if (norm(a.brand) !== norm(b.brand)) return false;
  if (bundleWords(a.model) !== bundleWords(b.model)) return false;
  if (systemWords(a.model) !== systemWords(b.model)) return false;
  const x = new Set(nameTokens(a.model));
  const y = new Set(nameTokens(b.model));
  if (x.size === 0 || y.size === 0) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  // Every word of the shorter name appears in the longer one, and they share most of their words.
  return both === Math.min(x.size, y.size) && both / Math.max(x.size, y.size) >= 0.6;
}
