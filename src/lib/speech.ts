import type { Language } from "../types";

export type SpeakResult = { ok: boolean; cancelled: boolean };

export type SpeakHandle = {
  promise: Promise<SpeakResult>;
  cancel: () => void;
  readonly cancelled: boolean;
};

export type SpeakOptions = {
  lang: Language;
  muted?: boolean;
  rate?: number;
  pitch?: number;
  onStart?: () => void;
};

const FEMALE_HI = [/heera/i, /swara/i, /kalpana/i, /lekha/i, /aditi/i, /google.*(hindi|हिन्दी)/i, /female/i];
const FEMALE_EN = [/neerja/i, /veena/i, /raveena/i, /heera/i, /google.*(india|english)/i, /female/i];

export function synthAvailable(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;

export function initVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!synthAvailable()) return Promise.resolve([]);
  const synth = window.speechSynthesis;
  const current = synth.getVoices();
  if (current.length) return Promise.resolve(current);
  if (voicesPromise) return voicesPromise;
  voicesPromise = new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(synth.getVoices());
    };
    synth.addEventListener?.("voiceschanged", finish, { once: true });
    window.setTimeout(finish, 1600);
  });
  return voicesPromise;
}

function scoreVoice(voice: SpeechSynthesisVoice, lang: Language): number {
  let score = 0;
  if (lang === "hi") {
    if (voice.lang.toLowerCase() === "hi-in") score += 20;
    else if (voice.lang.toLowerCase().startsWith("hi")) score += 12;
    if (FEMALE_HI.some((r) => r.test(voice.name))) score += 8;
    if (/google/i.test(voice.name)) score += 3;
  } else {
    if (voice.lang.toLowerCase() === "en-in") score += 20;
    else if (voice.lang.toLowerCase() === "en-gb") score += 8;
    else if (voice.lang.toLowerCase().startsWith("en")) score += 5;
    if (FEMALE_EN.some((r) => r.test(voice.name))) score += 8;
    if (/google/i.test(voice.name)) score += 3;
  }
  if (voice.localService) score += 2;
  return score;
}

export function pickVoice(lang: Language): SpeechSynthesisVoice | null {
  if (!synthAvailable()) return null;
  const voices = window.speechSynthesis.getVoices().filter(voice => voice.lang.toLowerCase().startsWith(lang));
  if (!voices.length) return null;
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    const score = scoreVoice(voice, lang);
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return bestScore > 0 ? best : null;
}

export function voiceSummary(): { name: string; lang: string } | null {
  if (!synthAvailable()) return null;
  const voice = pickVoice("hi") ?? pickVoice("en");
  return voice ? { name: voice.name, lang: voice.lang } : null;
}

export function listVoices(): Array<{ name: string; lang: string; local: boolean }> {
  if (!synthAvailable()) return [];
  return window.speechSynthesis
    .getVoices()
    .filter((v) => /^(hi|en)/i.test(v.lang))
    .map((v) => ({ name: v.name, lang: v.lang, local: v.localService }));
}

export function estimateDuration(text: string): number {
  return Math.max(900, Math.min(9000, text.length * 68));
}

export function stopSpeaking(): void {
  if (synthAvailable()) window.speechSynthesis.cancel();
}

export function speak(text: string, opts: SpeakOptions): SpeakHandle {
  let cancelled = false;
  let settled = false;
  let resolvePromise: (value: SpeakResult) => void = () => {};
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let utterance: SpeechSynthesisUtterance | null = null;
  let localAudio: HTMLAudioElement | null = null;
  let audioUrl: string | null = null;
  const controller = new AbortController();

  const finish = (ok: boolean) => {
    if (settled) return;
    settled = true;
    if (timeout) clearTimeout(timeout);
    controller.abort();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    resolvePromise({ ok, cancelled });
  };

  const promise = new Promise<SpeakResult>((resolve) => {
    resolvePromise = resolve;
  });

  const cancel = () => {
    if (settled) return;
    cancelled = true;
    localAudio?.pause();
    try {
      if (utterance) {
        utterance.onend = null;
        utterance.onerror = null;
      }
      if (synthAvailable()) window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    finish(false);
  };

  if (opts.muted || !text.trim()) {
    const wait = Math.max(700, Math.min(2400, estimateDuration(text) * (opts.muted ? 0.7 : 0.55)));
    timeout = setTimeout(() => finish(Boolean(opts.muted)), wait);
    return {
      promise,
      cancel,
      get cancelled() {
        return cancelled;
      },
    };
  }

  const voice = pickVoice(opts.lang);
  if (!voice) {
    timeout = setTimeout(() => { localAudio?.pause(); finish(false); }, 30000);
    const requestAudio = (retried: boolean) => {
      void fetch("/api/speak", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language: opts.lang }), signal: controller.signal,
      }).then(async response => {
        if (response.status === 429 && !retried && !settled) {
          setTimeout(() => requestAudio(true), 250);
          return;
        }
        if (!response.ok) { finish(false); return; }
        const blob = await response.blob();
        if (settled) return;
        audioUrl = URL.createObjectURL(blob);
        localAudio = new Audio(audioUrl);
        localAudio.onended = () => finish(true);
        localAudio.onerror = () => finish(false);
        await localAudio.play();
        opts.onStart?.();
      }).catch(() => finish(false));
    };
    requestAudio(false);
    return { promise, cancel, get cancelled() { return cancelled; } };
  }

  const synth = window.speechSynthesis;
  try {
    if (synth.speaking || synth.pending) synth.cancel();
    utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = opts.lang === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = opts.rate ?? (opts.lang === "hi" ? 0.92 : 0.97);
    utterance.pitch = opts.pitch ?? 1.06;
    utterance.volume = 1;
    utterance.onstart = () => opts.onStart?.();
    utterance.onend = () => finish(true);
    utterance.onerror = () => {
      finish(false);
    };
    timeout = setTimeout(() => { synth.cancel(); finish(false); }, estimateDuration(text) + 4500);
    synth.speak(utterance);
  } catch {
    finish(false);
  }

  return {
    promise,
    cancel,
    get cancelled() {
      return cancelled;
    },
  };
}
