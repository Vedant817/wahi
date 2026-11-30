import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listenAutomatically, recordForTranscription } from "./local-speech";
import { speechErrorMessage } from "./speech-errors";

const trackStop = vi.fn();
let instance: Recorder;
class Recorder {
  static isTypeSupported() { return true; }
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { instance = this; }
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["actual-recorded-bytes"]) }); this.onstop?.(); }
}
beforeEach(() => {
  trackStop.mockClear();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }) } });
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("AudioContext", undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("local microphone transcription", () => {
  it("uploads captured bytes and returns only the service transcript", async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: "waist a little loose" }) });
    vi.stubGlobal("fetch", request);
    const processing = vi.fn();
    const handle = recordForTranscription({ lang: "en-IN", onProcessing: processing });
    await vi.waitFor(() => expect(instance?.state).toBe("recording"));
    handle.stop();
    const result = await handle.promise;
    expect(result.transcript).toBe("waist a little loose");
    expect(result.via).toBe("speech");
    expect(request.mock.calls[0][0]).toBe("/api/transcribe");
    const body = request.mock.calls[0][1].body as FormData;
    expect(body.get("language")).toBe("en");
    expect((body.get("audio") as Blob).size).toBeGreaterThan(0);
    expect(processing).toHaveBeenCalledOnce();
    expect(trackStop).toHaveBeenCalledOnce();
  });
  it("rejects an empty service transcript instead of inserting confirmation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: "" }) }));
    const handle = recordForTranscription({});
    const assertion = expect(handle.promise).rejects.toMatchObject({ code: "no-speech" });
    await vi.waitFor(() => expect(instance.state).toBe("recording"));
    handle.stop(); await assertion;
  });
  it("releases permission resolving after cancellation and never uploads", async () => {
    let release: (stream: unknown) => void = () => {};
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => new Promise(resolve => { release = resolve; }) } });
    const request = vi.fn(); vi.stubGlobal("fetch", request);
    const handle = recordForTranscription({ lang: "hi-IN" });
    const assertion = expect(handle.promise).rejects.toMatchObject({ code: "aborted" });
    handle.cancel();
    release({ getTracks: () => [{ stop: trackStop }] });
    await assertion;
    await vi.waitFor(() => expect(trackStop).toHaveBeenCalledOnce());
    expect(request).not.toHaveBeenCalled();
  });
  it("reports model loading without trying a remote recognizer", async () => {
    vi.stubGlobal("navigator", { brave: {} });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "loading", available: false }) }));
    await expect(listenAutomatically({ lang: "hi-IN" }).promise).rejects.toMatchObject({ code: "model-loading" });
  });
  it("refuses browser recognition when the local speech service is unavailable", async () => {
    const SpeechRecognition = vi.fn();
    vi.stubGlobal("SpeechRecognition", SpeechRecognition);
    vi.stubGlobal("webkitSpeechRecognition", SpeechRecognition);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(listenAutomatically({ lang: "hi-IN" }).promise).rejects.toMatchObject({ code: "local-unavailable" });
    expect(SpeechRecognition).not.toHaveBeenCalled();
    expect(speechErrorMessage("local-unavailable")).toContain("every browser");
  });
  it("settles stalled transcription instead of leaving the button processing forever", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const handle = recordForTranscription({ lang: "hi-IN" });
    const assertion = expect(handle.promise).rejects.toMatchObject({ code: "transcription-timeout" });
    await vi.advanceTimersByTimeAsync(0);
    handle.stop();
    await vi.advanceTimersByTimeAsync(30000);
    await assertion;
    expect(trackStop).toHaveBeenCalled();
  });
  it("distinguishes browser service failure from genuine silence", () => {
    expect(speechErrorMessage("network")).toContain("browser speech service");
    expect(speechErrorMessage("network")).not.toContain("No words");
    expect(speechErrorMessage("service-not-allowed")).toContain("refused");
    expect(speechErrorMessage("no-speech")).toContain("No words");
  });
});
