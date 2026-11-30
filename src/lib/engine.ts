import { EN, P } from "../data/script";
import type {
  Clause,
  ClauseId,
  EngineSnapshot,
  EngineView,
  Job,
  JobStatus,
  Language,
  MemoryInput,
  WahiState,
} from "../types";
import {
  applyCorrection,
  colourMentions,
  detectAmbiguity,
  detectLanguage,
  isCancellation,
  isConfirm,
  isRejection,
  isSameClause,
  parseJobChoice,
  parseOrder,
  parseSpeaker,
  isSendRefusal,
  spokenFor,
  type ParseContext,
  type ParsedOrder,
} from "./parse";
import { listen, ListenError, speechSupported, type ListenHandle, type ListenResult } from "./listen";
import { blendProfiles, compareProfiles, MicMonitor } from "./mic";
import { initVoices, speak, voiceSummary, type SpeakHandle } from "./speech";
import { WahiStore } from "./store";
import { makeClause, roomCode } from "../data/seed";
import { speechErrorMessage } from "./speech-errors";

export type EngineRole = "stage" | "customer" | "worker";

/** The readback order is the spec's order, not the storage order. */
export const READBACK: ClauseId[] = ["garment", "fit", "colour", "place", "time", "person"];

const DEFAULT_FLAGS = { muteTts: false };

const VOICE_MATCH_LIMIT = 0.82;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function copy(lang: Language, key: keyof typeof P): string {
  return lang === "en" ? EN[key] : P[key];
}

function initialView(storageWarning: string | null = null): EngineView {
  return {
    phase: "idle",
    transcript: "",
    customerTranscript: "",
    workerTranscript: "",
    prompt: null,
    activeClause: null,
    draft: null,
    jobTitle: null,
    jobId: null,
    listeningFor: null,
    error: null,
    note: null,
    storageWarning,
    micLevel: 0,
    micReady: false,
    unsupported: !speechSupported(),
    queued: false,
    workerTalking: false,
    workerLine: null,
    callSeconds: 0,
    callPhase: "none",
    workerJobId: null,
    voiceName: null,
    voiceLang: null,
    lang: "hi",
  };
}

function timePhrase(clause: Clause, lang: Language): string {
  const raw = (lang === "en" ? clause.spokenEn : clause.spokenHi)
    .replace(/[।.]\s*$/, "")
    .trim();
  if (lang === "en") return `Okay, ${raw.toLowerCase()}.`;
  return `ठीक है, ${raw}।`;
}

export class WahiEngine {
  readonly role: EngineRole;
  private store: WahiStore;
  private mic = new MicMonitor();
  private view: EngineView;
  private flags = { ...DEFAULT_FLAGS };
  private snapshot: EngineSnapshot;
  private listeners = new Set<() => void>();

  private runId = 0;
  private destroyed = false;
  private readClauses = new Set<ClauseId>();
  private draftRevision: number | null = null;
  private draftJobId: string | null = null;
  private workerReview: Job | null = null;
  private semanticRetries = 0;
  private draft: Clause[] | null = null;
  private activeJobId: string | null = null;
  private lang: Language = "hi";
  private inputLanguage: Language | null = null;
  private autoInputLanguage = false;
  private speakHandle: SpeakHandle | null = null;
  private listenHandle: ListenHandle | null = null;
  private textSubmitResolver: ((text: string) => void) | null = null;
  private inputModeTyped = false;
  private events: Array<{ id: number; text: string; at: number }> = [];
  private eventId = 0;
  private callTimer: ReturnType<typeof setInterval> | null = null;
  private unsubscribe: (() => void) | null = null;
  private unsubscribeStatus: (() => void) | null = null;
  private lastLevel = 0;
  private lastLevelAt = 0;

  constructor(role: EngineRole = "stage") {
    this.role = role;
    this.store = new WahiStore();
    this.view = initialView(this.store.getLoadWarning());
    this.snapshot = {
      view: this.view,
      state: this.store.getState(),
      flags: this.flags,
      syncStatus: this.store.getSyncStatus(),
      roomJobId: this.store.getRoomJobId(),
      roomWritePending: this.store.hasPendingRoomWrite(),
      role,
      autoInputLanguage: false,
      events: [],
    };

    this.applyUrl();

    const state = this.store.getState();
    const active = state.jobs.find((j) => j.id === state.activeJobId) ?? state.jobs[0];
    if (active) {
      this.activeJobId = active.id;
      this.view.jobTitle = active.title;
      this.view.jobId = active.id;
      this.view.lang = active.lang ?? "hi";
      this.lang = this.view.lang;
    }
    this.view.queued = state.jobs.some((j) => j.status === "queued");
    if (typeof navigator !== "undefined" && navigator.onLine !== false) {
      this.flushQueue();
    }
    this.syncWorker(this.store.getState());

    this.unsubscribe = this.store.subscribe((next) => {
      const warning = this.store.getLoadWarning();
      if (warning) this.view.storageWarning = warning;
      this.view.queued = next.jobs.some((j) => j.status === "queued");
      this.syncActiveSelection(next);
      this.syncWorker(next);
      this.emit();
    });

    this.unsubscribeStatus = this.store.subscribeStatus((status) => {
      const warning = this.store.getLoadWarning();
      if (warning) this.view.storageWarning = warning;
      if (status === "live") this.flushQueue();
      this.emit();
    });

    this.mic.setLevelHandler((level) => {
      this.view.micLevel = level;
      const now = Date.now();
      if (Math.abs(level - this.lastLevel) > 0.035 || now - this.lastLevelAt > 120) {
        this.lastLevel = level;
        this.lastLevelAt = now;
        this.emit();
      }
    });

    if (typeof window !== "undefined") {
      window.addEventListener("online", this.onOnline);
      window.addEventListener("offline", this.onOffline);
    }

    void initVoices().then(() => {
      if (this.destroyed) return;
      const voice = voiceSummary();
      this.setView({ voiceName: voice?.name ?? null, voiceLang: voice?.lang ?? null });
    });

    this.emit();
  }

  /* ---------------------------------------------------------------- *
   * Subscriptions
   * ---------------------------------------------------------------- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): EngineSnapshot => this.snapshot;

  destroy = (): void => {
    this.destroyed = true;
    this.cancel();
    this.mic.stop();
    this.stopCallTimer();
    this.unsubscribe?.();
    this.unsubscribeStatus?.();
    this.store.destroy();
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.onOnline);
      window.removeEventListener("offline", this.onOffline);
    }
    this.listeners.clear();
  };

  /* ---------------------------------------------------------------- *
   * Public workspace & memory controls
   * ---------------------------------------------------------------- */

  /** Save an existing agreement supplied by the customer, never an invented seed. */
  createMemory = (input: MemoryInput): string => {
    this.assertManageable();
    if (this.store.getSharedJobId()) throw new Error("Disconnect the current room before creating a new order.");
    const text = (value: string, label: string, max = 120) => {
      if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
        throw new Error(`${label} must contain 1–${max} characters.`);
      }
      return value.trim();
    };
    const customerName = text(input.customerName, "Customer name", 80);
    const workerName = text(input.workerName, "Worker / tailor name", 80);
    const title = text(input.title, "Order name");
    if (!["hi", "en"].includes(input.lang)) throw new Error("Choose Hindi or English for this agreement.");
    if (
      !Array.isArray(input.clauses) ||
      input.clauses.length !== READBACK.length ||
      new Set(input.clauses.map((clause) => clause.id)).size !== READBACK.length ||
      input.clauses.some((clause) => !READBACK.includes(clause.id))
    ) {
      throw new Error("Supply each of the six order details once.");
    }
    const state = this.store.getState();
    if (state.jobs.length >= 50) throw new Error("This workspace supports up to 50 saved orders. Remove an old order first.");
    const id = crypto.randomUUID();
    const owner =
      state.jobs.find((job) => job.customerName.toLocaleLowerCase() === customerName.toLocaleLowerCase())?.owner ??
      crypto.randomUUID();
    const job: Job = {
      id,
      owner,
      customerName,
      workerName,
      title,
      lang: input.lang,
      status: "open",
      updatedAt: Date.now(),
      clauses: READBACK.map((clauseId) => {
        const value = text(input.clauses.find((clause) => clause.id === clauseId)!.value, "Order detail", 300);
        return makeClause(clauseId, value, value, value);
      }),
    };
    this.store.set((current) => ({ ...current, jobs: [...current.jobs, job], activeJobId: id, lastSpeaker: owner }));
    this.selectMemory(id);
    this.log(`Saved agreement · ${title}`);
    return id;
  };

  updateMemory = (id: string, input: MemoryInput): void => {
    this.assertManageable();
    if (this.store.isSharedOrder(id)) throw new Error("Disconnect this order before editing its saved details.");
    const state = this.store.getState();
    const existing = state.jobs.find((j) => j.id === id);
    if (!existing) throw new Error("That saved order is no longer available.");
    if (existing.status !== "open" || existing.workerNote) {
      throw new Error("Keep this agreement intact. Use a new change and send it for approval.");
    }
    const text = (value: string, label: string, max = 120) => {
      if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
        throw new Error(`${label} must contain 1–${max} characters.`);
      }
      return value.trim();
    };
    const customerName = text(input.customerName, "Customer name", 80);
    const workerName = text(input.workerName, "Worker / tailor name", 80);
    const title = text(input.title, "Order name");
    const owner =
      state.jobs.find((job) => job.customerName.toLocaleLowerCase() === customerName.toLocaleLowerCase())?.owner ??
      existing.owner;
    const updated: Job = {
      ...existing,
      owner,
      customerName,
      workerName,
      title,
      lang: input.lang,
      workerNote: null,
      clauses: READBACK.map((clauseId) => {
        const value = text(input.clauses.find((clause) => clause.id === clauseId)!.value, "Order detail", 300);
        return makeClause(clauseId, value, value, value);
      }),
    };
    this.updateJob(updated);
    this.selectMemory(id);
    this.log(`Updated baseline · ${title}`);
  };

  selectMemory = (id: string): void => {
    this.assertManageable();
    const sharedJobId = this.store.getSharedJobId();
    if (sharedJobId && id !== sharedJobId) throw new Error("Disconnect the current room to select another order.");
    const job = this.store.getState().jobs.find((candidate) => candidate.id === id);
    if (!job) throw new Error("That saved order is no longer available.");
    this.cancelConversation();
    this.activeJobId = id;
    this.lang = this.inputLanguage = job.lang;
    this.store.set((state) => ({ ...state, activeJobId: id, lastSpeaker: job.owner }));
    this.setView({ jobId: id, jobTitle: job.title, lang: job.lang, note: job.workerNote ?? null });
  };

  deleteMemory = (id: string): void => {
    this.assertManageable();
    if (this.store.isSharedOrder(id)) throw new Error("Disconnect the current room before removing its order.");
    const state = this.store.getState();
    const job = state.jobs.find((candidate) => candidate.id === id);
    if (!job) return;
    if (["queued", "ringing", "in_call", "review"].includes(job.status)) {
      throw new Error("Finish or cancel this pending order before removing it.");
    }
    this.cancelConversation();
    const jobs = state.jobs.filter((candidate) => candidate.id !== id);
    const activeJobId = state.activeJobId === id ? jobs[0]?.id ?? null : state.activeJobId;
    this.store.set((current) => ({ ...current, jobs, activeJobId }));
    this.activeJobId = activeJobId;
    const active = jobs.find((candidate) => candidate.id === activeJobId);
    this.setView({ jobId: activeJobId, jobTitle: active?.title ?? null, draft: null });
  };

  dismissStorageWarning = (): void => {
    this.store.clearLoadWarning();
    this.setView({ storageWarning: null });
  };

  cancelConversation = (): void => {
    this.cancel();
    this.stopCallTimer();
    this.draft = null;
    this.draftJobId = null;
    this.draftRevision = null;
    this.readClauses.clear();
    this.setView({
      ...initialView(this.store.getLoadWarning()),
      jobId: this.activeJobId,
      jobTitle: this.job()?.title ?? null,
      lang: this.lang,
    });
    this.syncWorker(this.store.getState());
    this.emit();
  };

  private assertManageable(): void {
    if (!["idle", "done", "error"].includes(this.view.phase) || ["ringing", "in_call"].includes(this.view.callPhase)) {
      throw new Error("Finish or cancel the current conversation first.");
    }
  }

  /* ---------------------------------------------------------------- *
   * Customer & shared controls
   * ---------------------------------------------------------------- */

  setLanguage = (lang: Language | "auto"): void => {
    if (!["idle", "done", "error"].includes(this.view.phase)) return;
    this.autoInputLanguage = lang === "auto";
    if (lang === "auto") {
      this.inputLanguage = null;
      this.emit();
      return;
    }
    this.inputLanguage = lang;
    this.lang = lang;
    this.setView({ lang });
  };

  toggleSilentReadback = (muted: boolean): void => {
    if (this.speakHandle) return;
    this.flags = { ...this.flags, muteTts: muted };
    this.emit();
  };

  bol = async (): Promise<void> => {
    if (this.role === "worker") return;
    if (this.view.phase === "confirm") {
      await this.sendFromButton();
      return;
    }
    if (this.view.phase === "sent" || this.view.phase === "queued") {
      this.toIdle();
      return;
    }
    if (this.view.phase === "speaking") {
      this.bargeInNow();
      return;
    }
    if (this.view.phase === "listening" || this.view.phase === "repair") {
      this.listenHandle?.stop();
      return;
    }
    this.inputModeTyped = false;
    await this.startFlow();
  };

  /** Submit typed text into the exact same voice conversation state machine. */
  submitText = async (raw: string): Promise<void> => {
    if (this.role === "worker") return;
    const text = raw.trim();
    if (!text) return;

    if (["speaking", "confirm"].includes(this.view.phase) && isCancellation(text)) {
      this.log("Customer cancelled the change");
      this.toIdle();
      return;
    }
    if (this.view.phase === "speaking" && isConfirm(text)) {
      this.setView({ note: "Wait for the review prompt before confirming." });
      return;
    }

    if (this.textSubmitResolver && this.view.listeningFor !== "worker") {
      const resolve = this.textSubmitResolver;
      this.textSubmitResolver = null;
      this.stopListening();
      resolve(text);
      return;
    }

    // If user types while readback is speaking, interrupt cleanly and process their typed change/confirmation.
    if (this.view.phase === "speaking" || this.view.phase === "confirm") {
      this.inputModeTyped = true;
      const run = ++this.runId;
      this.speakHandle?.cancel();
      this.speakHandle = null;
      this.mic.disarmBargeIn();
      this.mic.clearSilence();
      this.setCustomerTranscript(text);
      if (isConfirm(text)) {
        await this.send(run);
        return;
      }
      if (isSendRefusal(text, this.draft ?? [], this.parseContext(this.job()))) {
        this.log("Customer refused to send the order");
        await this.say(copy(this.lang, "noProblem"), run);
        if (run !== this.runId) return;
        this.toIdle();
        return;
      }
      await this.afterOrder(text, null, run);
      return;
    }

    if (["idle", "done", "error"].includes(this.view.phase)) {
      this.inputModeTyped = true;
      await this.startFlow(text);
    }
  };

  /** Direct tap-to-edit on any single clause of the agreed order. */
  editClause = async (id: ClauseId, rawText: string): Promise<boolean> => {
    if (this.role === "worker") return false;
    const text = rawText.trim();
    if (!text || text.length > 300) return false;
    if (["ringing", "in_call"].includes(this.view.callPhase)) return false;
    if (["queued", "ringing", "in_call", "review"].includes(this.job()?.status ?? "")) return false;

    const currentJob = this.job();
    if (!currentJob) return false;
    // A draft from before the worker accepted this order still has the old revision.
    if (!this.draft || this.draftJobId !== currentJob.id || this.draftRevision !== currentJob.updatedAt) {
      this.selectJob(currentJob.id);
    }
    if (!this.draft) return false;

    const job = this.job();
    const target = this.draft.find((c) => c.id === id);
    if (!target) return false;

    const ctx = this.parseContext(job);
    const parsed = applyCorrection(target, text, this.lang, ctx);
    // Preserve explicit custom address text if the user edited Place directly with a fuller phrase.
    const useRawPlace = id === "place" && parsed?.value && text.length > parsed.value.length + 3;
    const updatedClause: Clause =
      parsed && !useRawPlace
        ? { ...parsed, accepted: true, changed: true, source: "correction" }
        : {
            ...target,
            value: text,
            spokenHi: text,
            spokenEn: text,
            accepted: true,
            changed: true,
            source: "correction",
          };

    const next = this.draft.map((c) => (c.id === id ? updatedClause : c));
    this.draft = next;
    this.readClauses.clear();

    const run = ++this.runId;
    this.clearPendingText();
    this.stopListening();
    this.speakHandle?.cancel();
    this.speakHandle = null;
    this.mic.disarmBargeIn();
    this.mic.clearSilence();

    this.setCustomerTranscript(text);
    this.log(`Edited clause · ${id} → ${updatedClause.value}`);
    this.setView({
      draft: next,
      activeClause: null,
      error: null,
    });
    void this.readback(run, 0);
    return true;
  };

  /** The visible barge-in control. The customer interrupts readback and repairs one detail. */
  bargeInNow = (): void => {
    if (this.view.phase !== "speaking" || !this.view.activeClause) return;
    this.onBarge(this.runId, this.view.activeClause);
  };

  sendFromButton = async (): Promise<void> => {
    if (this.view.phase !== "confirm") return;
    this.cancel();
    await this.send(this.runId);
  };

  /** Worker answers the incoming call (optionally targeting a specific job ID). */
  answerCall = async (jobId?: string): Promise<void> => {
    if (this.role === "customer" || !this.store.canUpdateOrder()) return;
    const state = this.store.getState();
    const roomJobId = this.store.getRoomJobId();
    const jobs = roomJobId ? state.jobs.filter(job => job.id === roomJobId) : state.jobs;
    const eligible = (job: Job | undefined): job is Job =>
      Boolean(job && (job.status === "ringing" || job.status === "in_call"));
    let job: Job | undefined;
    if (jobId) {
      // An explicit Answer tap must never fall through to a different order.
      job = jobs.find((candidate) => candidate.id === jobId);
      if (!eligible(job)) return;
    } else {
      job =
        jobs.find((candidate) => candidate.id === this.view.workerJobId && eligible(candidate)) ??
        jobs.filter((candidate) => candidate.status === "ringing").sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (!eligible(job)) return;
    }

    if (!job || !this.store.canUpdateOrder(job.id)) return;

    const run = ++this.runId;
    this.lang = job.lang;
    this.view.callPhase = "in_call";
    this.view.workerJobId = job.id;
    this.view.callSeconds = 0;
    this.view.workerLine = null;
    this.view.workerTranscript = "";
    this.view.workerTalking = true;
    this.view.phase = "speaking";
    const answered = this.updateJob({ ...job, status: "in_call", callStartedAt: Date.now(), workerNote: null });
    this.workerReview = answered;
    this.startCallTimer();
    this.log(`Call answered · ${job.title}`);

    void this.mic.start();
    if (run !== this.runId) return;
    await this.speakWorker(answered, run);
  };

  /** Worker reply: an acceptance, or one spoken or typed correction. */
  workerReply = async (input: "haan" | string): Promise<void> => {
    if (this.role === "customer") return;
    const job = this.workerReview;
    const text = input === "haan" ? "haan" : input.trim();
    if (!text || !job || !this.callStillCurrent(job)) return;
    this.runId++;
    // A typed accept replaces the recording. Cancel it so a failed upload cannot abort the acceptance.
    this.stopListening();
    this.speakHandle?.cancel();
    this.mic.disarmBargeIn();
    this.mic.clearSilence();
    this.setView({ workerTalking: false });
    const run = ++this.runId;
    await this.handleWorkerReply(job, text, run);
  };

  declineCall = (jobId?: string): void => {
    if (!this.store.canUpdateOrder()) return;
    const state = this.store.getState();
    // A stale Decline for a removed order must not end a different call.
    const job = jobId ? state.jobs.find((j) => j.id === jobId) : this.workerJob();
    if (!job || !["ringing", "in_call"].includes(job.status) || this.role === "customer") return;
    if (!this.store.canUpdateOrder(job.id)) return;
    const ownsCall = job.id === this.workerReview?.id || job.id === this.view.workerJobId || this.view.callPhase === "none";
    if (ownsCall) {
      this.runId++;
      this.stopListening();
      this.speakHandle?.cancel();
      this.stopCallTimer();
      this.mic.stop();
    }
    if (job.status === "ringing" || job.status === "in_call") {
      const note =
        job.lang === "en"
          ? `${job.workerName} could not take the call right now.`
          : `${job.workerName} अभी कॉल नहीं उठा पाए।`;
      this.updateJob(this.restoreAgreement(job, note));
    }
    this.log(ownsCall ? "Call declined" : "Declined another order");
    if (ownsCall) {
      this.endWorkerCall({
        workerLine: job.lang === "en" ? "Call declined." : "कॉल काटी गई।",
        phase: "idle",
      });
    }
  };

  hangUp = (): void => {
    this.declineCall();
  };

  withdrawOrder = (id: string): void => {
    if (this.role === "worker" || !this.store.canUpdateOrder(id)) return;
    const job = this.store.getState().jobs.find(candidate => candidate.id === id);
    if (!job || !["queued", "ringing"].includes(job.status)) return;
    this.updateJob(this.restoreAgreement(job, "Change withdrawn."));
    this.cancelConversation();
  };

  retryDelivery = (): void => {
    this.signalBack();
    this.store.republish();
  };

  /** Ring a change that was held while the browser was offline. */
  signalBack = (): void => {
    this.flushQueue();
  };

  enableSync = (): { ok: boolean; room?: string; error?: string } => {
    const job = this.job();
    if (!job) return { ok: false, error: "Select an order to share first." };
    const res = this.store.enableSync(roomCode(), true, job.id);
    if (res.ok) this.log("Started sharing the selected order");
    this.emit();
    return res;
  };

  disableSync = (): void => {
    this.store.disableSync();
    this.log("Room sync off (this browser only)");
    this.emit();
  };

  /* ---------------------------------------------------------------- *
   * Customer flow
   * ---------------------------------------------------------------- */

  private startFlow = async (typedInitialText?: string): Promise<void> => {
    const run = ++this.runId;
    this.draft = null;
    this.readClauses.clear();
    this.semanticRetries = 0;
    this.setView({
      phase: "thinking",
      transcript: "",
      customerTranscript: "",
      prompt: null,
      activeClause: null,
      listeningFor: null,
      error: null,
      note: null,
      draft: null,
      jobId: this.activeJobId,
      jobTitle: this.job()?.title ?? null,
      lang: this.lang,
    });

    if (["queued", "ringing", "in_call", "review"].includes(this.job()?.status ?? "")) {
      this.fail(run, "Resolve the pending order before starting a new change.");
      return;
    }

    if (!this.store.getState().jobs.length) {
      this.fail(run, "Save an existing agreement first, then speak or type what you want to change.");
      return;
    }

    if (!typedInitialText) {
      const micOk = await this.mic.start();
      if (run !== this.runId) return;
      this.setView({ micReady: micOk, unsupported: !speechSupported() });
      if (!micOk) {
        this.fail(
          run,
          "Microphone unavailable. Allow microphone access, or type your change in the box below.",
        );
        return;
      }
    }

    const state = this.store.getState();
    const open = state.jobs.filter((j) => j.status === "open");
    if (open.length >= 2 && !this.activeJobId && !typedInitialText) {
      const chosen = await this.askJob(run, open);
      if (!chosen || run !== this.runId) return;
    } else {
      const preferred =
        state.jobs.find((j) => j.id === this.activeJobId) ??
        state.jobs.find((j) => j.id === state.activeJobId) ??
        open[0] ??
        state.jobs[0];
      if (preferred) this.selectJob(preferred.id);
    }

    if (!this.draft) {
      this.fail(run, copy(this.lang, "noSpeech"));
      return;
    }

    if (typedInitialText) {
      await this.afterOrder(typedInitialText, null, run);
      return;
    }

    await this.captureOrder(run, 0);
  };

  private selectJob(id: string): void {
    const job = this.store.getState().jobs.find((j) => j.id === id);
    if (!job) return;
    this.activeJobId = job.id;
    this.draftJobId = job.id;
    this.draftRevision = job.updatedAt;
    this.draft = job.clauses.map((c) => ({ ...c, changed: false, source: "memory" }));
    this.lang = this.inputLanguage ?? job.lang ?? "hi";
    this.setView({
      jobId: job.id,
      jobTitle: job.title,
      draft: this.draft,
      lang: this.lang,
    });
  }

  private askJob = async (run: number, jobs: Job[]): Promise<boolean> => {
    const prompt = this.lang === "en"
      ? `Which order: ${jobs.map((job) => job.title).join(", or ")}?`
      : `कौन सा ऑर्डर: ${jobs.map((job) => job.title).join(", या ")}?`;
    this.setView({ phase: "listening", listeningFor: "job", prompt, lang: this.lang });
    await this.say(prompt, run);
    if (run !== this.runId) return false;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.hear("job", { timeoutMs: 6500, run });
      if (run !== this.runId) return false;
      const choiceId = res ? parseJobChoice(res.transcript, jobs) : null;
      const spoken = res?.transcript.trim().toLocaleLowerCase() ?? "";
      const exact = jobs.filter((job) => job.title.toLocaleLowerCase() === spoken || job.id === spoken);
      const job =
        exact.length === 1
          ? exact[0]
          : choiceId
            ? jobs.find((j) => j.id === choiceId || j.id.includes(choiceId) || j.title.toLocaleLowerCase().includes(choiceId))
            : null;
      if (job) {
        this.selectJob(job.id);
        this.setCustomerTranscript(res?.transcript ?? job.title);
        this.log(`Job chosen · ${job.title}`);
        return true;
      }
      if (attempt === 0) {
        await this.say(copy(this.lang, "again"), run);
        if (run !== this.runId) return false;
      }
    }

    this.fail(run, "Please choose one of your saved orders clearly. No order was changed.");
    return false;
  };

  private captureOrder = async (run: number, attempt: number): Promise<void> => {
    this.setView({
      phase: "listening",
      listeningFor: "order",
      prompt: copy(this.lang, "listen"),
      transcript: "",
      customerTranscript: "",
      error: null,
    });
    this.mic.startProfile();
    this.mic.watchSilence(3200, () => {
      if (run === this.runId) this.listenHandle?.stop();
    });

    try {
      const res = await this.hear("order", { long: true, timeoutMs: 15000, run });
      this.mic.clearSilence();
      const features = this.mic.stopProfile();
      if (run !== this.runId) return;
      if (!res) return;
      await this.afterOrder(res.transcript, features, run);
    } catch (err) {
      this.mic.clearSilence();
      this.mic.stopProfile();
      if (run !== this.runId) return;
      const code = err instanceof ListenError ? err.code : "unknown";
      this.log(`Speech capture error · ${code}`);

      if (code === "not-allowed") {
        this.fail(run, speechErrorMessage(code));
        return;
      }

      if ((code === "no-speech" || code === "aborted") && attempt < 1) {
        this.log("Silence · retry");
        await this.say(copy(this.lang, "noSpeech"), run);
        if (run !== this.runId) return;
        await this.captureOrder(run, attempt + 1);
        return;
      }

      this.fail(run, speechErrorMessage(code));
    }
  };

  private afterOrder = async (
    text: string,
    features: { centroid: number; rms: number; zcr: number; frames: number } | null,
    run: number,
  ): Promise<void> => {
    this.setView({
      phase: "thinking",
      listeningFor: null,
      transcript: text,
      customerTranscript: text,
      prompt: null,
    });

    // An explicit language choice stays, unless the customer speaks Devanagari.
    const detected = detectLanguage(text);
    const lang: Language = this.inputLanguage && !this.autoInputLanguage
      ? /[\u0900-\u097F]/.test(text)
        ? "hi"
        : this.inputLanguage
      : detected;
    this.lang = lang;
    this.setView({ lang });

    const state = this.store.getState();
    const profile = state.voiceProfile;
    const differs = Boolean(
      profile &&
        features &&
        profile.frames >= 6 &&
        features.frames >= 6 &&
        compareProfiles(profile, features) > VOICE_MATCH_LIMIT,
    );

    if (differs) {
      this.log("Different voice · asking whose");
      const who = await this.askSpeaker(run);
      if (run !== this.runId) return;
      if (!who) {
        const names = [...new Set(state.jobs.map((j) => j.customerName))].join(" or ");
        this.fail(run, `Please identify whose order this is (${names || "customer name"}) before changing it.`);
        return;
      }
      this.lang = lang;
      this.setView({ lang });
    } else if (features && features.frames >= 6) {
      this.store.set((s) => ({
        ...s,
        voiceProfile: s.voiceProfile ? blendProfiles(s.voiceProfile, features) : features,
      }));
    }

    let fixed = text;
    const ambiguity = detectAmbiguity(text);
    if (ambiguity) {
      this.log(ambiguity === "colour" ? "Ambiguous colour · clarifying" : "Heard 'west' · checking waist");
      const resolved = await this.resolveAmbiguity(ambiguity, text, run);
      if (run !== this.runId) return;
      if (resolved === null) {
        this.fail(run, "That detail is still unclear. Please start again; no order was sent.");
        return;
      }
      fixed = resolved;
    }

    if (/^(wahi|same|the same|वही)[.!।\s]*$/i.test(fixed.trim())) {
      await this.readback(run, 0);
      return;
    }

    const activeJob = this.job();
    const parsed = parseOrder(fixed, this.draft ?? [], this.parseContext(activeJob));
    if (Object.keys(parsed).length === 0) {
      if (this.inputModeTyped || this.semanticRetries++ >= 1) {
        this.fail(
          run,
          "No supported change was recognised. Try mentioning colour, fit, time, place, garment, or tap Edit on a line.",
        );
        return;
      }
      this.log("No clause found · asking again");
      await this.say(copy(lang, "again"), run);
      if (run !== this.runId) return;
      await this.captureOrder(run, 1);
      return;
    }

    this.applyParsed(parsed, lang);
    this.log(`Understood · ${Object.keys(parsed).length} clauses`);
    await this.readback(run, 0);
  };

  private askSpeaker = async (run: number): Promise<string | null> => {
    const state = this.store.getState();
    const speakers = Array.from(
      new Map(state.jobs.map((j) => [j.owner, { owner: j.owner, customerName: j.customerName }])).values(),
    );
    const prompt = this.lang === "en"
      ? `Whose order: ${speakers.map((s) => s.customerName).join(" or ")}?`
      : `किसका ऑर्डर है: ${speakers.map((s) => s.customerName).join(" या ")}?`;
    this.setView({ phase: "listening", listeningFor: "speaker", prompt });
    await this.say(prompt, run);
    if (run !== this.runId) return null;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.hear("speaker", { timeoutMs: 6500, run });
      if (run !== this.runId) return null;
      const who = res ? parseSpeaker(res.transcript, speakers) : null;
      if (who) {
        const job = this.store.getState().jobs.find((j) => j.owner === who);
        if (job) this.selectJob(job.id);
        this.store.set((s) => ({ ...s, lastSpeaker: who }));
        this.setCustomerTranscript(res?.transcript ?? who);
        this.log(`Speaker · ${job?.customerName ?? who}`);
        return who;
      }
      if (attempt === 0) {
        await this.say(copy(this.lang, "again"), run);
        if (run !== this.runId) return null;
      }
    }
    return null;
  };

  private resolveAmbiguity = async (
    kind: "colour" | "waist",
    text: string,
    run: number,
  ): Promise<string | null> => {
    const prompt = copy(this.lang, kind === "colour" ? "colour" : "waist");
    this.setView({ phase: "repair", prompt, listeningFor: "repair" });
    await this.say(prompt, run);
    if (run !== this.runId) return text;

    const res = await this.hear(kind === "colour" ? "colour" : "repair", { timeoutMs: 6500, run });
    if (run !== this.runId || !res) return null;

    if (kind === "colour") {
      const mention = colourMentions(res.transcript)[0];
      if (!mention || colourMentions(res.transcript).length !== 1) return null;
      return text.replace(/\b(bed|bad|bhed)\b/gi, mention.key);
    }
    if (!isConfirm(res.transcript)) return null;
    return text.replace(/\bwest\b/gi, "waist");
  };

  private applyParsed(parsed: ParsedOrder, lang: Language): void {
    if (!this.draft) return;
    const next = this.draft.map((clause) => {
      const parsedClause = parsed[clause.id];
      if (!parsedClause?.value) return clause;
      if (isSameClause(clause, parsedClause)) return clause;
      return {
        ...clause,
        value: parsedClause.value,
        spokenHi: parsedClause.spokenHi ?? clause.spokenHi,
        spokenEn: parsedClause.spokenEn ?? clause.spokenEn,
        changed: true,
        accepted: false,
        source: "utterance" as const,
      };
    });
    this.draft = next;
    this.setView({ draft: next, lang });
  }

  private readback = async (run: number, from: number): Promise<void> => {
    if (!this.draft) return;
    for (let i = from; i < READBACK.length; i++) {
      if (run !== this.runId) return;
      if (!this.draft) {
        this.setView({ phase: "idle", activeClause: null, listeningFor: null, prompt: null });
        return;
      }
      const id = READBACK[i];
      const clause = this.draft.find((c) => c.id === id);
      if (!clause) continue;

      this.setView({ phase: "speaking", activeClause: id, listeningFor: null, prompt: null });
      const handle = speak(spokenFor(clause, this.lang), {
        lang: this.lang,
        muted: this.flags.muteTts,
      });
      this.speakHandle = handle;
      if (!this.flags.muteTts) this.mic.armBargeIn(() => this.onBarge(run, id));

      const result = await handle.promise;
      if (run === this.runId) this.mic.disarmBargeIn();
      if (this.speakHandle === handle) this.speakHandle = null;
      if (run !== this.runId) return;
      if (result.cancelled) return;
      if (!result.ok) {
        this.fallbackToVisualPrompts(
          "Audio readback unavailable here — switched to visual review. Check each detail before confirming.",
        );
      }
      this.readClauses.add(id);
      await pause(210);
    }

    if (run !== this.runId) return;
    this.setView({ activeClause: null });
    await this.askConfirm(run);
  };

  private onBarge = (run: number, id: ClauseId): void => {
    if (run !== this.runId) return;
    if (this.view.phase !== "speaking") return;
    this.readClauses.delete(id);
    this.mic.disarmBargeIn();
    this.speakHandle?.cancel();
    this.speakHandle = null;
    // The old readback may already be in its pause and would continue on the same run.
    const repairRun = ++this.runId;
    void this.repair(repairRun, id);
  };

  private repair = async (run: number, id: ClauseId): Promise<void> => {
    const clause = this.draft?.find((c) => c.id === id);
    if (!clause) return;
    const prompt = copy(this.lang, "repair");
    this.setView({
      phase: "repair",
      activeClause: id,
      prompt,
      listeningFor: "repair",
      transcript: "",
      customerTranscript: "",
    });
    this.log(`Barge-in · ${id}`);
    await this.say(this.lang === "en" ? "Yes?" : "हाँ?", run);
    if (run !== this.runId) return;

    const ctx = this.parseContext(this.job());
    let corrected: Clause | null = null;
    for (let attempt = 0; attempt < 2 && !corrected; attempt++) {
      const res = await this.hear("repair", { timeoutMs: 8000, run });
      if (run !== this.runId) return;
      if (!res) break;
      corrected = applyCorrection(clause, res.transcript, this.lang, ctx);
      this.setCustomerTranscript(res.transcript);
      if (!corrected) {
        if (isConfirm(res.transcript)) break;
        await this.say(copy(this.lang, "again"), run);
        if (run !== this.runId) return;
      }
    }

    if (!corrected) {
      this.setView({ activeClause: null });
      await this.readback(run, READBACK.indexOf(id));
      return;
    }

    const next =
      this.draft?.map((c) =>
        c.id === id
          ? { ...corrected!, accepted: true, changed: true, source: "correction" as const }
          : c,
      ) ?? null;
    this.draft = next;
    this.setView({ draft: next, activeClause: id });
    this.log(`Corrected · ${corrected.value}`);
    await this.say(spokenFor(corrected, this.lang), run);
    if (run !== this.runId) return;
    this.readClauses.add(id);
    this.setView({ activeClause: null });
    await this.readback(run, READBACK.indexOf(id) + 1);
  };

  private askConfirm = async (run: number, opts: { quiet?: boolean } = {}): Promise<void> => {
    const prompt = copy(this.lang, "confirm");
    this.setView({ phase: "confirm", prompt, listeningFor: "confirm", activeClause: null });
    if (!opts.quiet) {
      await this.say(prompt, run);
      if (run !== this.runId) return;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.hear("confirm", { timeoutMs: 8000, run });
      if (run !== this.runId) return;
      if (res && isConfirm(res.transcript)) {
        await this.send(run);
        return;
      }
      const refusal = res
        ? isSendRefusal(res.transcript, this.draft ?? [], this.parseContext(this.job()))
        : false;
      if (refusal) {
        this.log("Customer refused to send the order");
        await this.say(copy(this.lang, "noProblem"), run);
        if (run !== this.runId) return;
        this.toIdle();
        return;
      }
      if (res && !isCancellation(res.transcript)) {
        const parsed = parseOrder(res.transcript, this.draft ?? [], this.parseContext(this.job()));
        if (Object.keys(parsed).length > 0) {
          this.applyParsed(parsed, this.lang);
          this.readClauses.clear();
          await this.readback(run, 0);
          return;
        }
      }
      if (res && isRejection(res.transcript)) {
        this.log("Customer cancelled at confirm");
        await this.say(copy(this.lang, "noProblem"), run);
        if (run !== this.runId) return;
        this.toIdle();
        return;
      }
      if (attempt === 0) {
        await this.say(copy(this.lang, "yesNo"), run);
        if (run !== this.runId) return;
      }
    }

    this.setView({
      phase: "confirm",
      prompt: copy(this.lang, "confirm"),
      listeningFor: "confirm",
    });
    // Keep typed confirmation armed even if voice retries timed out.
    const res = await new Promise<string>((resolve) => {
      this.textSubmitResolver = resolve;
    });
    if (run !== this.runId) return;
    if (isConfirm(res)) await this.send(run);
    else if (isCancellation(res) || isSendRefusal(res, this.draft ?? [], this.parseContext(this.job()))) this.toIdle();
    else {
      const parsed = parseOrder(res, this.draft ?? [], this.parseContext(this.job()));
      if (Object.keys(parsed).length > 0) {
        this.applyParsed(parsed, this.lang);
        this.readClauses.clear();
        await this.readback(run, 0);
      } else if (isRejection(res)) {
        this.toIdle();
      } else {
        await this.askConfirm(run, { quiet: true });
      }
    }
  };

  private send = async (run: number): Promise<void> => {
    const job = this.store.getState().jobs.find(candidate => candidate.id === this.activeJobId);
    if (!job || !this.draft || run !== this.runId) return;
    if (!this.store.canUpdateOrder(job.id)) {
      this.fail(run, this.store.getState().syncEnabled
        ? "The worker room is unavailable. Reconnect sharing before sending this change."
        : "Turn room sharing back on before changing the shared order.");
      return;
    }
    if (job.id !== this.draftJobId ||
        job.updatedAt !== this.draftRevision ||
        ["queued", "ringing", "in_call", "review"].includes(job.status)) {
      this.fail(run, "This order changed in another view. Review the latest saved order and try again.");
      return;
    }
    if (this.draft.some((c) => !this.readClauses.has(c.id))) {
      this.fail(run, "Every detail must finish readback before sending.");
      return;
    }
    this.mic.stop();
    const clauses = this.draft.map((c) => ({ ...c, accepted: true }));
    const offline = this.isOffline();
    const status: JobStatus = offline ? "queued" : "ringing";
    const nextJob: Job = {
      ...job,
      previousAgreement: { clauses: job.clauses, lang: job.lang, acceptedAt: job.acceptedAt },
      clauses,
      lang: this.lang,
      status,
      workerNote: null,
      queuedAt: offline ? Date.now() : undefined,
      acceptedAt: undefined,
    };
    this.updateJob(nextJob);
    this.draft = clauses;
    const worker = job.workerName;
    const sharing = this.store.getState().syncEnabled;
    const message =
      this.lang === "en"
        ? offline
          ? `No network. ${worker} will receive this order when the connection returns.`
          : sharing ? "Change queued for room delivery." : "Change ready in the worker view."
        : offline
          ? `नेटवर्क नहीं है। सिग्नल आने पर ${worker} को ऑर्डर मिलेगा।`
          : sharing ? "बदलाव रूम में भेजने की प्रतीक्षा में है।" : "बदलाव वर्कर व्यू में तैयार है।";
    this.setView({
      phase: offline ? "queued" : "sent",
      draft: clauses,
      prompt: message,
      listeningFor: null,
      queued: offline,
      activeClause: null,
      note: null,
    });
    this.log(offline ? "No signal · queued" : `Sent to ${worker} · ${job.title}`);
    await this.say(message, run);
  };

  private fail(run: number, message: string): void {
    if (run !== this.runId) return;
    this.mic.stop();
    this.setView({
      phase: "error",
      prompt: message,
      listeningFor: null,
      activeClause: null,
      error: message,
      micReady: false,
      micLevel: 0,
    });
    this.log(`Stopped · ${message.slice(0, 60)}`);
  }

  private toIdle(): void {
    this.runId++;
    this.stopListening();
    this.clearPendingText();
    this.speakHandle?.cancel();
    this.speakHandle = null;
    this.mic.disarmBargeIn();
    this.mic.clearSilence();
    this.mic.stop();
    // A cancelled review must not leak into the next inline edit: the next
    // edit always starts from the last saved agreement.
    this.draft = null;
    this.draftJobId = null;
    this.draftRevision = null;
    this.readClauses.clear();
    this.setView({
      phase: "idle",
      prompt: null,
      activeClause: null,
      listeningFor: null,
      transcript: "",
      customerTranscript: "",
      draft: null,
      error: null,
      note: null,
      micReady: false,
    });
  }

  /* ---------------------------------------------------------------- *
   * Worker flow
   * ---------------------------------------------------------------- */

  private speakWorker = async (job: Job, run: number): Promise<void> => {
    const lang = job.lang;
    const clauses = READBACK.map((id) => job.clauses.find((c) => c.id === id)).filter(
      (c): c is Clause => Boolean(c && c.accepted),
    );

    for (const clause of clauses) {
      if (run !== this.runId) return;
      const line = spokenFor(clause, lang);
      this.setView({ workerLine: line, workerTalking: true, phase: "speaking" });
      await this.say(line, run, { worker: true });
      await pause(180);
    }

    if (run !== this.runId) return;
    const prompt = copy(lang, "worker");
    this.setView({ workerLine: prompt, workerTalking: true });
    await this.say(prompt, run, { worker: true });
    if (run !== this.runId) return;
    this.setView({ workerTalking: false, phase: "listening", listeningFor: "worker" });
    await this.askWorker(lang, run);
  };

  private askWorker = async (lang: Language, run: number): Promise<void> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.hear("worker", { timeoutMs: 8000, run });
        if (run !== this.runId) return;
        if (res) {
          await this.handleWorkerReply(this.workerReview, res.transcript, run);
          return;
        }
      } catch (err) {
        if (run !== this.runId) return;
        const code = err instanceof ListenError ? err.code : "unknown";
        if (code === "not-allowed") break;
      }
      if (attempt === 0) {
        await this.say(lang === "en" ? "Yes, or correct one thing?" : "हाँ, या एक बात सुधारनी है?", run, { worker: true });
        if (run !== this.runId) return;
      }
    }
    this.setView({ phase: "listening", listeningFor: "worker", workerTalking: false });
  };

  private handleWorkerReply = async (job: Job | null, text: string, run: number): Promise<void> => {
    if (!job || !this.callStillCurrent(job)) return;
    const lang = job.lang;
    this.setWorkerTranscript(text);
    this.setView({ phase: "thinking", workerTalking: false, listeningFor: null });
    this.log(`${job.workerName} said · "${text}"`);

    if (isConfirm(text)) {
      await this.finishCall(job, run);
      return;
    }
    if (isCancellation(text)) {
      this.declineCall(job.id);
      return;
    }

    const ctx = this.parseContext(job);
    const order: ClauseId[] = ["time", "colour", "fit", "garment", "place", "person"];
    const corrections: Clause[] = [];
    let restated = false;
    for (const id of order) {
      const clause = job.clauses.find((c) => c.id === id);
      if (!clause) continue;
      const next = applyCorrection(clause, text, lang, ctx);
      if (!next) continue;
      if (isSameClause(clause, next)) restated = true;
      else corrections.push(next);
    }

    if (!corrections.length && !restated && isRejection(text)) {
      this.declineCall(job.id);
      return;
    }
    if (corrections.length !== 1) {
      const retry = corrections.length > 1
        ? lang === "en" ? "Propose one detail at a time." : "एक बार में एक बदलाव सुझाएँ।"
        : copy(lang, "again");
      this.setView({ workerLine: retry });
      await this.say(retry, run, { worker: true });
      if (run !== this.runId) return;
      await this.say(copy(lang, "worker"), run, { worker: true });
      if (run !== this.runId) return;
      this.setView({ phase: "listening", listeningFor: "worker" });
      await this.askWorker(lang, run);
      return;
    }

    const corrected = corrections[0];
    const proposed = { ...corrected, accepted: false, changed: true, source: "correction" as const };
    this.setView({ workerLine: spokenFor(proposed, lang), workerTalking: true });
    await this.say(spokenFor(proposed, lang), run, { worker: true });
    if (run !== this.runId || !this.callStillCurrent(job)) return;
    const line = lang === "en" ? "Change proposed. Waiting for the customer." : "बदलाव का प्रस्ताव भेजा गया। ग्राहक की पुष्टि बाकी है।";
    try {
      this.updateJob({ ...job, proposal: proposed, status: "review", callStartedAt: undefined, workerNote: line });
    } catch {
      const note = lang === "en" ? "The change was not saved. Say it again." : "बदलाव सहेजा नहीं गया। फिर से बोलें।";
      this.setView({ phase: "listening", listeningFor: "worker", workerLine: note, workerTalking: false });
      return;
    }
    this.stopCallTimer();
    this.mic.stop();
    this.log("Worker proposed a change");
    this.endWorkerCall({ phase: "done", workerLine: line, listeningFor: null });
  };

  private finishCall = async (job: Job, run: number): Promise<void> => {
    if (!this.callStillCurrent(job)) return;
    const latest = job;
    const time = latest.clauses.find((c) => c.id === "time");
    const line = time ? timePhrase(time, latest.lang) : latest.lang === "en" ? "Okay." : "ठीक है।";
    this.setView({ workerLine: line, workerTalking: true, phase: "speaking" });
    await this.say(line, run, { worker: true });
    if (run !== this.runId || !this.callStillCurrent(latest)) return;

    const clauses = latest.clauses.map((c) => ({ ...c, accepted: true }));
    try {
      this.updateJob({
        ...latest,
        clauses,
        status: "accepted",
        acceptedAt: Date.now(),
        previousAgreement: undefined,
        callStartedAt: undefined,
        workerNote: null,
      });
    } catch {
      this.stopCallTimer();
      this.mic.stop();
      this.speakHandle?.cancel();
      const note = latest.lang === "en" ? "The order was not accepted." : "ऑर्डर स्वीकार नहीं हुआ।";
      const restored = this.restoreAgreement(latest, note);
      try {
        this.store.set((state) => ({
          ...state,
          jobs: state.jobs.map((item) => item.id === latest.id
            ? { ...restored, updatedAt: Math.max(Date.now(), item.updatedAt + 1) }
            : item),
        }));
      } catch {
        // Sharing is off, so the agreement cannot change. The call still ends.
      }
      this.log("Acceptance was not saved");
      this.endWorkerCall({ phase: "idle", workerLine: note, listeningFor: null });
      return;
    }
    this.stopCallTimer();
    this.mic.stop();
    this.log(`Accepted · ${latest.title}`);
    this.endWorkerCall({
      phase: "done",
      workerLine: line,
      listeningFor: null,
    });
  };

  respondToProposal = (id: string, accept: boolean): void => {
    if (this.role === "worker" || !this.store.canUpdateOrder(id)) return;
    const job = this.store.getState().jobs.find(candidate => candidate.id === id);
    if (!job || job.status !== "review" || !job.proposal) return;
    const proposal = job.proposal;
    const acceptedJob: Job = {
      ...job,
      clauses: job.clauses.map(clause => clause.id === proposal.id ? { ...proposal, accepted: true } : clause),
      status: "accepted",
      acceptedAt: Date.now(),
      previousAgreement: undefined,
      proposal: undefined,
      workerNote: null,
    };
    this.updateJob(accept ? acceptedJob : this.restoreAgreement(job, "The proposed change was declined."));
    this.cancelConversation();
    this.log(accept ? "Customer accepted the proposed change" : "Customer declined the proposed change");
  };

  private restoreAgreement(job: Job, workerNote: string): Job {
    const previous = job.previousAgreement;
    return {
      ...job,
      clauses: previous?.clauses ?? job.clauses,
      lang: previous?.lang ?? job.lang,
      acceptedAt: previous?.acceptedAt,
      status: previous?.acceptedAt ? "accepted" : "open",
      previousAgreement: undefined,
      proposal: undefined,
      callStartedAt: undefined,
      queuedAt: undefined,
      workerNote,
    };
  }

  private callStillCurrent(job: Job): boolean {
    const current = this.store.getState().jobs.find(candidate => candidate.id === job.id);
    // Another tab installs new objects for every order. An unchanged call must
    // survive that copy; a real edit still changes the clauses or title.
    const same = !!current && current.status === "in_call" &&
      current.title === job.title &&
      current.lang === job.lang &&
      current.callStartedAt === job.callStartedAt &&
      JSON.stringify(current.clauses) === JSON.stringify(job.clauses);
    if (same) return true;
    this.cancel();
    this.stopCallTimer();
    this.endWorkerCall({ phase: "idle", workerLine: "The order changed in another view." });
    return false;
  }

  private endWorkerCall(patch: Partial<EngineView>): void {
    this.workerReview = null;
    this.view = {
      ...this.view,
      ...patch,
      callPhase: "ended",
      workerTalking: false,
    };
    this.syncWorker(this.store.getState());
    this.emit();
  }

  /* ---------------------------------------------------------------- *
   * Listening and speaking primitives
   * ---------------------------------------------------------------- */

  private hear = async (
    kind: "order" | "job" | "speaker" | "repair" | "confirm" | "colour" | "worker",
    opts: {
      long?: boolean;
      timeoutMs?: number;
      run: number;
    },
  ): Promise<ListenResult | null> => {
    // Allow typed text to resolve the same step seamlessly while mic is active.
    const typedPromise = new Promise<ListenResult>((resolve) => {
      this.textSubmitResolver = (text: string) => {
        if (kind === "worker") this.setWorkerTranscript(text);
        else this.setCustomerTranscript(text);
        resolve({
          transcript: text,
          alternatives: [text],
          via: "speech",
          lang: detectLanguage(text),
        });
      };
    });

    // When the user started via typing (no active mic), wait for button/text confirmation
    // instead of failing on missing browser microphone APIs.
    if (!this.mic.ready && (kind === "confirm" || kind === "repair" || kind === "job" || kind === "speaker" || kind === "colour")) {
      try {
        const result = await typedPromise;
        return result;
      } finally {
        this.textSubmitResolver = null;
      }
    }

    const handle = listen({
      long: opts.long,
      timeoutMs: opts.timeoutMs,
      transport: "auto",
      detectInputLanguage: kind === "order" && this.autoInputLanguage,
      onRecording: () => {
        this.mic.clearSilence();
        if (opts.run === this.runId) {
          this.setView({
            note: "Recording locally. Speak, then tap the button again (or pause) when finished.",
          });
        }
      },
      lang: this.lang === "en" ? "en-IN" : "hi-IN",
      onProcessing: () => {
        if (opts.run === this.runId) {
          this.setView({
            phase: "thinking",
            prompt: "Transcribing locally…",
            note: "Usually 1–4 seconds. You can also type directly below.",
          });
        }
      },
      onInterim: (text) => {
        if (opts.run === this.runId) {
          if (kind === "worker") this.setWorkerTranscript(text);
          else this.setCustomerTranscript(text);
        }
      },
    });
    this.listenHandle = handle;

    try {
      const result = await Promise.race([handle.promise, typedPromise]);
      this.textSubmitResolver = null;
      return result;
    } catch (error) {
      if (opts.run !== this.runId) return null;
      if (kind === "order") {
        this.textSubmitResolver = null;
        throw error;
      }
      const code = error instanceof ListenError ? error.code : "unknown";
      this.log(`No recognised reply · ${kind} · ${code}`);
      if (kind === "confirm" && ["unsupported", "recording-unsupported", "local-unavailable", "not-allowed", "model-loading", "model-unavailable", "speech-busy"].includes(code)) {
        this.setView({
          phase: "confirm",
          prompt: copy(this.lang, "confirm"),
          listeningFor: "confirm",
          note: "Voice confirmation unavailable here — tap Send or type 'yes' below.",
        });
        return await typedPromise;
      }
      this.textSubmitResolver = null;
      if (!["no-speech", "aborted"].includes(code)) {
        this.fail(opts.run, speechErrorMessage(code));
        this.cancel();
      }
      return null;
    } finally {
      this.textSubmitResolver = null;
      if (this.listenHandle === handle) this.listenHandle = null;
    }
  };

  private fallbackToVisualPrompts(
    note = "Audio readback unavailable here — continuing with visual prompts.",
  ): void {
    this.flags = { ...this.flags, muteTts: true };
    this.setView({ note });
  }

  private say = async (
    text: string,
    run: number,
    opts: { worker?: boolean } = {},
  ): Promise<boolean> => {
    if (!text.trim()) return true;
    const handle = speak(text, {
      lang: this.lang,
      muted: this.flags.muteTts,
    });
    this.speakHandle = handle;
    if (opts.worker) this.setView({ workerTalking: true });
    const result = await handle.promise;
    if (this.speakHandle === handle) this.speakHandle = null;
    if (run === this.runId && !result.cancelled && !result.ok) {
      this.fallbackToVisualPrompts();
    }
    return run === this.runId && !result.cancelled;
  };

  private stopListening(): void {
    const handle = this.listenHandle;
    this.listenHandle = null;
    handle?.cancel();
  }

  /* ---------------------------------------------------------------- *
   * State helpers
   * ---------------------------------------------------------------- */

  private parseContext(job: Job | null): ParseContext {
    return {
      customerName: job?.customerName,
      workerName: job?.workerName,
      title: job?.title,
    };
  }

  private setCustomerTranscript(text: string): void {
    this.setView({ transcript: text, customerTranscript: text });
  }

  private setWorkerTranscript(text: string): void {
    this.setView({
      workerTranscript: text,
      ...(this.role === "worker" ? { transcript: text } : {}),
    });
  }

  private syncActiveSelection(state: WahiState): void {
    if (this.role === "worker") return;
    const sharedJobId = this.store.getSharedJobId();
    const previousId = this.activeJobId;
    if (!previousId || (sharedJobId && previousId !== sharedJobId) ||
        !state.jobs.some((j) => j.id === previousId)) {
      const next = state.jobs.find((j) => j.id === state.activeJobId) ?? state.jobs[0];
      this.activeJobId = next?.id ?? null;
      this.view.jobId = next?.id ?? null;
      this.view.jobTitle = next?.title ?? null;
      if (next) this.lang = next.lang;
      if (next?.id !== previousId) {
        // A stale draft must never be sent for a different order.
        this.runId++;
        this.clearPendingText();
        this.stopListening();
        this.speakHandle?.cancel();
        this.draft = null;
        this.draftJobId = null;
        this.draftRevision = null;
        this.readClauses.clear();
        this.view.draft = null;
        if (["speaking", "listening", "thinking", "confirm", "repair"].includes(this.view.phase)) {
          this.view.phase = "idle";
          this.view.activeClause = null;
          this.view.listeningFor = null;
          this.view.prompt = null;
        }
      }
    }
    const active = this.job();
    if (["sent", "queued"].includes(this.view.phase) && active && ["open", "accepted", "review"].includes(active.status)) {
      this.view.phase = "idle";
      this.view.note = active.workerNote ?? null;
      this.runId++;
      this.speakHandle?.cancel();
      this.draft = null;
      this.draftJobId = null;
      this.draftRevision = null;
      this.view.draft = null;
      this.readClauses.clear();
    }
  }

  private job = (): Job | null => {
    const state = this.store.getState();
    return (
      state.jobs.find((j) => j.id === this.activeJobId) ??
      state.jobs.find((j) => j.id === state.activeJobId) ??
      null
    );
  };

  private workerJob = (): Job | null => {
    const state = this.store.getState();
    return (
      state.jobs.find((j) => j.id === this.view.workerJobId) ??
      state.jobs.filter((j) => j.status === "ringing" || j.status === "in_call")[0] ??
      null
    );
  };

  private updateJob = (job: Job): Job => {
    if (!this.store.canUpdateOrder(job.id)) {
      throw new Error("Turn room sharing back on before changing the shared order.");
    }
    const current = this.store.getState().jobs.find(candidate => candidate.id === job.id);
    const updated = { ...job, updatedAt: Math.max(Date.now(), (current?.updatedAt ?? job.updatedAt) + 1) };
    this.store.set((state) => ({
      ...state,
      jobs: state.jobs.map(j => j.id === job.id ? updated : j),
      activeJobId: state.activeJobId ?? job.id,
    }));
    return updated;
  };

  private isOffline(): boolean {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  private flushQueue = (): void => {
    if (this.isOffline()) return;
    const state = this.store.getState();
    const roomJobId = this.store.getRoomJobId();
    const queued = state.jobs.filter((j) => j.status === "queued" && (!roomJobId || j.id === roomJobId));
    if (!queued.length) return;
    let flushed = 0;
    for (const job of queued) {
      if (!this.store.canUpdateOrder(job.id)) continue;
      this.updateJob({ ...job, status: "ringing" });
      flushed += 1;
    }
    if (flushed) this.log(`Signal back · ${flushed} call ringing`);
  };

  private onOnline = (): void => {
    this.flushQueue();
    this.store.republish();
    this.emit();
  };

  private onOffline = (): void => {
    this.log("Offline");
    this.emit();
  };

  private startCallTimer(): void {
    this.stopCallTimer();
    this.callTimer = setInterval(() => {
      this.view.callSeconds += 1;
      this.emit();
    }, 1000);
  }

  private stopCallTimer(): void {
    if (this.callTimer) clearInterval(this.callTimer);
    this.callTimer = null;
  }

  private syncWorker(state: WahiState): void {
    if (this.role === "customer") return;
    const roomJobId = this.store.getRoomJobId();
    const jobs = roomJobId ? state.jobs.filter(job => job.id === roomJobId) : state.jobs;
    if (this.view.callPhase === "in_call" && this.workerReview &&
        !jobs.some(job => job.id === this.workerReview?.id && job.status === "in_call")) {
      // Another view ended this call: stop speaking and leave the conversation.
      const endedId = this.workerReview.id;
      this.workerReview = null;
      this.cancel();
      this.stopCallTimer();
      this.mic.stop();
      const ended = state.jobs.find(job => job.id === endedId);
      this.view.callPhase = "ended";
      this.view.workerTalking = false;
      this.view.phase = ended && ["accepted", "review"].includes(ended.status) ? "done" : "idle";
      this.view.listeningFor = null;
      this.view.activeClause = null;
      this.view.prompt = null;
      this.log("Call ended in another view");
    }
    const inCall =
      jobs.find((j) => j.id === this.view.workerJobId && j.status === "in_call") ??
      jobs.find((j) => j.status === "in_call");
    if (inCall) {
      if (this.view.callPhase !== "in_call") {
        // A restored call must replay its accepted details before taking a reply.
        this.view.callPhase = "ringing";
        this.view.workerJobId = inCall.id;
      }
      return;
    }
    const ringing = jobs
      .filter((j) => j.status === "ringing")
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (ringing) {
      if (this.view.callPhase === "none" || this.view.callPhase === "ended") {
        this.view.callPhase = "ringing";
        this.view.workerJobId = ringing.id;
        this.view.workerLine = null;
        this.view.workerTranscript = "";
        this.view.callSeconds = 0;
        this.log(`Incoming · ${ringing.title}`);
      } else if (this.view.callPhase === "ringing") {
        this.view.workerJobId = ringing.id;
      }
      return;
    }
    if (this.view.callPhase === "ringing") {
      this.view.callPhase = "ended";
      this.view.workerLine = null;
    }
  }

  private applyUrl(): void {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room")?.trim().toLowerCase();
    if ((this.role !== "worker" || roomParam) && this.store.resumeSync(roomParam)) return;
    if (this.role === "worker" && roomParam) {
      const connection = this.store.enableSync(roomParam, false);
      if (!connection.ok) this.view.storageWarning = connection.error ?? "Could not join the room.";
    }
  }

  private log(text: string): void {
    this.eventId += 1;
    this.events = [{ id: this.eventId, text, at: Date.now() }, ...this.events].slice(0, 9);
  }

  private setView(patch: Partial<EngineView>): void {
    this.view = { ...this.view, ...patch };
    this.emit();
  }

  private emit(): void {
    this.snapshot = {
      view: { ...this.view },
      state: this.store.getState(),
      flags: { ...this.flags },
      syncStatus: this.store.getSyncStatus(),
      roomJobId: this.store.getRoomJobId(),
      roomWritePending: this.store.hasPendingRoomWrite(),
      role: this.role,
      autoInputLanguage: this.autoInputLanguage,
      events: this.events,
    };
    for (const listener of this.listeners) listener();
  }

  private clearPendingText(): void {
    const resolve = this.textSubmitResolver;
    this.textSubmitResolver = null;
    resolve?.("");
  }

  private cancel(): void {
    this.runId++;
    this.clearPendingText();
    this.stopListening();
    this.speakHandle?.cancel();
    this.speakHandle = null;
    this.mic.disarmBargeIn();
    this.mic.clearSilence();
    this.mic.stop();
  }
}
