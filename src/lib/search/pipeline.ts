import type { PipelineReport, SearchCandidate, StageId } from "./types";
import { runKeywordMatch } from "./stages/keywordMatch";
import { runConfidenceGate } from "./stages/confidenceGate";
import { runSecondaryValidation, type SecondaryValidationOptions } from "./stages/secondaryValidation";
import { runSelectBest } from "./stages/selectBest";

export interface PipelineOptions extends SecondaryValidationOptions {
  /**
   * When a stage would eliminate every remaining candidate, keep that stage's input and
   * carry on instead of returning nothing. Off by default — the pipeline is strict, and a
   * category with no genuinely-correct listing should say so rather than serve a wrong part.
   */
  allowEmptyStageFallthrough?: boolean;
}

/**
 * Runs the full FPV listing search pipeline in its required, non-reorderable order:
 *
 *   1. keyword match        — find the most specific matches for the requested part
 *   2. confidence gate      — confirm it is the main component, not an accessory
 *   3. secondary validation — only now check image/rating/link quality
 *   4. best-in-class        — highest star rating wins, deterministic tiebreak below it
 *
 * Returns a full report (winner, ranked survivors, and every rejection with its reason)
 * so any result is explainable end to end.
 */
export function runSearchPipeline(
  candidates: SearchCandidate[],
  rawQuery: string,
  category: string,
  options: PipelineOptions = {}
): PipelineReport {
  const rejected: PipelineReport["rejected"] = [];
  const stageCounts: Record<StageId, number> = {
    keyword: candidates.length,
    confidence: 0,
    secondary: 0,
    selection: 0,
  };

  // ── Stage 1 ──────────────────────────────────────────────────────────────────────
  const keyword = runKeywordMatch(candidates, rawQuery);
  let survivors = keyword.passed;
  if (survivors.length === 0 && options.allowEmptyStageFallthrough) {
    survivors = candidates.map((candidate) => ({ candidate, keywordScore: 0, matchedModelTokens: [] }));
  } else {
    rejected.push(...keyword.rejected);
  }
  stageCounts.confidence = survivors.length;

  // ── Stage 2 ──────────────────────────────────────────────────────────────────────
  const confidence = runConfidenceGate(survivors, category);
  if (confidence.passed.length === 0 && options.allowEmptyStageFallthrough) {
    // keep `survivors` as-is
  } else {
    rejected.push(...confidence.rejected);
    survivors = confidence.passed;
  }
  stageCounts.secondary = survivors.length;

  // ── Stage 3 ──────────────────────────────────────────────────────────────────────
  const secondary = runSecondaryValidation(survivors, options);
  rejected.push(...secondary.rejected);
  survivors = secondary.passed;
  stageCounts.selection = survivors.length;

  // ── Stage 4 ──────────────────────────────────────────────────────────────────────
  const { best, ranked } = runSelectBest(survivors);

  return { best, ranked, rejected, stageCounts };
}
