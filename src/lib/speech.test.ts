import { afterEach, describe, expect, it, vi } from "vitest";
import { pickVoice } from "./speech";

afterEach(() => vi.unstubAllGlobals());
describe("language voice selection", () => {
  it("does not mistake an English voice with a Hindi-sounding name for Hindi support", () => {
    vi.stubGlobal("window", { SpeechSynthesisUtterance: class {}, speechSynthesis: { getVoices: () => [{ name: "Microsoft Heera", lang: "en-IN", localService: true }] } });
    expect(pickVoice("hi")).toBeNull();
    expect(pickVoice("en")?.lang).toBe("en-IN");
  });
});
