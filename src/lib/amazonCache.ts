import fs from "fs";
import path from "path";

/**
 * Persistent (disk-backed) cache for Rainforest API responses.
 *
 * Why disk and not just an in-memory Map (like the rest of this app's caches): the
 * configured key was verified live and is on a trial plan with roughly 99 credits total.
 * An in-memory-only cache is wiped by every dev-server restart, which during active
 * development would otherwise re-spend credits on the exact same queries over and over.
 * Writing to disk survives restarts; an in-memory Map sits in front of it for same-process
 * speed. If the filesystem is read-only (some serverless hosts), writes are swallowed and
 * the cache silently degrades to in-memory-only rather than crashing the request.
 */

const CACHE_DIR = path.join(process.cwd(), ".cache", "amazon");
const CACHE_FILE = path.join(CACHE_DIR, "responses.json");
const CREDIT_FILE = path.join(CACHE_DIR, "credit-state.json");

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24h — real Amazon prices/stock don't need minute-level freshness here.

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

let memoryCache: Map<string, CacheEntry<unknown>> | null = null;
let diskWriteFailed = false;

function loadFromDisk(): Map<string, CacheEntry<unknown>> {
  if (memoryCache) return memoryCache;
  memoryCache = new Map();
  try {
    const raw = fs.readFileSync(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Record<string, CacheEntry<unknown>>;
    for (const [key, entry] of Object.entries(parsed)) {
      memoryCache.set(key, entry);
    }
  } catch {
    // No cache file yet, or it's corrupt — start fresh either way.
  }
  return memoryCache;
}

function persistToDisk() {
  if (diskWriteFailed || !memoryCache) return;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const asObject = Object.fromEntries(memoryCache.entries());
    fs.writeFileSync(CACHE_FILE, JSON.stringify(asObject), "utf8");
  } catch {
    // Read-only filesystem or similar — degrade to in-memory-only for the rest of this
    // process rather than repeatedly failing to write on every single request.
    diskWriteFailed = true;
  }
}

/** The entry, only while it is fresh. */
export function getCached<T>(key: string): T | undefined {
  const entry = loadFromDisk().get(key);
  if (!entry || entry.expiresAt < Date.now()) return undefined;
  return entry.value as T;
}

/**
 * The entry however old it is — the fallback when a live call fails.
 *
 * This is why expired entries are never deleted: they were deleted on read once, and the next
 * successful call then rewrote the file without them, so the one set of real results a failed
 * search could have fallen back on was gone. A fresh response overwrites its entry anyway.
 */
export function getStaleCached<T>(key: string): T | undefined {
  return loadFromDisk().get(key)?.value as T | undefined;
}

/**
 * Every fresh value whose key starts with `prefix`. Lets a lookup for one specific product
 * check the results of every recent search before spending a credit on a new one.
 */
export function freshCachedValues<T>(prefix: string): T[] {
  const now = Date.now();
  const values: T[] = [];
  for (const [key, entry] of loadFromDisk()) {
    if (key.startsWith(prefix) && entry.expiresAt >= now) values.push(entry.value as T);
  }
  return values;
}

/**
 * Every saved value whose key starts with `prefix`, however old — the whole pool of real listings
 * this account has already paid for.
 *
 * `freshCachedValues` is the right thing for a page view, where an expired price would be shown to
 * a buyer as if it were current. This is for the catalog generators, which record each listing's
 * price into the catalog file and stamp it with when that was: there, last week's saved listings
 * are the difference between a catalog and an empty directory.
 */
export function savedValues<T>(prefix: string): T[] {
  const values: T[] = [];
  for (const [key, entry] of loadFromDisk()) {
    if (key.startsWith(prefix)) values.push(entry.value as T);
  }
  return values;
}

export function setCached<T>(key: string, value: T, ttlMs: number = DEFAULT_TTL_MS): void {
  const cache = loadFromDisk();
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  persistToDisk();
}

// ── Credit guard ──────────────────────────────────────────────────────────────────────
// Rainforest reports `credits_remaining` on every successful response. Persisting the most
// recently observed value lets the provider refuse to spend the last handful of credits on
// its own (dev/test) traffic and fall back to parts.json proactively, instead of only
// reacting after the account is already at zero.

const LOW_CREDIT_THRESHOLD = 5;

interface CreditState {
  creditsRemaining: number;
  observedAt: string;
}

function readCreditState(): CreditState | null {
  try {
    return JSON.parse(fs.readFileSync(CREDIT_FILE, "utf8")) as CreditState;
  } catch {
    return null;
  }
}

export function recordCreditsRemaining(creditsRemaining: number): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const state: CreditState = { creditsRemaining, observedAt: new Date().toISOString() };
    fs.writeFileSync(CREDIT_FILE, JSON.stringify(state), "utf8");
  } catch {
    // Same degrade-quietly behavior as the response cache above.
  }
}

/** True once the last observed response reported the account is nearly out of credits. */
export function isCreditBudgetLow(): boolean {
  const state = readCreditState();
  return state != null && state.creditsRemaining <= LOW_CREDIT_THRESHOLD;
}

export function getLastKnownCreditsRemaining(): number | null {
  return readCreditState()?.creditsRemaining ?? null;
}
