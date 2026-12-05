import type { ContractCategory } from "@/lib/compat/contracts";

/**
 * The words a builder uses when they describe a quad, typed or spoken, turned into tokens the
 * part matcher can compare against the verified catalogue.
 *
 * Speech recognition writes "five inch", "six s", "O four pro" and "F four oh five"; people type
 * "5in", "6S", "O4 Pro" and "F405". Both have to land on the same tokens.
 */

const NUMBER_WORDS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

/**
 * Lowercase, typos fixed, spoken numbers as digits, and units glued to their numbers:
 * "1855 kv" → "1855kv".
 */
export function normalize(text: string): string {
  let t = ` ${fixTypos(text.toLowerCase()).text} `;
  t = t.replace(/[“”″]/g, '"').replace(/[‘’]/g, "'");
  // Spoken part numbers first, while the words are still words: "f four oh five", "o four pro".
  t = t.replace(/\bf\s*four\s*(?:oh|zero|o)\s*five\b/g, " f405 ");
  t = t.replace(/\bf\s*four\s*one\s*one\b/g, " f411 ");
  t = t.replace(/\bf\s*seven\s*two\s*two\b/g, " f722 ");
  t = t.replace(/\bo\s*four\b/g, " o4 ");
  t = t.replace(/\bo\s*three\b/g, " o3 ");
  t = t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) => NUMBER_WORDS[w]);
  t = t.replace(/\bf\s+(4|7)\s*(\d\d)\b/g, " f$1$2 ");
  // Transcription of "F four oh five" also comes out as "f4 or five", "f4 o5", "f 4 0 5".
  t = t.replace(/\bf\s*4\s*(?:oh|or|o|0|zero)\s*5\b/g, " f405 ");
  t = t.replace(/\bf\s*4\s*1\s*1\b/g, " f411 ");
  t = t.replace(/\bf\s*7\s*2\s*2\b/g, " f722 ");
  // "04 pro" (zero for O), and brands speech splits in two: "speedy b", "beta fpv", "radio master".
  t = t.replace(/\b0([34])\b/g, " o$1 ");
  t = t.replace(/\bspeedy\s*(?:b|bee|be)\b/g, " speedybee ");
  t = t.replace(/\bbeta\s*fpv\b/g, " betafpv ");
  t = t.replace(/\bradio\s*master\b/g, " radiomaster ");
  t = t.replace(/\bsolo\s*good\b/g, " sologood ");
  t = t.replace(/\bi\s*flight\b/g, " iflight ");
  t = t.replace(/\bt\s*-?\s*motor\b/g, " tmotor ");
  t = t.replace(/\bwalk\s*snail\b/g, " walksnail ");
  t = t.replace(/\bhd\s*zero\b/g, " hdzero ");
  t = t.replace(/\bfly\s*fish(?:\s*rc)?\b/g, " flyfishrc ");
  // Too short for the typo fixer to touch safely, but the usual slip of a finger.
  t = t.replace(/\bdij\b/g, " dji ");
  // "5 inch", "5-inch", '5"', "5in", and the misspelt "5 inchs" all become "5inch"; decimals
  // survive ("2.2inch"). Left as "5inch s", the stray "s" matched a part's name and swallowed the size.
  t = t.replace(/(\d+(?:\.\d+)?)\s*-?\s*(?:inch(?:es|s|e)?|in\b|")/g, " $1inch ");
  // "6 s", "6s", "6 cell", "6-cell", "6 cells" → "6s"; units glued: "1855 kv", "1300 mah".
  t = t.replace(/\b([1-8])\s*-?\s*(?:s|cells?)\b/g, " $1s ");
  t = t.replace(/(\d+)\s*(kv|mah|mm|a)\b/g, " $1$2 ");
  return t.replace(/\s+/g, " ").trim();
}

/** Tokens: runs of letters/digits (with a decimal point kept inside numbers). */
export function tokenize(text: string): string[] {
  return normalize(text)
    .replace(/[^a-z0-9.]+/g, " ")
    .split(" ")
    .map((s) => s.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

/** Category nouns: which kind of part a clause is about. */
export const CATEGORY_WORDS: Array<{ category: ContractCategory; words: string[] }> = [
  { category: "vtx_cam_combo", words: ["air unit", "airunit", "digital vtx", "hd vtx", "vtx kit", "avatar kit"] },
  { category: "aio_fc_esc", words: ["stack", "flight controller", "fc", "esc", "aio", "4in1", "flight stack", "board"] },
  { category: "motor", words: ["motor", "motors"] },
  { category: "props", words: ["prop", "props", "propeller", "propellers", "blades"] },
  { category: "frame", words: ["frame", "frames", "chassis"] },
  { category: "camera", words: ["camera", "cam"] },
  { category: "vtx", words: ["vtx", "video transmitter"] },
  { category: "rx", words: ["receiver", "rx"] },
  { category: "battery", words: ["battery", "batteries", "lipo", "lipos", "pack", "packs"] },
  { category: "radio", words: ["radio", "controller", "transmitter", "remote", "tx"] },
  { category: "goggles", words: ["goggles", "goggle", "headset", "glasses"] },
];

/** FPV brands, so a named brand the catalogue does not carry is reported, never swapped. */
export const KNOWN_BRANDS = [
  "speedybee", "tmotor", "t-motor", "emax", "axisflying", "geprc", "diatone", "flywoo", "happymodel",
  "holybro", "foxeer", "caddx", "caddxfpv", "runcam", "iflight", "betafpv", "hglrc", "tbs", "radiomaster",
  "jumper", "frsky", "flysky", "dji", "walksnail", "hdzero", "lumenier", "rcinpower", "brotherhobby",
  "sologood", "flyfishrc", "flyfish", "gemfan", "hqprop", "tattu", "cnhl", "zeee", "ovonic", "gnb", "aos",
  "skyzone", "fatshark", "eachine", "mamba", "matek", "aikon", "jhemcu", "skystars", "rushfpv", "rush",
  "pyrodrone", "readytosky", "newbeedrone", "xilo", "five33", "darwinfpv", "orqa",
];

/** Words that never identify a part. */
export const STOP_WORDS = new Set([
  "a", "an", "the", "i", "me", "my", "want", "wanna", "need", "like", "would", "id", "please", "build",
  "make", "get", "give", "with", "and", "for", "to", "of", "on", "in", "it", "that", "some", "something",
  "drone", "quad", "quadcopter", "fpv", "set", "pcs", "kit", "brushless", "x", "version", "new",
  "freestyle", "racing", "race", "cinematic", "cruising", "fly", "flying", "use", "using", "plus", "also",
  "have", "own", "already", "got", "is", "be", "can", "should", "will", "this", "these", "good",
  "best", "cheap", "fast", "digital", "analog", "analogue", "hd", "video", "long", "range", "whoop", "tiny",
  "toothpick", "cinewhoop", "inch", "budget", "durable", "beginner", "first", "easy", "powerful",
  "performance", "lightweight", "light", "small", "big", "large", "just", "only", "any", "all", "or",
  "but", "not", "no", "so", "around", "about", "under", "over", "up", "from", "by", "as", "uh", "um",
  "line", "sight", "los", "indoor", "outdoor", "cheapest", "affordable", "tough", "crash", "punchy",
  "durability", "beginners", "learn", "learning", "nice", "great", "really", "very", "pretty",
]);

export function isKnownBrand(token: string): boolean {
  return KNOWN_BRANDS.includes(token);
}

// ── Typos ───────────────────────────────────────────────────────────────────────────────────

/**
 * Words worth fixing when they're misspelt: the ones that decide the build (size, video, priority)
 * and brand names long enough that a near miss can't be some other word. Before this, a typo fell
 * through without a word — "mini whop anlog" read no size and no video, and the build quietly
 * became the default 5" DJI.
 */
const FIXABLE = [
  "inch", "inches", "whoop", "whoops", "cinewhoop", "toothpick", "ducted", "freestyle",
  "analog", "analogue", "walksnail", "avatar", "hdzero", "digital",
  "budget", "cheap", "cheapest", "affordable", "durable", "beginner", "performance", "powerful",
  // Brands of six letters or more. Not T-Motor ("motor" is one letter off), iFlight ("flight
  // controller") or Jumper ("number").
  ...KNOWN_BRANDS.filter((b) => b.length >= 6 && /^[a-z]+$/.test(b) && !["tmotor", "iflight", "jumper"].includes(b)),
];

/** Real words a letter or two from a fixable one. They are never "corrected". */
const NOT_TYPOS = new Set([
  "though", "through", "thought", "touch", "rough", "study", "cheat", "cheep", "chap", "heap", "gadget",
  "budged", "digits", "german", "machine", "flight", "flights", "number", "motor", "motors", "facing",
  "hoop", "hoops", "niches", "itch", "pinch", "finch", "curable", "analogy", "whom", "ducked", "dusted",
]);

/** Optimal string alignment distance: edits, with a swap of two neighbours counted as one ("inhc"). */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const fixCache = new Map<string, string | null>();

/** The fixable word a typed word was meant to be, or null when it's fine as it is or too unsure. */
function intended(word: string): string | null {
  const cached = fixCache.get(word);
  if (cached !== undefined) return cached;
  let fix: string | null = null;
  const known =
    FIXABLE.includes(word) || NOT_TYPOS.has(word) || STOP_WORDS.has(word) || word in NUMBER_WORDS ||
    KNOWN_BRANDS.includes(word) || CATEGORY_WORDS.some((c) => c.words.includes(word));
  // Four letters at least: "in", "fc" and "rx" are too short to tell a typo from another word. Two
  // slips only in a long word ("begginer"); in a short one, two slips make a different word.
  if (!known && word.length >= 4) {
    const allowed = word.length >= 8 ? 2 : 1;
    let best = Infinity;
    let found: string[] = [];
    for (const w of FIXABLE) {
      if (Math.abs(w.length - word.length) > allowed) continue;
      const dist = editDistance(word, w);
      if (dist > allowed) continue;
      if (dist < best) [best, found] = [dist, [w]];
      else if (dist === best) found.push(w);
    }
    // Two equally close words fix it only when they're the same word ("whoop"/"whoops").
    if (found.length === 1 || (found.length > 1 && found.every((w) => w.slice(0, 4) === found[0].slice(0, 4)))) {
      fix = found.reduce((a, b) => (b.length < a.length ? b : a));
    }
  }
  fixCache.set(word, fix);
  return fix;
}

/**
 * Fixes misspelt build words in lowercase text — "anolog" → "analog", "walksnal" → "walksnail",
 * "inhc" → "inch" — and lists each fix, so the page can say how it read the sentence.
 */
export function fixTypos(text: string): { text: string; fixes: Array<{ said: string; readAs: string }> } {
  const fixes: Array<{ said: string; readAs: string }> = [];
  const fixed = text.replace(/\b[a-z]+\b/g, (word) => {
    const to = intended(word);
    if (!to) return word;
    if (!fixes.some((f) => f.said === word)) fixes.push({ said: word, readAs: to });
    return to;
  });
  return { text: fixed, fixes };
}
