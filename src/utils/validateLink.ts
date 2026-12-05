/**
 * Link validation for marketplace product URLs.
 *
 * ── Why this is structural, not a network check ──────────────────────────────────────
 * An earlier revision validated links by fetching them and testing for HTTP 200. That was
 * measured and found worthless for AliExpress specifically:
 *
 *   GET https://www.aliexpress.com/item/1005001884237035.html  (real) → 200
 *   GET https://www.aliexpress.com/item/9999999999999999.html  (fake) → 200
 *   GET https://www.aliexpress.com/item/1.html                 (fake) → 200
 *
 * All three return an identical 2,379-byte anti-bot CAPTCHA page. The server never serves
 * real product HTML to a non-browser client, so neither the status code NOR the response
 * body can distinguish a live listing from a dead one. A "link checker" built on either
 * signal reports every link as healthy and is therefore a false assurance — worse than no
 * check at all.
 *
 * What is actually guaranteeable offline is the *shape* of the URL: that it is a direct
 * item page on the expected host rather than a search page, category page, redirect, or a
 * lookalike domain. That is what this module enforces.
 */

const ALIEXPRESS_HOST_RE = /(^|\.)aliexpress\.com$/i;

/** Search/category/redirect URLs that must never be served as a "direct listing link". */
const NON_ITEM_URL_PATTERNS = [
  /\/wholesale(?:\/|\?|$)/i,
  /SearchText=/i,
  /\/w\/wholesale/i,
  /\/category\//i,
  /\/af\//i,
  /\/store\//i,
];

/**
 * True only for a genuine direct AliExpress item page: correct registrable domain (any
 * subdomain), path of exactly /item/<digits>.html. Parsed via the URL API rather than a
 * bare substring regex so lookalike hosts such as
 * `aliexpress.com.example.net/item/1.html` are rejected.
 */
export function isDirectItemUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (!ALIEXPRESS_HOST_RE.test(parsed.hostname)) return false;
    return /^\/item\/\d+\.html$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function isNonItemUrl(url: string): boolean {
  return NON_ITEM_URL_PATTERNS.some((re) => re.test(url));
}

/**
 * Structural validity of a product URL. Named `isValidUrl` for continuity with the previous
 * API, but note it makes NO network request and therefore no claim that the listing is
 * currently in stock — see the module comment for why a network check cannot deliver that.
 */
export function isValidUrl(url: string): boolean {
  return isDirectItemUrl(url) && !isNonItemUrl(url);
}
