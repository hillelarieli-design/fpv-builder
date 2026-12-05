"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Speaking the build with the browser's own speech recognition — free, and nothing goes to a server
 * of this site (the static site has none). The words appear in the box as you talk; nothing builds
 * until the builder has seen what was heard. Typos it writes ("walk snail", "anolog") are read by
 * the same typo fixer as typed words. Firefox has no speech recognition, so there the button says so.
 */

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const canListen = () => recognitionCtor() !== null;
const noSubscribe = () => () => {};

const VOICE_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it for this site in the browser, or type instead.",
  "service-not-allowed": "This browser won't let the site use voice input. Typing works the same.",
  "audio-capture": "No microphone found. Plug one in, or type instead.",
  "no-speech": "Didn't hear any words. Try again, a little closer to the mic.",
  network: "Voice input in this browser needs an internet connection. Typing works the same.",
};

export type VoiceState = "unsupported" | "idle" | "listening";

interface Handlers {
  /** The words heard so far, while you talk. */
  onPreview: (text: string) => void;
  /** Everything heard, once you stop. */
  onFinal: (text: string) => void;
}

export function useVoice(handlers: Handlers) {
  const supported = useSyncExternalStore(noSubscribe, canListen, () => null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const heard = useRef("");
  const cb = useRef(handlers);

  useEffect(() => {
    cb.current = handlers;
  }, [handlers]);

  useEffect(() => () => rec.current?.abort(), []);

  // Stopping lets the browser hand over its last words; `onend` then finishes.
  const stop = useCallback(() => rec.current?.stop(), []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || rec.current) return;
    setError(null);
    heard.current = "";
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      heard.current = text.trim();
      cb.current.onPreview(heard.current);
    };
    r.onerror = (e) => setError(VOICE_ERRORS[e.error] ?? "Couldn't hear that. Try again, or type instead.");
    r.onend = () => {
      rec.current = null;
      setListening(false);
      if (heard.current) cb.current.onFinal(heard.current);
      else setError((shown) => shown ?? "Didn't catch anything. Tap Speak and talk, then tap again when you're done.");
    };
    try {
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      setError("Couldn't start voice input. Type your idea instead.");
    }
  }, []);

  const state: VoiceState | null = supported === null ? null : !supported ? "unsupported" : listening ? "listening" : "idle";
  return { state, error, start, stop };
}
