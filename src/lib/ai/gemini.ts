/**
 * Minimal Gemini client — one structured-JSON call. Server-side only (the describe, picks and
 * review routes, and the catalogue scripts): the key is read from GEMINI_API_KEY and never reaches the browser.
 *
 * Model: gemini-3.8-flash by default (override with GEMINI_MODEL). It answered the reference
 * question — "O4 or O4 Pro for a 6S 5-inch on Goggles 3, performance priority" — correctly in
 * ~6s, and the Pro-tier models return 429 (quota exceeded) on this key's plan.
 */

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-3.8-flash";
// gemini-3.5-flash took 18s on a 5-listing prompt while the newer models were overloaded.
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Tried in turn when the model before them is busy. During the first live test 3.8, 3.7 and
 * 3.6 Flash all returned 503 "experiencing high demand" at once while 3.5 answered — a busy
 * model fails in ~2-3s, so walking down the list is cheap. (gemini-2.5-flash is not usable:
 * it answers 404 "no longer available to new users", and gemini-flash-latest was as busy as 3.8.)
 */
const FALLBACK_MODELS = ["gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash"];

/** Overloaded, rate-limited or briefly broken — worth asking the next model. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly retryable = false
  ) {
    super(message);
  }
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/** One piece of a multimodal prompt: text, or an image sent inline as base64. */
export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

interface JsonRequest {
  system: string;
  /** Plain text, or text interleaved with images (listing photos for the photo check). */
  prompt: string | GeminiPart[];
  schema: Record<string, unknown>;
  /**
   * How far down FALLBACK_MODELS this question may go. Choosing products needs real product
   * knowledge: 3.5 Flash answered with warranty bundles and standalone modules as if they were
   * five different cameras, so that job stops before it. Judging a listing photo is easier and
   * may use the whole chain.
   */
  maxFallbacks?: number;
  /**
   * Built-in tools, combined with the JSON schema (Gemini 3 models only). `url_context` lets the
   * model read pages it is given or finds — makers' spec pages read fine; amazon.com refuses it.
   * `google_search` needs a billed key: on the free tier it answers 429 even for "say ok".
   */
  tools?: Array<"url_context" | "google_search">;
  /**
   * How long one model gets to answer before the next is asked (default 60s). When the fast model
   * is overloaded (503 "high demand"), the next one can take over a minute to answer the same
   * question; a short call like reading a sentence is better handed on than waited for.
   */
  timeoutMs?: number;
  /** How long the whole attempt — every model, every round — may take before giving up as busy. */
  deadlineMs?: number;
}

/** The parsed answer, the model that gave it, and the pages a tool-using answer managed to read. */
export interface GeminiAnswer {
  data: unknown;
  model: string;
  urlsRead: string[];
}

/**
 * Sends one prompt and returns the parsed JSON reply plus the model that answered. The
 * response schema is enforced by the API (responseJsonSchema); callers still validate the
 * shape, since a model can satisfy a schema and still return ids that were never asked about.
 *
 * A busy, rate-limited or too-slow model hands over to the next in FALLBACK_MODELS. A model that
 * does not answer within `timeoutMs` counts as busy: on 2026-10-11 every live describe failed
 * because 3.8 Flash was overloaded and 3.7 then took over a minute — the timeout used to end the
 * whole attempt instead of asking the next model. `deadlineMs` bounds the whole attempt, so the
 * caller's own fallback still answers in time.
 */
export async function generateJson(options: JsonRequest): Promise<GeminiAnswer> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new GeminiError("GEMINI_API_KEY is not configured");

  const primary = geminiModel();
  const fallbacks = FALLBACK_MODELS.filter((m) => m !== primary).slice(0, options.maxFallbacks ?? FALLBACK_MODELS.length);
  const chain = [primary, ...fallbacks];
  const deadline = Date.now() + (options.deadlineMs ?? 5 * 60_000);
  let lastError: unknown = new GeminiError("Gemini did not answer in time", true);
  // Demand spikes hit every Flash model at once and pass within seconds, so the whole chain gets a
  // second pass after a pause before the caller is told Gemini is down.
  const pauses = [0, 4000, 12000];
  for (let round = 0; round < pauses.length; round++) {
    if (pauses[round] > 0) {
      if (Date.now() + pauses[round] >= deadline) break;
      await new Promise((r) => setTimeout(r, pauses[round]));
    }
    for (const model of chain) {
      const left = deadline - Date.now();
      if (left < 2000) throw lastError;
      try {
        const { data, urlsRead } = await callModel(model, key, options, Math.min(options.timeoutMs ?? REQUEST_TIMEOUT_MS, left));
        return { data, model, urlsRead };
      } catch (err) {
        lastError = err;
        if (!(err instanceof GeminiError && err.retryable)) throw err;
        console.warn(`[gemini] ${model} unavailable (${err.message.slice(0, 80)}); trying the next model`);
      }
    }
  }
  throw lastError;
}

async function callModel(model: string, key: string, options: JsonRequest, timeoutMs: number): Promise<{ data: unknown; urlsRead: string[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: options.system }] },
        contents: [
          { role: "user", parts: typeof options.prompt === "string" ? [{ text: options.prompt }] : options.prompt },
        ],
        ...(options.tools?.length ? { tools: options.tools.map((t) => ({ [t]: {} })) } : {}),
        // Low temperature: the same list and build should get the same verdicts every time.
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: options.schema, temperature: 0.2 },
      }),
    });
  } catch (err) {
    // No answer in time, or the connection dropped: this model is not answering now — ask the next.
    throw new GeminiError(`Gemini request failed: ${err instanceof Error ? err.message : err}`, true);
  } finally {
    clearTimeout(timeout);
  }

  const body = (await response.json().catch(() => null)) as {
    error?: { code?: number; message?: string };
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      urlContextMetadata?: { urlMetadata?: Array<{ retrievedUrl?: string; urlRetrievalStatus?: string }> };
    }>;
  } | null;
  if (!response.ok || !body) {
    throw new GeminiError(
      `Gemini error ${response.status}: ${body?.error?.message?.slice(0, 200) ?? "no body"}`,
      RETRYABLE_STATUS.has(response.status)
    );
  }

  const candidate = body.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const urlsRead = (candidate?.urlContextMetadata?.urlMetadata ?? [])
    .filter((u) => u.urlRetrievalStatus === "URL_RETRIEVAL_STATUS_SUCCESS" && u.retrievedUrl)
    .map((u) => u.retrievedUrl!);
  try {
    return { data: JSON.parse(text), urlsRead };
  } catch {
    throw new GeminiError("Gemini returned text that is not JSON");
  }
}
