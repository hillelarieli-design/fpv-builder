import type { ImageStatus, RatingStatus, Rejection, ScoredCandidate } from "../types";
import type { SearchCandidate } from "../types";
import { isDirectItemUrl } from "@/utils/validateLink";

/**
 * STAGE 3 — Secondary validation (images, ratings, link shape).
 *
 * Runs ONLY on candidates that already cleared stages 1 and 2, per the required sequence.
 *
 * ── Honest scope limit on image checking ──────────────────────────────────────────────
 * "Verify the listing pictures match the physical appearance of the expected hardware"
 * requires (a) fetching the real product photo and (b) a vision model to compare it to a
 * reference. Neither is available here: AliExpress serves an anti-bot challenge page to
 * every server-side request (verified — identical 2,379-byte CAPTCHA body for real and
 * non-existent item IDs alike), so no product image can be fetched, and this app has no
 * vision dependency.
 *
 * What this stage therefore does is *structural* image validation: is this a real product
 * image URL at all, or missing / a generated placeholder? That is a genuine quality signal
 * and it is reported honestly as such — it is NOT visual verification, and nothing here
 * should be read as confirming a photo depicts the right hardware.
 */

const PLACEHOLDER_HOSTS = ["placehold.co", "placeholder.com", "via.placeholder.com", "dummyimage.com"];
const IMAGE_EXTENSION_RE = /\.(jpg|jpeg|png|webp)(\?.*)?$/i;

export function classifyImage(imageUrl: string | undefined): ImageStatus {
  if (!imageUrl || !imageUrl.trim()) return "missing";
  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    return "not-an-image-url";
  }
  if (PLACEHOLDER_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))) {
    return "placeholder";
  }
  if (!IMAGE_EXTENSION_RE.test(parsed.pathname)) return "not-an-image-url";
  return "ok-format";
}

export function classifyRating(rating: number | undefined): RatingStatus {
  if (rating === undefined || rating === null) return "unrated";
  if (!Number.isFinite(rating) || rating < 0 || rating > 5) return "out-of-range";
  return "valid";
}

export interface SecondaryValidationOptions {
  /**
   * Reject listings whose image is missing/placeholder/not-an-image.
   *
   * Default false: this project's curated dataset intentionally ships generated placeholder
   * images (no real product photography could be sourced — see the anti-bot note above), so
   * enabling this today rejects 100% of candidates. Flip it on once real image URLs are
   * populated (e.g. via the affiliate API provider).
   */
  requireRealImage?: boolean;
  /** Reject listings whose purchase URL is not a direct marketplace item page. */
  requireDirectItemUrl?: boolean;
}

export interface SecondaryValidationResult {
  passed: ScoredCandidate[];
  rejected: Array<{ candidate: SearchCandidate; rejection: Rejection }>;
}

export function runSecondaryValidation(
  scored: ScoredCandidate[],
  options: SecondaryValidationOptions = {}
): SecondaryValidationResult {
  const { requireRealImage = false, requireDirectItemUrl = true } = options;
  const passed: ScoredCandidate[] = [];
  const rejected: SecondaryValidationResult["rejected"] = [];

  for (const entry of scored) {
    const { candidate } = entry;
    const imageStatus = classifyImage(candidate.imageUrl);
    const ratingStatus = classifyRating(candidate.rating);

    if (requireDirectItemUrl && !isDirectItemUrl(candidate.url)) {
      rejected.push({
        candidate,
        rejection: {
          stage: "secondary",
          code: "LINK_NOT_DIRECT_ITEM_URL",
          detail: `purchase URL is not a direct item page: ${candidate.url}`,
        },
      });
      continue;
    }

    if (requireRealImage && imageStatus !== "ok-format") {
      const code =
        imageStatus === "missing"
          ? "IMAGE_MISSING"
          : imageStatus === "placeholder"
            ? "IMAGE_PLACEHOLDER"
            : "IMAGE_NOT_AN_IMAGE_URL";
      rejected.push({
        candidate,
        rejection: { stage: "secondary", code, detail: `image failed structural check (${imageStatus})` },
      });
      continue;
    }

    // A corrupt rating value is a data-quality failure. A *missing* rating is not — absence
    // of data must never be scored as a bad product.
    if (ratingStatus === "out-of-range") {
      rejected.push({
        candidate,
        rejection: {
          stage: "secondary",
          code: "RATING_OUT_OF_RANGE",
          detail: `rating ${candidate.rating} is outside the valid 0–5 range`,
        },
      });
      continue;
    }

    passed.push({ ...entry, imageStatus, ratingStatus });
  }

  return { passed, rejected };
}
