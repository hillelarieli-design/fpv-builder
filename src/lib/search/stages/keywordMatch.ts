import type { Rejection, ScoredCandidate, SearchCandidate } from "../types";

/**
 * STAGE 1 — Keyword matching.
 *
 * Finds listings matching the most specific keywords for the requested part. The core
 * idea is that a product query splits into two kinds of token:
 *
 *  - "model tokens" carry the identity of a *specific* product: f405, o4, 2207, 1750kv,
 *    v3, pro32, 30.5x30.5. These are non-negotiable — a listing that matches none of them
 *    is a different product, however similar the prose looks.
 *  - "word tokens" (speedybee, air, unit) carry brand/family context and are scored, not
 *    required, because marketplace titles reword them freely.
 */

const STOP_WORDS = new Set([
  "for", "the", "and", "with", "new", "original", "pcs", "set", "kit", "rc", "fpv", "drone",
  "drones", "quadcopter", "parts", "part", "accessories", "accessory", "us", "free",
]);

/** Splits on non-alphanumerics but keeps dots inside runs so "30.5x30.5" survives intact. */
export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9][a-z0-9.]*/g) ?? [];
  return matches.map((t) => t.replace(/\.+$/, "")).filter(Boolean);
}

/** A model token identifies a specific product variant: it contains at least one digit. */
export function isModelToken(token: string): boolean {
  return /\d/.test(token) && token.length >= 2;
}

export interface KeywordQuery {
  /** Raw search text, e.g. "SpeedyBee F405 V3". */
  text: string;
  modelTokens: string[];
  wordTokens: string[];
}

export function buildKeywordQuery(text: string): KeywordQuery {
  const tokens = tokenize(text);
  const modelTokens = [...new Set(tokens.filter(isModelToken))];
  const wordTokens = [...new Set(tokens.filter((t) => !isModelToken(t) && t.length >= 3 && !STOP_WORDS.has(t)))];
  return { text: text.trim(), modelTokens, wordTokens };
}

export interface KeywordMatchResult {
  passed: ScoredCandidate[];
  rejected: Array<{ candidate: SearchCandidate; rejection: Rejection }>;
}

const EXACT_PHRASE_BONUS = 100;
const MODEL_TOKEN_WEIGHT = 20;
const WORD_TOKEN_WEIGHT = 3;

export function runKeywordMatch(candidates: SearchCandidate[], rawQuery: string): KeywordMatchResult {
  const query = buildKeywordQuery(rawQuery);
  const passed: ScoredCandidate[] = [];
  const rejected: KeywordMatchResult["rejected"] = [];

  for (const candidate of candidates) {
    const titleLower = candidate.title.toLowerCase();
    const titleTokens = new Set(tokenize(candidate.title));

    const matchedModelTokens = query.modelTokens.filter((t) => titleTokens.has(t));
    const matchedWordTokens = query.wordTokens.filter((t) => titleTokens.has(t));

    // A query naming specific model tokens must match at least one, or it is a different product.
    if (query.modelTokens.length > 0 && matchedModelTokens.length === 0) {
      rejected.push({
        candidate,
        rejection: {
          stage: "keyword",
          code: "NO_MODEL_TOKEN_MATCH",
          detail: `title matches none of the required model tokens [${query.modelTokens.join(", ")}]`,
        },
      });
      continue;
    }

    // A query with no model tokens still needs some real lexical overlap.
    if (query.modelTokens.length === 0 && query.wordTokens.length > 0 && matchedWordTokens.length === 0) {
      rejected.push({
        candidate,
        rejection: {
          stage: "keyword",
          code: "NO_KEYWORD_OVERLAP",
          detail: `title shares no keywords with [${query.wordTokens.join(", ")}]`,
        },
      });
      continue;
    }

    let keywordScore = 0;
    if (query.text && titleLower.includes(query.text.toLowerCase())) keywordScore += EXACT_PHRASE_BONUS;
    keywordScore += matchedModelTokens.length * MODEL_TOKEN_WEIGHT;
    keywordScore += matchedWordTokens.length * WORD_TOKEN_WEIGHT;

    passed.push({ candidate, keywordScore, matchedModelTokens });
  }

  return { passed, rejected };
}
