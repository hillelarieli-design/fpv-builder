import fs from "fs";
import path from "path";
import crypto from "crypto";

/**
 * A small disk-backed cache for Gemini results: an in-memory Map in front of one JSON file under
 * .cache/gemini/. Gemini is slow (10–30s a call) and rate-limited on the free tier, so every
 * answer is kept — the same question on the same build is asked once.
 */
export interface JsonCache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  /** One in-flight promise per key, so two simultaneous requests share one Gemini call. */
  once(key: string, produce: () => Promise<T>): Promise<T>;
}

export function hashKey(value: unknown): string {
  return crypto.createHash("sha1").update(JSON.stringify(value)).digest("hex");
}

export function createJsonCache<T>(fileName: string, ttlMs: number): JsonCache<T> {
  const file = path.join(process.cwd(), ".cache", "gemini", fileName);
  let memory: Map<string, { value: T; expiresAt: number }> | null = null;
  const inFlight = new Map<string, Promise<T>>();

  function load() {
    if (memory) return memory;
    memory = new Map();
    try {
      for (const [key, entry] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")))) {
        memory.set(key, entry as { value: T; expiresAt: number });
      }
    } catch {
      // No cache yet, or unreadable — start fresh.
    }
    return memory;
  }

  const cache: JsonCache<T> = {
    get(key) {
      const entry = load().get(key);
      return entry && entry.expiresAt > Date.now() ? entry.value : undefined;
    },
    set(key, value) {
      const map = load();
      map.set(key, { value, expiresAt: Date.now() + ttlMs });
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(Object.fromEntries(map)), "utf8");
      } catch {
        // Read-only filesystem: the in-memory copy still spares repeat calls in this process.
      }
    },
    async once(key, produce) {
      const cached = cache.get(key);
      if (cached !== undefined) return cached;
      const pending = inFlight.get(key);
      if (pending) return pending;
      const request = produce().then((value) => {
        cache.set(key, value);
        return value;
      });
      inFlight.set(key, request);
      try {
        return await request;
      } finally {
        inFlight.delete(key);
      }
    },
  };
  return cache;
}
