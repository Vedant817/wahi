import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOM_SHARE_KEY, WORKSPACE_KEY, WahiStore } from "./store";
import { makeClause, roomCode } from "../data/seed";
import type { ClauseId, Job, WahiState } from "../types";

function order(id: string, now: number): Job {
  const clause = (clauseId: ClauseId, value: string) => makeClause(clauseId, value, value, value);
  return {
    id,
    owner: id,
    customerName: "Customer",
    workerName: "Worker",
    title: id,
    status: "open",
    lang: "en",
    updatedAt: now,
    clauses: [
      clause("garment", "Item"),
      clause("fit", "Fit"),
      clause("colour", "Colour"),
      clause("place", "Place"),
      clause("person", "Person"),
      clause("time", "Time"),
    ],
  };
}

/** A valid saved workspace used only by these tests. The app starts empty. */
function fixture(now = 1_700_000_000_000): WahiState {
  return {
    version: 1,
    jobs: [order("order-a", now), order("order-b", now)],
    activeJobId: "order-a",
    voiceProfile: null,
    lastSpeaker: null,
    room: roomCode(),
    syncEnabled: false,
    updatedAt: now,
  };
}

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
  it("starts real workspaces empty with no invented seed orders", () => {
    const s = store();
    expect(s.getState().jobs).toHaveLength(0);
    expect(s.getState().activeJobId).toBeNull();
  });

  it("discards a corrupt persisted job and surfaces a load warning", () => {
    values.set(WORKSPACE_KEY, JSON.stringify({ ...fixture(), jobs: [{}] }));
    const s = store();
    expect(s.getState().jobs).toHaveLength(0);
    expect(s.getLoadWarning()).toMatch(/could not be read/i);
  });

  it("delivers multiple same-millisecond updates between instances", () => {
    const a = store();
    const b = store();
    a.set(s => ({ ...s, lastSpeaker: "first" }));
    a.set(s => ({ ...s, lastSpeaker: "second" }));
    expect(b.getState().lastSpeaker).toBe("second");
    expect(b.getState().updatedAt).toBe(a.getState().updatedAt);
  });

  it("does not restore syncEnabled automatically from persisted settings", () => {
    values.set(WORKSPACE_KEY, JSON.stringify({ ...fixture(), syncEnabled: true }));
    const s = store();
    expect(s.getState().syncEnabled).toBe(false);
    expect(s.enableSync("public-room").ok).toBe(false);
    expect(s.getState().syncEnabled).toBe(false);
    expect(s.getSyncStatus()).toBe("off");
  });

  it("lets an empty worker workspace bootstrap from an older-timestamp server room", () => {
    const worker = store();
    expect(worker.getState().updatedAt).toBe(0);
    const olderRoom = { ...fixture(), updatedAt: 1000 };
    (worker as unknown as { applyRemote: (c: unknown) => void }).applyRemote(olderRoom);
    expect(worker.getState().jobs).toHaveLength(2);
  });
  it("does not restore deleted orders from an older snapshot", () => {
    const local = store();
    const stale = { ...fixture(), updatedAt: 100 };
    local.set(current => ({ ...current, jobs: [] }));
    (local as unknown as { applyRemote: (c: unknown) => void }).applyRemote(stale);
    expect(local.getState().jobs).toHaveLength(0);
  });

  it("ignores a room response from an earlier connection even if it is newer", async () => {
    const resolves: Array<(value: Response) => void> = [];
    vi.stubGlobal("fetch", vi.fn(() => new Promise(resolve => resolves.push(resolve))));
    const worker = store();
    const roomA = "a".repeat(32);
    const roomB = "b".repeat(32);
    expect(worker.enableSync(roomA).ok).toBe(true);
    expect(worker.enableSync(roomB).ok).toBe(true);
    const [job] = fixture().jobs;
    const snapshot = { ...fixture(), activeJobId: job.id, jobs: [job] };
    resolves[1](Response.json({ revision: 1, state: { ...snapshot, room: roomB, updatedAt: 100 } }));
    await new Promise(resolve => setTimeout(resolve, 0));
    resolves[0](Response.json({ revision: 2, state: { ...snapshot, room: roomA, updatedAt: 200 } }));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(worker.getState().room).toBe(roomB);
    expect(worker.getState().updatedAt).toBe(100);
    expect(worker.enableSync("guessable").ok).toBe(false);
  });

  it("reconnects a saved share and applies the server revision without publishing on refresh", async () => {
    const room = "a".repeat(32);
    const initial = { ...fixture(), room, updatedAt: 200 };
    const [shared, privateOrder] = initial.jobs;
    values.set(WORKSPACE_KEY, JSON.stringify({ ...initial, sharedJobId: shared.id }));
    const remote = { ...initial, updatedAt: 100, jobs: [{ ...shared, title: "Newest room order" }], activeJobId: shared.id };
    const fetcher = vi.fn(async () => Response.json({ revision: 2, state: remote }));
    vi.stubGlobal("fetch", fetcher);
    const customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    expect(customer.getState().jobs.map(job => job.title)).toEqual(["Newest room order", privateOrder.title]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rolls back an unanswered local write that conflicts with a room withdrawal", async () => {
    const room = "a".repeat(32);
    const [job] = fixture().jobs;
    const snapshot = { ...fixture(), jobs: [{ ...job, status: "ringing" }], activeJobId: job.id, room };
    const withdrawn = { ...snapshot, jobs: [{ ...job, status: "open" }] };
    let expectedRevision: number | undefined;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method !== "PUT") return Response.json({ revision: 1, state: snapshot });
      expectedRevision = JSON.parse(String(init.body)).expectedRevision;
      return Response.json({ revision: 2, state: withdrawn }, { status: 409 });
    });
    const worker = store();
    expect(worker.enableSync(room).ok).toBe(true);
    await vi.waitFor(() => expect(worker.getSyncStatus()).toBe("live"));
    worker.set(state => ({ ...state, jobs: [{ ...job, status: "accepted" }] }));
    await vi.waitFor(() => expect(worker.getState().jobs[0].status).toBe("open"));
    expect(expectedRevision).toBe(1);
  });

  it("keeps private orders when the same profile opens a worker link again", async () => {
    const room = "a".repeat(32);
    const snapshot = { ...fixture(), room };
    const [shared, privateOrder] = snapshot.jobs;
    values.set(WORKSPACE_KEY, JSON.stringify(snapshot));
    vi.stubGlobal("fetch", async () => Response.json({
      revision: 1, state: { ...snapshot, jobs: [shared], activeJobId: shared.id },
    }));
    const worker = store();
    expect(worker.enableSync(room).ok).toBe(true);
    await vi.waitFor(() => expect(worker.getSyncStatus()).toBe("live"));
    expect(worker.getState().jobs.map(job => job.id)).toEqual([shared.id, privateOrder.id]);
  });

  it("retries a pending approval against the saved room revision after reload", async () => {
    const room = "a".repeat(32);
    const snapshot = { ...fixture(), room };
    const [shared] = snapshot.jobs;
    values.set(WORKSPACE_KEY, JSON.stringify({
      ...snapshot,
      jobs: [{ ...shared, status: "accepted" }],
      sharedJobId: shared.id,
      pendingRoomWrite: { jobId: shared.id, revision: 4 },
    }));
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.method).toBe("PUT");
      const body = JSON.parse(String(init.body));
      expect(body.expectedRevision).toBe(4);
      expect(body.state.jobs[0].status).toBe("accepted");
      return Response.json({ revision: 5, state: body.state });
    });
    vi.stubGlobal("fetch", fetcher);
    const customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(values.get(WORKSPACE_KEY)!).pendingRoomWrite).toBeUndefined();
  });

  it("preserves room reconnect when an older tab saves a different active order", async () => {
    const room = "a".repeat(32);
    const saved = fixture();
    const [shared, privateOrder] = saved.jobs;
    values.set(WORKSPACE_KEY, JSON.stringify(saved));
    const oldTab = store();
    const customer = store();
    const snapshot = { ...saved, room, jobs: [shared], activeJobId: shared.id };
    const fetcher = vi.fn(async () => Response.json({ revision: 1, state: snapshot }));
    vi.stubGlobal("fetch", fetcher);
    expect(customer.enableSync(room, true, shared.id).ok).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    oldTab.set(state => ({ ...state, activeJobId: privateOrder.id }));
    expect(oldTab.isSharedOrder(shared.id)).toBe(true);
    const refreshed = store();
    expect(refreshed.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(refreshed.getSyncStatus()).toBe("live"));
    expect(refreshed.getState().activeJobId).toBe(shared.id);
    expect(fetcher).toHaveBeenLastCalledWith(
      `/api/rooms/${room}`,
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );
  });

  it("keeps an unsent approval when the room no longer exists", async () => {
    const room = "a".repeat(32);
    const saved = fixture();
    const [shared] = saved.jobs;
    values.set(WORKSPACE_KEY, JSON.stringify({
      ...saved,
      room,
      jobs: [{ ...shared, status: "accepted" }],
      sharedJobId: shared.id,
      pendingRoomWrite: { jobId: shared.id, revision: 4 },
    }));
    const revisions: number[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      revisions.push(JSON.parse(String(init.body)).expectedRevision);
      return Response.json({ revision: 0, state: null }, { status: 409 });
    });
    const customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("unavailable"));
    expect(customer.canUpdateOrder()).toBe(false);
    expect(customer.canUpdateOrder(shared.id)).toBe(false);
    expect(customer.canUpdateOrder("order-b")).toBe(true);
    expect(customer.hasPendingRoomWrite()).toBe(true);
    expect(customer.getState().jobs[0].status).toBe("accepted");
    const refreshed = store();
    expect(refreshed.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(refreshed.getSyncStatus()).toBe("unavailable"));
    expect(revisions).toEqual([4, 4]);
  });

  it("rejects a shared-order edit made while sync is off", () => {
    const room = "c".repeat(32);
    const saved = fixture();
    const [shared] = saved.jobs;
    values.set(WORKSPACE_KEY, JSON.stringify({ ...saved, room }));
    values.set(ROOM_SHARE_KEY, JSON.stringify({ room, jobId: shared.id }));
    const editor = store();
    expect(editor.getState().syncEnabled).toBe(false);
    expect(editor.isSharedOrder(shared.id)).toBe(true);
    expect(editor.canUpdateOrder(shared.id)).toBe(false);
    expect(() => editor.set((state) => ({
      ...state,
      jobs: state.jobs.map((job) => job.id === shared.id ? { ...job, title: "Changed offline" } : job),
    }))).toThrow(/sharing/i);
    expect(editor.getState().jobs.find((job) => job.id === shared.id)?.title).toBe(shared.title);
  });

  it("does not apply a shared-order broadcast while room sync is on", async () => {
    const room = "d".repeat(32);
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      return Response.json({ revision: (body?.expectedRevision ?? 0) + 1, generation: 3, state: body?.state ?? null });
    });
    vi.stubGlobal("fetch", fetcher);
    const owner = store();
    const base = fixture();
    const [shared] = base.jobs;
    owner.set((state) => ({ ...base, room: state.room, updatedAt: state.updatedAt }));
    expect(owner.enableSync(room, true, shared.id).ok).toBe(true);
    await vi.waitFor(() => expect(owner.getSyncStatus()).toBe("live"));
    const current = owner.getState();
    const broadcast = {
      ...current,
      updatedAt: current.updatedAt + 10,
      lastSpeaker: "worker",
      jobs: current.jobs.map((job) => job.id === shared.id ? { ...job, title: "From other tab", updatedAt: job.updatedAt + 10 } : job),
    };
    expect((owner as unknown as { applyRemote: (candidate: unknown) => boolean }).applyRemote(broadcast)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(owner.getState().jobs.find((job) => job.id === shared.id)?.title).toBe(shared.title);
    expect(owner.getState().lastSpeaker).toBe("worker");
  });

  it("accepts a room withdrawal instead of replaying the rejected write", async () => {
    const room = "e".repeat(32);
    const base = fixture();
    const [shared, privateOrder] = base.jobs;
    const serverJob = { ...shared, updatedAt: 100, status: "ringing" as const, title: "Server copy" };
    const localJob = { ...shared, updatedAt: 500, status: "accepted" as const, title: "Local newer" };
    values.set(WORKSPACE_KEY, JSON.stringify({ ...base, room, jobs: [localJob, privateOrder], activeJobId: shared.id }));
    values.set(ROOM_SHARE_KEY, JSON.stringify({
      room, jobId: shared.id, pending: { jobId: shared.id, revision: 1, generation: 4, job: localJob },
    }));
    const sent: number[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      sent.push(body.expectedRevision);
      return Response.json({
        revision: 2,
        generation: 4,
        state: { ...base, room, updatedAt: 100, jobs: [serverJob], activeJobId: shared.id },
      }, { status: 409 });
    });
    const customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    expect(customer.getState().jobs.find((job) => job.id === shared.id)?.title).toBe("Server copy");
    expect(customer.getState().jobs.some((job) => job.id === privateOrder.id)).toBe(true);
    expect(sent).toEqual([1]);
    expect(customer.hasPendingRoomWrite()).toBe(false);
  });

  it("resends an edit made after the room write started", async () => {
    const room = "e".repeat(32);
    const base = fixture();
    const [shared, privateOrder] = base.jobs;
    const serverJob = { ...shared, updatedAt: 100, status: "open" as const, title: "Withdrawn" };
    const localJob = { ...shared, updatedAt: 500, status: "accepted" as const, title: "Submitted approval" };
    values.set(WORKSPACE_KEY, JSON.stringify({ ...base, room, jobs: [localJob, privateOrder], activeJobId: shared.id }));
    values.set(ROOM_SHARE_KEY, JSON.stringify({
      room, jobId: shared.id, pending: { jobId: shared.id, revision: 1, generation: 4, job: localJob },
    }));
    const sent: number[] = [];
    let customer: WahiStore;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      sent.push(body.expectedRevision);
      if (sent.length === 1) {
        customer.set((state) => ({
          ...state,
          jobs: state.jobs.map((job) => job.id === shared.id ? { ...job, title: "Edited during send", updatedAt: job.updatedAt + 50 } : job),
        }));
        return Response.json({
          revision: 2,
          generation: 4,
          state: { ...base, room, updatedAt: 100, jobs: [serverJob], activeJobId: shared.id },
        }, { status: 409 });
      }
      expect(body.state.jobs[0].title).toBe("Edited during send");
      expect(body.state.jobs[0].status).toBe("open");
      expect(body.expectedRevision).toBe(2);
      expect(body.expectedGeneration).toBe(4);
      return Response.json({ revision: 3, generation: 4, state: body.state });
    });
    customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    expect(customer.getState().jobs.find((job) => job.id === shared.id)?.title).toBe("Edited during send");
    expect(customer.getState().jobs.find((job) => job.id === shared.id)?.status).toBe("open");
    expect(sent).toEqual([1, 2]);
  });

  it("keeps a later edit when a committed write loses its acknowledgement", async () => {
    const room = "e".repeat(32);
    const base = fixture();
    const [shared, privateOrder] = base.jobs;
    const editA = { ...shared, updatedAt: 500, status: "accepted" as const, title: "Edit A" };
    values.set(WORKSPACE_KEY, JSON.stringify({ ...base, room, jobs: [editA, privateOrder], activeJobId: shared.id }));
    values.set(ROOM_SHARE_KEY, JSON.stringify({
      room, jobId: shared.id, pending: { jobId: shared.id, revision: 4, generation: 4, job: editA },
    }));
    const sent: Array<{ revision: number; title: string }> = [];
    let customer: WahiStore;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      sent.push({ revision: body.expectedRevision, title: body.state.jobs[0].title });
      if (sent.length === 1) {
        customer.set((state) => ({
          ...state,
          jobs: state.jobs.map((job) => job.id === shared.id ? { ...job, title: "Edit B", updatedAt: job.updatedAt + 50 } : job),
        }));
        throw new Error("acknowledgement lost");
      }
      if (sent.length === 2) {
        expect(body.state.jobs[0].title).toBe("Edit B");
        return Response.json({
          revision: 5,
          generation: 4,
          state: { ...base, room, updatedAt: 500, jobs: [editA], activeJobId: shared.id },
        }, { status: 409 });
      }
      expect(body.expectedRevision).toBe(5);
      expect(body.state.jobs[0].title).toBe("Edit B");
      expect(body.state.jobs[0].status).toBe("accepted");
      return Response.json({ revision: 6, generation: 4, state: body.state });
    });
    customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("error"));
    customer.republish();
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    expect(customer.getState().jobs.find((job) => job.id === shared.id)?.title).toBe("Edit B");
    expect(customer.getState().jobs.find((job) => job.id === shared.id)?.status).toBe("accepted");
    expect(sent.map((item) => item.revision)).toEqual([4, 4, 5]);
  });

  it("does not replay a stale write onto a recreated room", async () => {
    const room = "f".repeat(32);
    const base = fixture();
    const [shared, privateOrder] = base.jobs;
    const serverJob = { ...shared, updatedAt: 100, status: "open" as const, title: "New room" };
    const localJob = { ...shared, updatedAt: 900, status: "accepted" as const, title: "Stale local" };
    values.set(WORKSPACE_KEY, JSON.stringify({ ...base, room, jobs: [localJob, privateOrder], activeJobId: shared.id }));
    values.set(ROOM_SHARE_KEY, JSON.stringify({
      room, jobId: shared.id, pending: { jobId: shared.id, revision: 1, generation: 1, job: localJob },
    }));
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.expectedGeneration).toBe(1);
      return Response.json({
        revision: 1,
        generation: 9,
        state: { ...base, room, updatedAt: 100, jobs: [serverJob], activeJobId: shared.id },
      }, { status: 409 });
    });
    vi.stubGlobal("fetch", fetcher);
    const customer = store();
    expect(customer.resumeSync()).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(customer.getState().jobs.find((job) => job.id === shared.id)?.title).toBe("New room");
    expect(customer.getLoadWarning()).toMatch(/recreated/i);
    expect(customer.hasPendingRoomWrite()).toBe(false);
  });

  it("rejects a 51st saved order before replacing the workspace", () => {
    const [template] = fixture().jobs;
    const jobs = Array.from({ length: 50 }, (_, index) => ({
      ...template,
      id: `job-${index}`,
      clauses: template.clauses.map((clause) => ({ ...clause })),
    }));
    const local = store();
    local.set((state) => ({ ...state, jobs, activeJobId: jobs[0].id }));
    expect(() => local.set((state) => ({
      ...state,
      jobs: [...state.jobs, { ...template, id: "extra", clauses: template.clauses.map((clause) => ({ ...clause })) }],
    }))).toThrow(/50/);
    expect(local.getState().jobs).toHaveLength(50);
    expect(JSON.parse(values.get(WORKSPACE_KEY)!).jobs).toHaveLength(50);
  });

  it("rejects a saved order whose agreement history is not six clauses", () => {
    const saved = fixture();
    const broken = {
      ...saved,
      jobs: saved.jobs.map((job, index) => index === 0
        ? { ...job, previousAgreement: { clauses: "invalid", lang: "hi" }, proposal: "not-a-clause" }
        : job),
    };
    values.set(WORKSPACE_KEY, JSON.stringify(broken));
    const loaded = store();
    expect(loaded.getState().jobs).toHaveLength(0);
    expect(loaded.getLoadWarning()).toMatch(/could not be read/i);
  });

  it("keeps a saved order that includes a previous agreement and a proposal", () => {
    const saved = fixture();
    const [job] = saved.jobs;
    const next = {
      ...saved,
      jobs: [{ ...job, previousAgreement: { clauses: job.clauses, lang: job.lang, acceptedAt: 1 }, proposal: job.clauses[0] }, ...saved.jobs.slice(1)],
    };
    values.set(WORKSPACE_KEY, JSON.stringify(next));
    expect(store().getState().jobs).toHaveLength(saved.jobs.length);
  });

  it("ignores a room miss that was already in flight when the write succeeded", async () => {
    const room = "b".repeat(32);
    const [job] = fixture().jobs;
    const snapshot = { ...fixture(), room, jobs: [job], activeJobId: job.id, updatedAt: 50 };
    let releaseMiss: (value: Response) => void = () => {};
    let gets = 0;
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return Response.json({ revision: body.expectedRevision + 1, generation: 7 });
      }
      gets += 1;
      if (gets === 1) return Response.json({ revision: 1, generation: 7, state: snapshot });
      return new Promise<Response>((resolve) => { releaseMiss = resolve; });
    });
    const customer = store();
    expect(customer.enableSync(room).ok).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    customer.republish();
    await vi.waitFor(() => expect(gets).toBe(2));
    customer.set((state) => ({
      ...state,
      jobs: state.jobs.map((item) => item.id === job.id ? { ...item, title: "Saved after lookup" } : item),
    }));
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    releaseMiss(new Response(null, { status: 404 }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(customer.getSyncStatus()).toBe("live");
    expect(customer.getState().jobs.find((item) => item.id === job.id)?.title).toBe("Saved after lookup");
  });

  it("marks the room unavailable when the current lookup finds no room", async () => {
    const room = "c".repeat(32);
    const [job] = fixture().jobs;
    const snapshot = { ...fixture(), room, jobs: [job], activeJobId: job.id, updatedAt: 50 };
    let releaseMiss: (value: Response) => void = () => {};
    let gets = 0;
    vi.stubGlobal("fetch", async () => {
      gets += 1;
      if (gets === 1) return Response.json({ revision: 1, generation: 7, state: snapshot });
      return new Promise<Response>((resolve) => { releaseMiss = resolve; });
    });
    const customer = store();
    expect(customer.enableSync(room).ok).toBe(true);
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("live"));
    customer.republish();
    await vi.waitFor(() => expect(gets).toBe(2));
    releaseMiss(new Response(null, { status: 404 }));
    await vi.waitFor(() => expect(customer.getSyncStatus()).toBe("unavailable"));
  });

  it("does not leave room sync stuck when a write never finishes", async () => {
    vi.useFakeTimers();
    try {
      const room = "a".repeat(32);
      const [job] = fixture().jobs;
      let puts = 0;
      vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
        if (init?.method !== "PUT") return Promise.resolve(Response.json({ revision: 1, generation: 1, state: null }));
        puts += 1;
        if (puts === 1) {
          return new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => {
              reject(new DOMException("The operation was aborted.", "AbortError"));
            });
          });
        }
        const body = JSON.parse(String(init.body));
        return Promise.resolve(Response.json({ revision: body.expectedRevision + 1, generation: 2 }));
      });
      const customer = store();
      customer.set((state) => ({ ...fixture(), room: state.room, jobs: [job], activeJobId: job.id }));
      expect(customer.enableSync(room, true, job.id).ok).toBe(true);
      await vi.advanceTimersByTimeAsync(8000);
      expect(customer.getSyncStatus()).toBe("error");
      expect(customer.hasPendingRoomWrite()).toBe(true);
      await vi.advanceTimersByTimeAsync(2500);
      expect(customer.getSyncStatus()).toBe("live");
      expect(puts).toBe(2);
      customer.disableSync();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps saved orders when a room job would exceed the 50 order limit", () => {
    const room = "a".repeat(32);
    const [template] = fixture().jobs;
    const jobs = Array.from({ length: 50 }, (_, index) => ({
      ...template,
      id: `job-${index}`,
      clauses: template.clauses.map((clause) => ({ ...clause })),
    }));
    const local = store();
    local.set((state) => ({ ...state, room, jobs, activeJobId: jobs[0].id }));
    const remoteJob = { ...template, id: "room-job", clauses: template.clauses.map((clause) => ({ ...clause })) };
    const remote = { ...local.getState(), room, jobs: [remoteJob], activeJobId: remoteJob.id, updatedAt: local.getState().updatedAt + 5 };
    const receive = (local as unknown as { receiveRoom: (data: unknown, roomName: string) => boolean }).receiveRoom.bind(local);
    const snapshot = { revision: 2, generation: 1, state: remote };
    expect(receive(snapshot, room)).toBe(false);
    expect(receive(snapshot, room)).toBe(false);
    expect(local.getState().jobs).toHaveLength(50);
    expect(local.getState().jobs.some((job) => job.id === "room-job")).toBe(false);
    expect(local.getLoadWarning()).toMatch(/50/);
  });

  it("keeps another owner tab's unsent room edit when a broadcast arrives", async () => {
    const room = "c".repeat(32);
    const base = fixture();
    const [shared, privateOrder] = base.jobs;
    let puts = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (init?.method === "PUT") {
        puts += 1;
        if (puts > 1) await gate;
        return Response.json({
          revision: (body?.expectedRevision ?? 0) + 1,
          generation: 7,
          state: body?.state,
        });
      }
      const current = JSON.parse(values.get(WORKSPACE_KEY) ?? "null");
      const sharedJob = current?.jobs?.find((job: { id: string }) => job.id === shared.id) ?? shared;
      return Response.json({
        revision: 1,
        generation: 7,
        state: { ...base, room, updatedAt: current?.updatedAt ?? base.updatedAt, jobs: [sharedJob], activeJobId: shared.id },
      });
    });
    try {
      const owner = store();
      owner.set((state) => ({ ...base, room: state.room, updatedAt: state.updatedAt }));
      expect(owner.enableSync(room, true, shared.id).ok).toBe(true);
      await vi.waitFor(() => expect(owner.getSyncStatus()).toBe("live"));
      const other = store();
      expect(other.resumeSync()).toBe(true);
      await vi.waitFor(() => expect(other.getSyncStatus()).toBe("live"));
      const before = other.getState().jobs.find((job) => job.id === shared.id)?.title;
      owner.set((state) => ({
        ...state,
        lastSpeaker: "worker",
        jobs: state.jobs.map((job) => job.id === shared.id ? { ...job, title: "Edited while sending" } : job),
      }));
      expect(other.getState().lastSpeaker).toBe("worker");
      expect(other.getState().jobs.find((job) => job.id === shared.id)?.title).toBe(before);
      const share = JSON.parse(values.get(ROOM_SHARE_KEY) ?? "null");
      expect(share.pending?.job?.title).toBe("Edited while sending");
      const reloaded = store();
      expect(reloaded.getState().jobs.find((job) => job.id === shared.id)?.title).toBe("Edited while sending");
      expect(reloaded.getState().jobs.some((job) => job.id === privateOrder.id)).toBe(true);
    } finally {
      release?.();
    }
  });

});
