import type { Language } from "../types";
import { detectLanguage } from "./parse";
import { listenAutomatically } from "./local-speech";

export class ListenError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = "ListenError";
    this.code = code;
  }
}

export type ListenResult = {
  transcript: string;
  alternatives: string[];
  via: "speech" | "demo";
  lang: Language;
};

export type ListenOptions = {
  /** A scripted line for demo mode, or the fallback when the mic is blocked. */
  demoDefault: string;
  /** Long utterances (the order) keep listening through short pauses. */
  long?: boolean;
  timeoutMs?: number;
  demo?: boolean;
  fallbackOnError?: boolean;
  lang?: string;
  onInterim?: (text: string) => void;
  onProcessing?: () => void;
  onRecording?: () => void;
  transport?: "auto" | "browser";
};

export type ListenHandle = {
  promise: Promise<ListenResult>;
  stop: () => void;
  cancel: () => void;
};

let demoQueue: string[] = [];

export function queueDemoTranscript(text: string): void {
  demoQueue.push(text);
}

export function clearDemoQueue(): void {
  demoQueue = [];
}

export function speechSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);
}

function demoResult(text: string): ListenResult {
  return { transcript: text, alternatives: [text], via: "demo", lang: detectLanguage(text) };
}

export function listen(opts: ListenOptions): ListenHandle {
  if (!opts.demo && opts.transport === "auto") return listenAutomatically(opts);
  const SR = typeof window !== "undefined" ? (window.SpeechRecognition ?? window.webkitSpeechRecognition) : undefined;
  const useDemo = opts.demo === true;
  if (!useDemo && !SR) return { promise: Promise.reject(new ListenError("unsupported")), stop: () => {}, cancel: () => {} };

  if (useDemo) {
    const text = demoQueue.shift() ?? opts.demoDefault;
    let settle: ((value: ListenResult) => void) | null = null;
    let fail: ((reason: ListenError) => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let done = false;

    const promise = new Promise<ListenResult>((resolve, reject) => {
      settle = resolve;
      fail = reject;
      timer = setTimeout(
        () => {
          if (done) return;
          done = true;
          if (!text.trim()) {
            reject(new ListenError("no-speech"));
            return;
          }
          opts.onInterim?.(text);
          resolve(demoResult(text));
        },
        Math.max(500, opts.timeoutMs ? Math.min(1400, opts.timeoutMs) : 1200),
      );
    });

    return {
      promise,
      cancel: () => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        fail?.(new ListenError("aborted"));
      },
      stop: () => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (text.trim()) settle?.(demoResult(text));
        else fail?.(new ListenError("aborted"));
      },
    };
  }

  let recognition: SpeechRecognition | null = null;
  let settled = false;
  let finals = "";
  let interim = "";
  let alternatives: string[] = [];
  let hardTimer: ReturnType<typeof setTimeout> | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  let resolvePromise: (value: ListenResult) => void = () => {};
  let rejectPromise: (reason: ListenError) => void = () => {};

  const cleanup = () => {
    if (hardTimer) clearTimeout(hardTimer);
    if (settleTimer) clearTimeout(settleTimer);
    hardTimer = null;
    settleTimer = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.onstart = null;
      try { recognition.abort(); } catch { /* already ended */ }
    }
  };

  const finish = (text: string, via: ListenResult["via"] = "speech") => {
    if (settled) return;
    settled = true;
    cleanup();
    const clean = text.trim();
    if (!clean) {
      rejectPromise(new ListenError("no-speech"));
      return;
    }
    resolvePromise({
      transcript: clean,
      alternatives: alternatives.length ? alternatives : [clean],
      via,
      lang: detectLanguage(clean),
    });
  };

  const fail = (code: string) => {
    if (settled) return;
    settled = true;
    cleanup();
    rejectPromise(new ListenError(code));
  };

  const promise = new Promise<ListenResult>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  try {
    recognition = new SR!();
    recognition.lang = opts.lang ?? "hi-IN";
    recognition.continuous = Boolean(opts.long);
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    recognition.onresult = (event) => {
      let nextFinals = "";
      let nextInterim = "";
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) {
          nextFinals += (nextFinals ? " " : "") + text;
          if (i === event.results.length - 1) {
            alternatives = [];
            for (let a = 0; a < result.length; a++) {
              const alt = result[a]?.transcript;
              if (alt) alternatives.push(alt);
            }
          }
        } else {
          nextInterim += (nextInterim ? " " : "") + text;
        }
      }
      finals = nextFinals;
      interim = nextInterim;
      opts.onInterim?.((finals + " " + interim).trim());

      if (opts.long && finals) {
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          try {
            recognition?.stop();
          } catch { /* still settle below */ }
          setTimeout(() => { if (!settled) finish(finals || interim); }, 400);
        }, 1300);
      }
    };

    recognition.onerror = (event) => {
      const code = event.error || "unknown";
      if (code === "no-speech") {
        if (finals || interim) finish(finals || interim);
        else if (opts.fallbackOnError && opts.demoDefault) finish(opts.demoDefault, "demo");
        else fail("no-speech");
        return;
      }
      if (code === "aborted") {
        fail("aborted");
        return;
      }
      if (code === "network" && opts.fallbackOnError && opts.demoDefault) {
        finish(opts.demoDefault, "demo");
        return;
      }
      if (code === "not-allowed" || code === "service-not-allowed") {
        fail(code);
        return;
      }
      fail(code);
    };

    recognition.onend = () => {
      if (settled) return;
      const text = (finals + " " + interim).trim();
      if (text) finish(text);
      else if (opts.fallbackOnError && opts.demoDefault) finish(opts.demoDefault, "demo");
      else fail("no-speech");
    };

    hardTimer = setTimeout(
      () => {
        try {
          recognition?.stop();
        } catch { /* still settle below */ }
        setTimeout(() => { if (!settled) finish(finals || interim); }, 400);
      },
      opts.timeoutMs ?? 9000,
    );

    recognition.start();
  } catch {
    if (opts.fallbackOnError && opts.demoDefault) {
      setTimeout(() => finish(opts.demoDefault, "demo"), 400);
    } else {
      fail("start-failed");
    }
  }

  return {
    promise,
    cancel: () => fail("aborted"),
    stop: () => {
      if (settled) return;
      try {
        recognition?.stop();
      } catch {
        finish(finals || interim);
      }
      // A browser that never fires onend still resolves with what it heard.
      setTimeout(() => {
        if (!settled) finish(finals || interim);
      }, 400);
    },
  };
}
