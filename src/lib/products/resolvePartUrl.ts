import { isValidUrl } from "@/utils/validateLink";

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Last-resort link when a part has no structurally valid direct item URL. */
export function buildFallbackSearchUrl(name: string): string {
  return `https://www.aliexpress.com/w/wholesale-${slugify(name)}.html`;
}

export interface ResolvedPartUrl {
  url: string;
  /** True when primary and every backup failed validation and a search link was generated. */
  usedFallback: boolean;
}

/**
 * Picks the best purchase URL for a part: primary → each backup in order → a generated
 * marketplace search link.
 *
 * Validation here is structural and synchronous (see utils/validateLink for why a network
 * liveness check is not possible against AliExpress). This resolves "is this a well-formed
 * direct item link" — not "is this product still in stock", which no offline check can
 * answer. The generated search fallback exists precisely because a structurally perfect
 * link can still 404 for a human, and a search page always lands somewhere useful.
 */
export function resolvePartUrl(name: string, primaryUrl: string, backupUrls: string[] = []): ResolvedPartUrl {
  if (isValidUrl(primaryUrl)) return { url: primaryUrl, usedFallback: false };

  for (const backupUrl of backupUrls) {
    if (isValidUrl(backupUrl)) return { url: backupUrl, usedFallback: false };
  }

  return { url: buildFallbackSearchUrl(name), usedFallback: true };
}
