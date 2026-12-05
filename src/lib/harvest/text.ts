/**
 * Shop product pages as plain lines, and the one test every harvested fact must pass: the words it
 * was read from are on the page. Used by the catalogue harvest (scripts/harvest/) — server side.
 */

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&times;": "×",
  "&Phi;": "Φ",
  "&phi;": "φ",
  "&oslash;": "ø",
  "&Oslash;": "Ø",
  "&deg;": "°",
  "&ndash;": "–",
  "&mdash;": "—",
  "&rdquo;": "”",
  "&ldquo;": "“",
  "&prime;": "′",
  "&Prime;": "″",
};

function decode(s: string): string {
  return s
    .replace(/&[a-zA-Z]+;|&#39;/g, (e) => ENTITIES[e] ?? " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

/**
 * The description HTML as the lines a reader sees: one per paragraph, list item or table row, with
 * a table's cells joined by " | " so "Mounting | 30.5x30.5mm" stays one line.
 */
export function htmlToLines(html: string | null | undefined): string[] {
  if (!html) return [];
  const text = decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/t[dh]>\s*(?=<t[dh])/gi, " | ")
      .replace(/<(br|\/p|\/li|\/tr|\/h\d|\/div|\/ul|\/ol|\/table|\/section)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  );
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t ​]+/g, " ").trim())
    .filter((l) => l.length > 0 && l.length < 600);
}

/**
 * The form two strings are compared in: case, spacing and the many ways shops write "×", "Ø" and
 * dashes don't count — "16*16mm(φ3mm)" and "16 x 16mm (Φ3mm)" say the same thing.
 */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[×✕✖*]/g, "x")
    .replace(/[φΦøØ⌀]/g, "ø")
    .replace(/[–—−~]/g, "-")
    .replace(/[“”″]/g, '"')
    .replace(/[‘’′]/g, "'")
    .replace(/，/g, ",")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/：/g, ":")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether `quote` appears on the page (`haystack` = the page's lines and title), as words, verbatim. */
export function quoteIn(haystack: string, quote: string): boolean {
  const q = norm(quote);
  return q.length >= 3 && norm(haystack).includes(q);
}
