import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WahiEngine } from "./engine";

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

beforeEach(() => {
  vi.useFakeTimers();
  mic.allowed = true;
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { location: { search: "" } }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("saved orders", () => {
  it("starts empty, creates custom orders, accepts typed changes, and handles worker decline", async () => {
    const ws = new WahiEngine("stage");
    ws.toggleSilentReadback(true);
    expect(ws.getSnapshot().state.jobs).toHaveLength(0);
    await ws.bol();
    expect(ws.getSnapshot().view.phase).toBe("error");

    const id = ws.createMemory({
      customerName: "Ananya",
      workerName: "Ramesh",
      title: "Wedding lehenga",
      lang: "en",
      clauses: [
        { id: "garment", value: "Green lehenga" },
        { id: "fit", value: "Waist fitted" },
        { id: "colour", value: "Green" },
        { id: "place", value: "Sector 14, behind Park" },
        { id: "time", value: "6 pm" },
        { id: "person", value: "Ramesh picks up" },
      ],
    });
    expect(ws.getSnapshot().state.jobs).toHaveLength(1);
    expect(ws.getSnapshot().view.jobId).toBe(id);

    const submitFlow = ws.submitText("Ramesh ko mat bhejna, Suresh ko bhejna, tomorrow 4:30 pm");
    await vi.advanceTimersByTimeAsync(1);
    expect(ws.getSnapshot().view.phase).toBe("speaking");
    await ws.submitText("yes");
    expect(ws.getSnapshot().state.jobs[0].status).toBe("open");
    await vi.advanceTimersByTimeAsync(60000);
    expect(ws.getSnapshot().view.phase).toBe("confirm");
    await ws.submitText("yes send it");
    await vi.advanceTimersByTimeAsync(10000);
    await submitFlow;
    const sentJob = ws.getSnapshot().state.jobs[0];
    expect(sentJob.status).toBe("ringing");
    expect(sentJob.clauses.find(c => c.id === "person")?.value).toMatch(/Suresh comes, not Ramesh/i);
    expect(sentJob.clauses.find(c => c.id === "time")?.value).toBe("Kal 4:30 pm");

    ws.declineCall(id);
    expect(ws.getSnapshot().state.jobs[0].status).toBe("open");
    expect(ws.getSnapshot().state.jobs[0].workerNote).toMatch(/Ramesh/i);
    expect(ws.getSnapshot().state.jobs[0].clauses.find(c => c.id === "time")?.value).toBe("6 pm");

    // Inline clause edit preserves full address and re-arms typed confirmation immediately.
    const edited = await ws.editClause("place", "MG Road, near Metro Gate 2");
    expect(edited).toBe(true);
    expect(ws.getSnapshot().view.draft?.find(c => c.id === "place")?.value).toBe("MG Road, near Metro Gate 2");
    await vi.advanceTimersByTimeAsync(60000);
    await ws.submitText("theek hai na");
    await vi.advanceTimersByTimeAsync(10000);
    expect(ws.getSnapshot().state.jobs[0].status).toBe("ringing");
    // Worker can answer and interrupt readback immediately via typed correction.
    const answerFlow = ws.answerCall(id);
    expect(ws.getSnapshot().state.jobs[0].status).toBe("in_call");
    expect(ws.getSnapshot().view.workerTalking).toBe(true);
    const workerReplyFlow = ws.workerReply("kal 5 pm");
    await vi.advanceTimersByTimeAsync(15000);
    await Promise.allSettled([answerFlow, workerReplyFlow]);
    const proposedJob = ws.getSnapshot().state.jobs[0];
    expect(proposedJob.status).toBe("review");
    expect(proposedJob.proposal?.value).toBe("Kal 5 pm");
    expect(proposedJob.clauses.find(c => c.id === "time")?.value).toBe("6 pm");
    ws.respondToProposal(id, true);
    const finalJob = ws.getSnapshot().state.jobs[0];
    expect(finalJob.status).toBe("accepted");
    expect(finalJob.clauses.find(c => c.id === "time")?.value).toBe("Kal 5 pm");
    expect(finalJob.clauses.find(c => c.id === "time")?.changed).toBe(true);
    ws.destroy();
  });

  it("falls back to visual prompts in workspace mode when speech playback fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    const ws = new WahiEngine("stage");
    ws.toggleSilentReadback(false);
    const id = ws.createMemory({
      customerName: "Ananya",
      workerName: "Ramesh",
      title: "Wedding blouse",
      lang: "en",
      clauses: [
        { id: "garment", value: "Green blouse" },
        { id: "fit", value: "Waist fitted" },
        { id: "colour", value: "Green" },
        { id: "place", value: "Sector 14" },
        { id: "time", value: "6 pm" },
        { id: "person", value: "Ramesh picks up" },
      ],
    });
    const submitFlow = ws.submitText("yellow colour");
    await vi.advanceTimersByTimeAsync(60000);
    await ws.submitText("yes send it");
    await vi.advanceTimersByTimeAsync(10000);
    await submitFlow;
    const snap = ws.getSnapshot();
    expect(snap.view.error).toBeNull();
    expect(snap.flags.muteTts).toBe(true);
    expect(snap.state.jobs.find(j => j.id === id)?.status).toBe("ringing");
    ws.destroy();
  });

  it("surfaces the next ringing order immediately when an active call ends", async () => {
    const ws = new WahiEngine("worker");
    ws.toggleSilentReadback(true);
    const idA = ws.createMemory({
      customerName: "Ananya",
      workerName: "Ramesh",
      title: "Job A",
      lang: "en",
      clauses: [
        { id: "garment", value: "Green blouse" },
        { id: "fit", value: "Fitted" },
        { id: "colour", value: "Green" },
        { id: "place", value: "Street 1" },
        { id: "time", value: "5 pm" },
        { id: "person", value: "Ramesh comes" },
      ],
    });
    const idB = ws.createMemory({
      customerName: "Meera",
      workerName: "Ramesh",
      title: "Job B",
      lang: "en",
      clauses: [
        { id: "garment", value: "Blue kurta" },
        { id: "fit", value: "Loose" },
        { id: "colour", value: "Blue" },
        { id: "place", value: "Street 2" },
        { id: "time", value: "6 pm" },
        { id: "person", value: "Ramesh comes" },
      ],
    });
    const jobA = ws.getSnapshot().state.jobs.find(j => j.id === idA)!;
    const jobB = ws.getSnapshot().state.jobs.find(j => j.id === idB)!;
    const internal = ws as unknown as { updateJob: (job: typeof jobA) => void };
    internal.updateJob({ ...jobA, status: "ringing", updatedAt: jobA.updatedAt + 1 });
    const answerA = ws.answerCall(idA);
    internal.updateJob({ ...jobB, status: "ringing", updatedAt: jobA.updatedAt + 2 });
    const acceptA = ws.workerReply("haan");
    await vi.advanceTimersByTimeAsync(15000);
    await Promise.allSettled([answerA, acceptA]);

    const afterA = ws.getSnapshot();
    expect(afterA.state.jobs.find(j => j.id === idA)?.status).toBe("accepted");
    expect(afterA.view.callPhase).toBe("ringing");
    expect(afterA.view.workerJobId).toBe(idB);

    // Declining B when nothing else is ringing keeps the ended call screen.
    ws.declineCall(idB);
    const afterB = ws.getSnapshot();
    expect(afterB.view.callPhase).toBe("ended");
    expect(afterB.view.workerJobId).toBe(idB);
    ws.destroy();
  });

  it("does not decline another order when the requested call is already gone", () => {
    const ws = new WahiEngine("worker");
    ws.toggleSilentReadback(true);
    const idA = ws.createMemory({
      customerName: "Ananya", workerName: "Ramesh", title: "Job A", lang: "en",
      clauses: [
        { id: "garment", value: "Green blouse" }, { id: "fit", value: "Fitted" },
        { id: "colour", value: "Green" }, { id: "place", value: "Street 1" },
        { id: "time", value: "5 pm" }, { id: "person", value: "Ramesh comes" },
      ],
    });
    const idB = ws.createMemory({
      customerName: "Meera", workerName: "Ramesh", title: "Job B", lang: "en",
      clauses: [
        { id: "garment", value: "Blue kurta" }, { id: "fit", value: "Loose" },
        { id: "colour", value: "Blue" }, { id: "place", value: "Street 2" },
        { id: "time", value: "6 pm" }, { id: "person", value: "Ramesh comes" },
      ],
    });
    const internal = ws as unknown as { updateJob: (job: { id: string; status: string }) => void };
    const jobA = ws.getSnapshot().state.jobs.find(j => j.id === idA)!;
    const jobB = ws.getSnapshot().state.jobs.find(j => j.id === idB)!;
    internal.updateJob({ ...jobA, status: "ringing" });
    internal.updateJob({ ...jobB, status: "in_call" });
    ws.declineCall("missing-order");
    const snap = ws.getSnapshot();
    expect(snap.state.jobs.find(j => j.id === idA)?.status).toBe("ringing");
    expect(snap.state.jobs.find(j => j.id === idB)?.status).toBe("in_call");
    ws.destroy();
  });

  it("resets the conversation when another view accepts the order", async () => {
    const ws = new WahiEngine("stage");
    ws.toggleSilentReadback(true);
    const id = ws.createMemory({
      customerName: "Ananya", workerName: "Ramesh", title: "Job A", lang: "en",
      clauses: [
        { id: "garment", value: "Green blouse" }, { id: "fit", value: "Fitted" },
        { id: "colour", value: "Green" }, { id: "place", value: "Street 1" },
        { id: "time", value: "5 pm" }, { id: "person", value: "Ramesh comes" },
      ],
    });
    const internal = ws as unknown as { updateJob: (job: { id: string; status: string; acceptedAt?: number }) => void };
    internal.updateJob({ ...ws.getSnapshot().state.jobs[0], status: "ringing" });
    const answer = ws.answerCall(id);
    expect(ws.getSnapshot().view.phase).toBe("speaking");
    const current = ws.getSnapshot().state.jobs[0];
    internal.updateJob({ ...current, status: "accepted", acceptedAt: Date.now() });
    const snap = ws.getSnapshot();
    expect(snap.view.callPhase).toBe("ended");
    expect(snap.view.phase).toBe("done");
    expect(snap.view.listeningFor).toBeNull();
    await vi.advanceTimersByTimeAsync(15000);
    await Promise.allSettled([answer]);
    expect(ws.getSnapshot().view.phase).not.toBe("speaking");
    ws.destroy();
  });
});
