import { afterEach, describe, expect, it, vi } from "vitest";
import { listen } from "./listen";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("recognition boundaries", () => {
  it("rejects unsupported live speech instead of inventing the sample", async () => {
    vi.stubGlobal("window", {});
    await expect(listen({ demoDefault: "theek hai" }).promise).rejects.toMatchObject({ code: "unsupported" });
  });
  it("settles a browser that never emits onend after its hard timeout", async () => {
    vi.useFakeTimers();
    const abort = vi.fn();
    const stop = vi.fn();
    vi.stubGlobal("window", { SpeechRecognition: class { abort = abort; stop = stop; start() {} } });
    const result = listen({ demoDefault: "haan", timeoutMs: 1000 });
    const assertion = expect(result.promise).rejects.toMatchObject({ code: "no-speech" });
    await vi.advanceTimersByTimeAsync(1400);
    await assertion;
    expect(stop).toHaveBeenCalledOnce();
    expect(abort).toHaveBeenCalledOnce();
  });
  it("aborts cancellation without returning the partial transcript", async () => {
    const abort = vi.fn();
    vi.stubGlobal("window", { SpeechRecognition: class { abort = abort; stop() {} start() {} } });
    const result = listen({ demoDefault: "haan" });
    const assertion = expect(result.promise).rejects.toMatchObject({ code: "aborted" });
    result.cancel();
    await assertion;
    expect(abort).toHaveBeenCalledOnce();
  });
});
