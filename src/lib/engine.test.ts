import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WahiEngine } from "./engine";
import { BED_MISHEAR, MUMMY_ORDER } from "../data/script";
import type { ListenResult } from "./listen";

const mic = vi.hoisted(() => ({ allowed: true }));
vi.mock("./mic", () => ({
  MicMonitor: class {
    start = async () => mic.allowed;
    stop() {} setLevelHandler() {} armBargeIn() {} disarmBargeIn() {}
    clearSilence() {} watchSilence() {} startProfile() {} stopProfile() { return null; }
  },
  blendProfiles: () => null,
  compareProfiles: () => 0,
}));

let engine: WahiEngine;
beforeEach(() => {
  vi.useFakeTimers();
  mic.allowed = true;
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { location: { search: "" } }));
  engine = new WahiEngine();
  engine.setFlag("muteTts", true);
});
afterEach(() => { engine.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

async function scenario(kind: Parameters<WahiEngine["runScenario"]>[0]) {
  const result = engine.runScenario(kind);
  await vi.advanceTimersByTimeAsync(60000);
  await result;
}

describe("conversation acceptance boundaries", () => {
  function mockHearing(answer: (kind: string) => string | null) {
    vi.spyOn(engine as unknown as { hear: (kind: string) => Promise<ListenResult | null> }, "hear")
      .mockImplementation(async kind => {
        const text = answer(kind);
        return text === null ? null : { transcript: text, alternatives: [text], via: "demo", lang: "hi" };
      });
  }
  it("stops rather than choosing the first job after unclear replies", async () => {
    mockHearing(() => null);
    await scenario("twojobs");
    expect(engine.getSnapshot().view.phase).toBe("error");
    expect(engine.getSnapshot().state.jobs.every(j => ["open", "draft"].includes(j.status))).toBe(true);
  });
  it("does not edit Priya's memory when a different speaker cannot be identified", async () => {
    mockHearing(kind => kind === "order" ? MUMMY_ORDER : null);
    const before = structuredClone(engine.getSnapshot().state.jobs[0].clauses);
    await scenario("mummy");
    expect(engine.getSnapshot().view.phase).toBe("error");
    expect(engine.getSnapshot().state.jobs[0].clauses).toEqual(before);
  });
  it("does not guess an unresolved noisy colour", async () => {
    mockHearing(kind => kind === "order" ? BED_MISHEAR : null);
    await scenario("noisy");
    expect(engine.getSnapshot().view.phase).toBe("error");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("open");
  });
  it("reads the stored agreement for a bare wahi", async () => {
    mockHearing(kind => kind === "order" ? "wahi" : "theek hai");
    const before = structuredClone(engine.getSnapshot().state.jobs[0].clauses);
    await scenario("order");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("ringing");
    expect(engine.getSnapshot().state.jobs[0].clauses).toEqual(before);
  });
  it("bounds retries for unsupported utterances", async () => {
    mockHearing(() => "zebra spaceship");
    await scenario("order");
    expect(engine.getSnapshot().view.phase).toBe("error");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("open");
  });
  it("starts a repeat with fresh change markers against the latest agreement", async () => {
    await scenario("barge");
    const call = engine.answerCall();
    await vi.advanceTimersByTimeAsync(60000); await call;
    const reply = engine.workerReply("haan");
    await vi.advanceTimersByTimeAsync(10000); await reply;
    mockHearing(kind => kind === "order" ? "wahi" : "theek hai");
    await scenario("order");
    expect(engine.getSnapshot().state.jobs[0].clauses.every(c => !c.changed && c.source === "memory")).toBe(true);
    expect(engine.getSnapshot().state.jobs[0].clauses.find(c => c.id === "colour")?.value).toBe("Yellow");
  });
  it("reads and confirms a scripted order before ringing, then waits for an explicit worker reply", async () => {
    const flow = engine.runScenario("order");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("open");
    await vi.advanceTimersByTimeAsync(60000);
    await flow;
    expect(engine.getSnapshot().state.jobs[0].status).toBe("ringing");
    const call = engine.answerCall();
    await vi.advanceTimersByTimeAsync(60000);
    await call;
    expect(engine.getSnapshot().state.jobs[0].status).toBe("in_call");
    const reply = engine.workerReply("time");
    await vi.advanceTimersByTimeAsync(10000);
    await reply;
    expect(engine.getSnapshot().state.jobs[0].status).toBe("accepted");
    expect(engine.getSnapshot().state.jobs[0].clauses.find(c => c.id === "time")?.value).toBe("Dopahar");
  });
  it("keeps an accepted offline order queued until signal returns", async () => {
    await scenario("offline");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("queued");
    expect(engine.getSnapshot().view.callPhase).toBe("none");
    engine.signalBack();
    expect(engine.getSnapshot().state.jobs[0].status).toBe("ringing");
  });
  it("isolates Mummy's edits from Priya's measurements", async () => {
    const before = structuredClone(engine.getSnapshot().state.jobs[0].clauses);
    await scenario("mummy");
    expect(engine.getSnapshot().state.jobs[0].clauses).toEqual(before);
    expect(engine.getSnapshot().state.jobs[1].status).toBe("ringing");
  });
  it("repairs only the interrupted colour clause", async () => {
    await scenario("barge");
    const clauses = engine.getSnapshot().state.jobs[0].clauses;
    expect(clauses.find(c => c.id === "colour")?.value).toBe("Yellow");
    expect(clauses.find(c => c.id === "fit")?.value).toMatch(/loose/i);
    expect(clauses.filter(c => c.source === "correction").map(c => c.id)).toEqual(["colour"]);
  });
  it("does not fabricate input or confirmation when microphone access fails", async () => {
    mic.allowed = false;
    await engine.bol();
    expect(engine.getSnapshot().view.phase).toBe("error");
    expect(engine.getSnapshot().view.transcript).toBe("");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("open");
  });
  it("does not send an order when audible readback is unavailable", async () => {
    engine.setFlag("muteTts", false);
    await scenario("order");
    expect(engine.getSnapshot().view.phase).toBe("error");
    expect(engine.getSnapshot().state.jobs[0].status).toBe("open");
  });
});
