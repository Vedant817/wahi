import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WahiStore } from "./store";
import { seedState } from "../data/seed";

const stores: WahiStore[] = [];
let values: Map<string, string>;
beforeEach(() => {
  values = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v) });
  vi.stubGlobal("window", new EventTarget());
  const channels: Array<{ onmessage: ((event: { data: unknown }) => void) | null }> = [];
  vi.stubGlobal("BroadcastChannel", class {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    constructor() { channels.push(this); }
    postMessage(data: unknown) { for (const c of channels) if (c !== this) c.onmessage?.({ data }); }
    close() { channels.splice(channels.indexOf(this), 1); }
  });
});
afterEach(() => { for (const s of stores.splice(0)) s.destroy(); vi.unstubAllGlobals(); });
function store() { const s = new WahiStore(); stores.push(s); return s; }

describe("local order persistence", () => {
  it("discards a corrupt persisted job before rendering", () => {
    values.set("wahi.v1.state", JSON.stringify({ ...seedState(), jobs: [{}] }));
    expect(store().getState().jobs[0].id).toBe("blouse");
  });
  it("delivers multiple same-millisecond updates between instances", () => {
    const a = store();
    const b = store();
    a.set(s => ({ ...s, lastSpeaker: "mummy" }));
    a.set(s => ({ ...s, lastSpeaker: "priya" }));
    expect(b.getState().lastSpeaker).toBe("priya");
    expect(b.getState().updatedAt).toBe(a.getState().updatedAt);
  });
  it("does not restore external publication from legacy persisted settings", () => {
    values.set("wahi.v1.state", JSON.stringify({ ...seedState(), syncEnabled: true }));
    const s = store();
    s.enableSync("public-room");
    expect(s.getState().syncEnabled).toBe(false);
    expect(s.getSyncStatus()).toBe("off");
  });
});
