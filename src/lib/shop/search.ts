import { DEPARTMENT_LABELS, type ShopItem } from "./types";

const NUMBER_WORDS: Record<string, string> = { two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", ten: "10" };

/**
 * A search as the shopper types it, in the words the shop uses: "mini whoop" → whoop,
 * "five inch" / "5 inch" / "5in" → 5", "tiny whoops" → whoop.
 */
export function searchTokens(query: string): string[] {
  const q = query
    .toLowerCase()
    .replace(/\b(two|three|four|five|six|seven|eight|ten)\b/g, (w) => NUMBER_WORDS[w])
    .replace(/(\d+(?:\.\d)?)\s*(?:inch(?:es)?|in\b|"|''|”)/g, '$1"')
    .replace(/\b(mini|tiny|micro)\s+whoops?\b/g, "whoop")
    .replace(/\bwhoops\b/g, "whoop")
    .replace(/\b(drones?|quads?|quadcopters?)\b/g, " ");
  return q.split(/\s+/).filter(Boolean);
}

/** Everything a search can hit on one item. */
export function searchText(item: ShopItem): string {
  const words = [item.name, item.brand, item.shop, DEPARTMENT_LABELS[item.department], ...item.tags, ...(item.includes ?? [])];
  if (item.drone) {
    words.push(item.drone.kind === "kit" ? "kit rtf ready to fly bundle" : "bnf drone", ...item.drone.versions);
    if (item.tags.some((t) => /DJI|Walksnail|HDZero/.test(t))) words.push("digital hd");
    if (item.tags.some((t) => /ExpressLRS/.test(t))) words.push("elrs");
    if (item.tags.some((t) => /PNP/.test(t))) words.push("pnp");
  }
  return words.join(" ").toLowerCase();
}

/** Every word must match. An inch size matches that size only — '5"' is not '3.5"'. */
export function matchesSearch(text: string, tokens: string[]): boolean {
  return tokens.every((t) => {
    if (/^\d+(?:\.\d)?"$/.test(t)) return new RegExp(`(?<![\\d.])${t.replace(".", "\\.")}`).test(text);
    return text.includes(t);
  });
}
