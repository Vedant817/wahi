import { ListenError, type ListenHandle, type ListenOptions, type ListenResult } from "./listen";
import { detectLanguage } from "./parse";

export type LocalSpeechStatus = { status: "available" | "loading" | "error" | "unavailable"; available: boolean; model?: string; error?: string | null; ttsAvailable?: boolean };

export async function localSpeechStatus(signal?: AbortSignal): Promise<LocalSpeechStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) controller.abort();
  try {
    const response = await fetch("/api/speech-status", { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error("Speech service unavailable");
    const data = await response.json() as LocalSpeechStatus;
    if (!["available", "loading", "error"].includes(data.status)) throw new Error("Invalid service response");
    return data;
  } catch {
    return { status: "unavailable", available: false };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export function listenAutomatically(opts: ListenOptions): ListenHandle {
  let handle: ListenHandle | null = null;
  let cancelled = false;
  let stopped = false;
  const controller = new AbortController();
  const promise = (async () => {
    const status = await localSpeechStatus(controller.signal);
    if (cancelled) throw new ListenError("aborted");
    if (!status.available) {
      if (status.status === "loading") throw new ListenError("model-loading");
      if (status.status === "error") throw new ListenError("model-unavailable");
      throw new ListenError("local-unavailable");
    }
    handle = recordForTranscription(opts);
    if (stopped) handle.stop();
    return handle.promise;
  })();
  return { promise, stop: () => { stopped = true; handle?.stop(); }, cancel: () => { cancelled = true; controller.abort(); handle?.cancel(); } };
}

export function recordForTranscription(opts: ListenOptions): ListenHandle {
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let silenceTimer: ReturnType<typeof setInterval> | null = null;
  let audioContext: AudioContext | null = null;
  let cancelled = false;
  let stopRequested = false;
  let settled = false;
  const controller = new AbortController();
  let rejectPromise: (error: Error) => void = () => {};
  let resolvePromise: (result: ListenResult) => void = () => {};
  const chunks: Blob[] = [];
  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (silenceTimer) clearInterval(silenceTimer);
    stream?.getTracks().forEach(track => track.stop());
    if (audioContext) void audioContext.close().catch(() => {});
  };
  const fail = (code: string) => {
    if (settled) return;
    settled = true;
    controller.abort();
    if (recorder?.state === "recording") recorder.stop();
    cleanup();
    rejectPromise(new ListenError(code));
  };
  const stop = () => {
    stopRequested = true;
    if (recorder?.state === "recording") recorder.stop();
  };
  const promise = new Promise<ListenResult>((resolve, reject) => { resolvePromise = resolve; rejectPromise = reject; });
  void (async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { fail("recording-unsupported"); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (cancelled || settled) { cleanup(); return; }
      const mime = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ].find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => fail("audio-capture");
      recorder.onstop = () => {
        cleanup();
        if (cancelled || settled) return;
        const mimeType = recorder?.mimeType || mime || "audio/webm";
        const ext = mimeType.includes("mp4") || mimeType.includes("aac") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm";
        const audio = new Blob(chunks, { type: mimeType });
        if (!audio.size) { fail("no-speech"); return; }
        if (audio.size > 8 * 1024 * 1024) { fail("audio-too-large"); return; }
        opts.onProcessing?.();
        timer = setTimeout(() => fail("transcription-timeout"), 30000);
        const sendUpload = (retried: boolean) => {
          const data = new FormData();
          data.append("audio", audio, `speech.${ext}`);
          data.append("language", opts.detectInputLanguage ? "auto" : opts.lang?.startsWith("en") ? "en" : "hi");
          void Promise.resolve().then(() => fetch("/api/transcribe", { method: "POST", body: data, signal: controller.signal })).then(async response => {
            if (response.status === 429 && !retried && !cancelled && !settled) {
              setTimeout(() => sendUpload(true), 350);
              return;
            }
            if (!response.ok) { fail(response.status === 429 ? "speech-busy" : response.status === 503 ? "model-loading" : "transcription-failed"); return; }
            const result = await response.json() as { text?: string };
            if (cancelled || settled) return;
            const text = result.text?.trim();
            if (!text) { fail("no-speech"); return; }
            settled = true;
            if (timer) clearTimeout(timer);
            opts.onInterim?.(text);
            resolvePromise({ transcript: text, alternatives: [text], via: "speech", lang: detectLanguage(text) });
          }).catch(() => { if (!cancelled) fail("transcription-failed"); });
        };
        sendUpload(false);
      };
      recorder.start(200);
      opts.onRecording?.();
      timer = setTimeout(stop, opts.timeoutMs ?? 12000);
      // End short replies after speech followed by a pause; no synthetic reply is inserted.
      if (typeof AudioContext !== "undefined") {
        audioContext = new AudioContext();
        await audioContext.resume();
        if (settled) return;
        if (stopRequested) {
          stop();
          return;
        }
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 512;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        const samples = new Float32Array(512);
        let heard = false;
        const started = Date.now();
        let lastSpeech = Date.now();
        silenceTimer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
          if (rms > 0.015) { heard = true; lastSpeech = Date.now(); }
          if (heard && Date.now() - lastSpeech > (opts.long ? 1700 : 1100)) stop();
          if (!heard && Date.now() - started > 3500) stop();
        }, 100);
      }
      if (stopRequested) stop();
    } catch { fail("not-allowed"); }
  })();
  return { promise, stop, cancel: () => { cancelled = true; fail("aborted"); } };
}
