import type { RadioLink } from "@/lib/compat/contracts";
import type { ShopProduct } from "@/lib/harvest/classify";
import { videoLinks } from "@/lib/harvest/parse";
import { htmlToLines, norm } from "@/lib/harvest/text";
import type { KitItem, PrebuiltDrone, PrebuiltVersion, RxReading, SizeGroup, SizeReading, VideoReading } from "./types";

/**
 * Reads one shop product as a pre-built drone, or says why it is not one.
 *
 * The same standard as the parts harvest: every fact the page uses to sort a drone into "works with
 * your gear" comes from a line of the shop's own page, kept as a quote. A fact the page doesn't state
 * — or states two ways — is "unknown", and an unknown is never shown as a match.
 */

export type Read = { drone: PrebuiltDrone } | { drone: null; why: string };

// ── What counts as a pre-built drone ────────────────────────────────────────────────────────────

/** Words that make a title a whole aircraft on their own. */
const DEFINITE = /\b(bnf|pnp|rtf|ready[- ]to[- ]fly|bind[- ]?(?:and|n|&)[- ]?fly|built\s*(?:&|and)\s*tuned|fpv kit|whoop kit|starter kit|racing kit|advanced kit)\b/;
/** Words that make it an aircraft when nothing says it is a part of one. */
const AIRCRAFT = /\b(quadcopter|drone|whoop|cinewhoop|toothpick|micro quad)\b/;
/** Shop categories that only hold aircraft. */
const DRONE_TYPES = new Set(["bnf", "brushless quad", "rtf kit", "drones", "drone"]);

/** Never a pre-built FPV quad, whatever else the title says. */
const NOT_PREBUILT =
  /\b(frame\s*kit|framekit|hardware kit|mounting kit|power kit|spare|replacement|repair|parts?|accessor(?:y|ies)|tapes?|carbon board|top board|helicopter|heli|soccer|development|dev kit|pixhawk|px4|arf|almost[- ]ready|diy|airplane|plane|wing|glider|fixed[- ]wing|documentary|blu-?ray|t-?shirt|hoodie|hat|sticker|decal|backpack|gift card|simulator|manual|led|light strip|buzzer|finder|locator|pods?|flags?|banners?|gates?|obstacles?|case|cover|3d prints?|prints only|carbon only|solder[- ]it[- ]yourself|defective|b-?stock|open box|refurbished|pre-?owned|second[- ]hand)\b|说明|手册/;
/** "Props for Cinewhoop", "LED strip for 5 inch FPV Racing Drone": made for a drone, not one. */
const MADE_FOR_A_DRONE = /\bfor\b.*\b(drones?|quads?|quadcopters?|whoops?|cinewhoops?|toothpicks?)\b/;
/** A flight stack or board sold "DJI PNP" (plug-and-play wiring) is a part, not a drone. */
const BOARD = /\b(stack|esc|flight controller|aio board|fc)\b/;
/** A part or accessory for a drone: "Whoop Frame", "Cinewhoop Props", "Battery for Tinyhawk". */
const PART_OF =
  /\b(frames?|motors?|propellers?|props?|batter(?:y|ies)|lipo|chargers?|antennas?|cameras?|vtx|receivers?|flight controller|esc|stack|aio|goggles?|canopy|arms?|screws?|straps?|mounts?|ducts?|guards?|bumpers?|landing|lens|gimbal|pigtails?|cables?|connectors?|bags?|cases?|tools?|parts?|upgrade|air unit|transmitter|radio|controller|remote)\b/;

/** Titles end in a shop's call to action — "- Choose Receiver" — which is not part of the name. */
const cleanTitle = (title: string) => title.replace(/\s+-\s+(choose|select|pick)\b.*$/i, "").replace(/^[★☆\s]+/, "").trim();

function isPrebuilt(p: ShopProduct): string | null {
  const title = norm(cleanTitle(p.title));
  const type = norm(p.product_type ?? "");
  if (NOT_PREBUILT.test(title)) return "frame kit, part, build kit or not a quad";
  if (/\bframe\b/.test(title) && !/\b(bnf|pnp|rtf|built\s*(?:&|and)\s*tuned)\b/.test(title)) return "a frame";
  if (MADE_FOR_A_DRONE.test(title) && !/\b(bnf|rtf)\b/.test(title)) return "made for a drone, not one";
  if (BOARD.test(title) && !AIRCRAFT.test(title) && !/\b(bnf|rtf)\b/.test(title)) return "a flight stack or board";
  // Old "Quadcopter Combo" listings are a frame with motors and ESCs, not a built drone.
  if (/\bcombo\b/.test(title) && !DEFINITE.test(title)) return "a combo of parts";
  if (DEFINITE.test(title)) return null;
  if (DRONE_TYPES.has(type) && !/\b(frames?|propellers?|props?|batter(?:y|ies)|chargers?|pigtails?|parts?)\b/.test(title)) return null;
  if (AIRCRAFT.test(title) && !PART_OF.test(title)) return null;
  return "not a whole drone";
}

// ── Kits ────────────────────────────────────────────────────────────────────────────────────────

/**
 * A ready-to-fly box. "Developer kit", "Mounting kit" and the like are not — "kit" alone is too loose
 * a word, and calling a frame or a board a kit is exactly the confusion the label is there to stop.
 */
const IS_KIT = /\b(rtf|ready[- ]to[- ]fly|fpv kit|whoop kit|starter kit|racing kit|advanced kit|beginner kit|rtf set|fly more combo)\b/;

const KIT_WORDS: Array<[KitItem, RegExp]> = [
  ["goggles", /\b(goggles?|vr0\d|headset|fpv glasses|video glasses)\b/],
  ["radio", /\b(radio|transmitter|literadio|remote controller|controller)\b/],
  ["batteries", /\b(batter(?:y|ies)|lipo)\b/],
  ["charger", /\bcharger\b/],
];

/** Lines that list a box's contents: "Package includes:", "1 x LiteRadio 3", "Goggles ×1". */
const PACKAGE_HEAD = /\b(package|packing list|packaging|in the box|what'?s included|includes?|kit contents|contents)\b/;
const QUANTITY_LINE = /^(\d+\s*[x*]|[x*]\s*\d+)|[x*]\s*\d+\s*$|\b\d+\s*(?:pcs|pc)\b/;

/** What a kit comes with besides the drone, read from its title, versions and package list only. */
function kitContents(title: string, variantTitles: string[], lines: string[]): KitItem[] {
  const listed: string[] = [title, ...variantTitles];
  for (let i = 0; i < lines.length; i++) {
    const line = norm(lines[i]);
    if (PACKAGE_HEAD.test(line)) listed.push(...lines.slice(i, i + 25));
    else if (QUANTITY_LINE.test(line)) listed.push(lines[i]);
  }
  const text = norm(listed.join(" \n "));
  // "with Walksnail Goggles" in one version and "without" in another is a choice, not the contents.
  const withoutGoggles = variantTitles.some((v) => /\bwithout\b.*goggles?/i.test(v));
  return KIT_WORDS.filter(([item, re]) => re.test(text) && !(item === "goggles" && withoutGoggles)).map(([item]) => item);
}

// ── Video ───────────────────────────────────────────────────────────────────────────────────────

/** Sold without a camera or video transmitter. */
// "Pavo Pico II PNP … For DJI O4 /O4 Pro": made FOR an air unit, sold without one.
const NO_VIDEO =
  /without\s+(?:fpv\s+)?(?:system|camera|vtx|video)|no\s+(?:fpv\s+system|vtx|camera)|wtfpv|o4(?: pro)? ready\)|\bpnp\b.*\bfor\s+(?:dji\s+)?o[34]\b/;
/** Says something about the video system, even if not a link this app knows ("Vista", "HD", "Draco"). */
const VIDEO_WORDS = /\b(analog(?:ue)?|hd|digital|o3|o4|vista|walksnail|avatar|hd\s?zero|draco|vtx)\b/;

function videoFrom(text: string): VideoReading | null {
  const n = norm(text);
  if (NO_VIDEO.test(n)) return { kind: "none", quote: text };
  let links = [...new Set(videoLinks(text))];
  // "Helion 10 O4 6S HD … W/ DJI O4 Pro": the bare "O4" is shorthand for the Pro named after it.
  if (links.includes("dji_o4_pro")) links = links.filter((l) => l !== "dji_o4");
  if (links.length === 1) {
    // "Analog / HD" names two systems even though only "analog" is a link the reader knows.
    if (links[0] === "analog" && /\b(hd|digital|vista|draco)\b/.test(n)) return { kind: "unknown", said: text };
    return { kind: "link", link: links[0], quote: text };
  }
  if (links.length > 1) return { kind: "unknown", said: text };
  if (/\b(vista|draco|digital|hd)\b/.test(n)) return { kind: "unknown", said: text };
  return null;
}

// ── Receiver ────────────────────────────────────────────────────────────────────────────────────

const RX_WORDS = /\b(elrs|expresslrs|express lrs|crossfire|crsf|tbs|tracer|frsky|flysky|afhds|dsmx?|spektrum|pnp|receiver|rx|ghost)\b/;

type RxRead = RxReading | { kind: "elrs_unbanded"; quote: string };

function rxFrom(text: string): RxRead | null {
  const n = norm(text);
  const pnp = { kind: "pnp" as const, djiRemote: /dji\s*(?:fpv\s*)?(?:remote|controller|rc)/.test(n), quote: text };
  // Said outright: no receiver in the box.
  if (/no receiver|without (?:a )?receiver|add your own (?:rx|receiver)/.test(n)) return pnp;
  // "PNP … (DJI O4 Pro Ready) - ELRS 2.4G" names a receiver: there PNP means no air unit, so the
  // receiver it names wins. A bare "PNP" with no receiver named is checked last, below.
  if (/elrs|expresslrs|express lrs/.test(n)) {
    const two4 = /2\.4|2400/.test(n);
    const nine = /915|900|868/.test(n);
    if (two4 && !nine) return { kind: "link", link: "elrs_2_4", quote: text };
    if (nine && !two4) return { kind: "link", link: "elrs_900", quote: text };
    if (two4 && nine) return { kind: "unknown", said: text };
    return { kind: "elrs_unbanded", quote: text };
  }
  if (/crossfire|\bcrsf\b|tbs\s*cf\b/.test(n)) return { kind: "link", link: "crossfire", quote: text };
  if (/tracer|ghost|\btbs\b/.test(n)) return { kind: "unknown", said: text };
  if (/frsky/.test(n)) return /d16|accst/.test(n) ? { kind: "link", link: "frsky_d16", quote: text } : { kind: "unknown", said: text };
  if (/flysky|afhds/.test(n)) return /afhds\s*-?\s*3/.test(n) ? { kind: "unknown", said: text } : { kind: "link", link: "flysky_afhds", quote: text };
  if (/\bdsmx?\b|spektrum/.test(n)) return { kind: "unknown", said: text };
  // Rotor Riot names a version "DJI O4 Pro / DJI": the part after the slash is the control link.
  if (/\/\s*dji\s*$/.test(n)) return { kind: "dji", quote: text };
  if (/\bpnp\b/.test(n)) return pnp;
  return null;
}

/** "ELRS" with no band: the page's own ELRS lines say which band, if they all agree. */
function elrsBand(lines: string[]): { link: RadioLink; quote: string } | null {
  const found = new Map<RadioLink, string>();
  for (const line of lines) {
    const n = norm(line);
    if (!/elrs|expresslrs|express lrs/.test(n)) continue;
    if (/2\.4|2400/.test(n)) found.set("elrs_2_4", found.get("elrs_2_4") ?? line);
    if (/915|900\s*m|868/.test(n)) found.set("elrs_900", found.get("elrs_900") ?? line);
  }
  if (found.size !== 1) return null;
  const [[link, quote]] = [...found];
  return { link, quote };
}

function settleRx(r: RxRead, lines: string[]): RxReading {
  if (r.kind !== "elrs_unbanded") return r;
  const band = elrsBand(lines);
  return band
    ? { kind: "link", link: band.link, quote: `${r.quote} — ${band.quote}` }
    : { kind: "unknown", said: `${r.quote} (band not stated)` };
}

/** One fact read from the description: only when every line that names one names the same one. */
function fromBody<T extends { kind: string }>(lines: string[], read: (line: string) => T | null, key: (r: T) => string): T | null {
  const seen = new Map<string, T>();
  for (const line of lines) {
    const r = read(line);
    if (!r) continue;
    // A line naming two systems ("works with analog and HD goggles") makes the page ambiguous.
    if (r.kind === "unknown") return null;
    seen.set(key(r), seen.get(key(r)) ?? r);
  }
  return seen.size === 1 ? [...seen.values()][0] : null;
}

// ── Size ────────────────────────────────────────────────────────────────────────────────────────

/** Whoop models whose name carries their size but not the word "whoop". */
const WHOOP_MODELS = /\b(meteor\s?(?:65|75|85)|air\s?(?:65|75)|tinyhawk|mobula|cetus|nanoscout)\b/;
const CINEWHOOP_MODELS = /\b(cinewhoop|cine\s?whoop|ducted|pavo\s?\d|cinebot|cinemini|cinelog)\b/;

function sizeOf(title: string): SizeReading {
  const n = norm(title);
  // The inch mark touches the number ('2.5"'); 'Foxwhoop 25 "Unbreakable"' is a name, not 25 inches.
  // …and "5 in 1 AIO" / "4in1 ESC" is a board, not a size.
  const inch = n.match(/(?<![\d.])(\d{1,2}(?:\.\d)?)(?:"|''|\s*-?\s*inch(?:es)?\b|\s*in\b(?!\s*-?\s*1\b))/);
  const inches = inch && Number(inch[1]) <= 15 ? Number(inch[1]) : null;
  const mm = n.match(/(?<![x\d])(\d{2,3})\s*mm\b/);
  const millimetres = mm ? Number(mm[1]) : null;
  const inchLabel = inches ? `${inches}"` : null;

  if (CINEWHOOP_MODELS.test(n)) return { group: "cinewhoop", label: inchLabel ? `Cinewhoop · ${inchLabel}` : "Cinewhoop" };
  // A whoop is a ducted micro up to ~85mm; an 87mm or 115mm "hawk" with 2–2.5" props is a micro quad.
  const whoopSized = millimetres !== null && millimetres <= 85;
  // A stated 3"+ beats the word: "Hawk Apex 5inch … HD zero whoop" names its camera, not its size.
  const bigProps = inches !== null && inches >= 3;
  if ((/\bwhoop\b/.test(n) && !bigProps) || (inches === null && (WHOOP_MODELS.test(n) || whoopSized))) {
    const size = millimetres ?? n.match(/\b(?:meteor|air)\s?(65|75|85)\b/)?.[1];
    return { group: "whoop", label: size ? `Whoop · ${size}mm` : "Whoop" };
  }
  if (inches !== null && inchLabel) {
    const group: SizeGroup = inches <= 3 ? "micro" : inches <= 4 ? "three_five" : inches <= 5.5 ? "five" : inches <= 7.5 ? "long_range" : "xl";
    return { group, label: /toothpick/.test(n) ? `Toothpick · ${inchLabel}` : inchLabel };
  }
  if (/toothpick/.test(n)) return { group: "micro", label: "Toothpick" };
  if (millimetres !== null && millimetres <= 130) return { group: "micro", label: `Micro · ${millimetres}mm` };
  return { group: "other", label: "Size not stated" };
}

// ── The product ─────────────────────────────────────────────────────────────────────────────────

/** Variant names that only pick a colour, stick mode or frame shape — never a fact checked here. */
const VARIANT_NOISE = /^(default title|mode\s*[12].*|.*\bcolou?r\b.*|black|white|red|blue|green|yellow|orange|purple|pink|grey|gray|clear.*|dc|true-?x)$/i;

export function readPrebuilt(p: ShopProduct, shop: { name: string; host: string }): Read {
  const notOne = isPrebuilt(p);
  if (notOne) return { drone: null, why: notOne };
  // A shop page with no price on any version isn't something that can be bought.
  if (!p.variants.some((v) => Number(v.price) > 0)) return { drone: null, why: "no price on the shop's page" };

  const title = cleanTitle(p.title);
  const lines = htmlToLines(p.body_html);
  const variantTitles = p.variants.map((v) => v.title).filter((t) => !VARIANT_NOISE.test(t.trim()));

  // A fact some versions state is a per-version fact: a version that doesn't state it is unknown
  // rather than borrowing the title's word — "Talon Analog/ HD" is not analog in its HD version.
  const videoPerVersion = variantTitles.some((v) => VIDEO_WORDS.test(norm(v)));
  const rxPerVersion = variantTitles.some((v) => RX_WORDS.test(norm(v)));

  const titleVideo = videoFrom(title);
  const titleRx = rxFrom(title);
  const bodyVideo = titleVideo ? null : fromBody(lines, videoFrom, (r) => (r.kind === "link" ? r.link : r.kind));
  const bodyRx = titleRx ? null : fromBody(lines, rxFrom, (r) => (r.kind === "link" ? r.link : r.kind));

  const productVideo: VideoReading = titleVideo ?? bodyVideo ?? { kind: "unknown" };
  const productRx: RxReading = settleRx(titleRx ?? bodyRx ?? { kind: "unknown" }, lines);

  const versions: PrebuiltVersion[] = [];
  const seen = new Set<string>();
  const add = (v: PrebuiltVersion) => {
    const key = `${v.video.kind === "link" ? v.video.link : v.video.kind}|${v.rx.kind === "link" ? v.rx.link : v.rx.kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    versions.push(v);
  };
  if (videoPerVersion || rxPerVersion) {
    for (const label of variantTitles) {
      // A version silent on video keeps the title's system only when the title names exactly one.
      const video: VideoReading = videoPerVersion
        ? (videoFrom(label) ?? (titleVideo?.kind === "link" ? titleVideo : { kind: "unknown" }))
        : productVideo;
      const rxRead = rxPerVersion ? rxFrom(label) : null;
      const rx: RxReading = rxPerVersion
        ? rxRead
          ? settleRx(rxRead, lines)
          : titleRx && titleRx.kind !== "elrs_unbanded" && titleRx.kind !== "unknown"
            ? titleRx
            : { kind: "unknown" }
        : productRx;
      add({ label, video, rx });
    }
  }
  if (versions.length === 0) add({ label: "", video: productVideo, rx: productRx });

  const kind = IS_KIT.test(norm(title)) || norm(p.product_type ?? "") === "rtf kit" ? "kit" : "drone";
  const image = p.images[0]?.src ?? null;
  const priced = p.variants.filter((v) => Number(v.price) > 0);
  const inStock = priced.filter((v) => v.available);
  const listedCents = priced.length ? Math.round(Math.min(...(inStock.length ? inStock : priced).map((v) => Number(v.price))) * 100) : null;

  return {
    drone: {
      id: `${shop.host}:${p.handle}`,
      name: title,
      brand: p.vendor?.trim() || shop.name,
      shop: shop.name,
      url: p.url ?? `https://${shop.host}/products/${p.handle}`,
      image: image ? `${image}${image.includes("?") ? "&" : "?"}width=480` : null,
      kind,
      kitContents: kind === "kit" ? kitContents(title, variantTitles, lines) : [],
      listedCents,
      size: sizeOf(title),
      versions,
    },
  };
}
