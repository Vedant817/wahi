import {
  BED_MISHEAR,
  COLOUR_CORRECTION,
  EN,
  ENGLISH_ORDER,
  MUMMY_ORDER,
  P,
  SAMPLE_UTTERANCE,
  SCRIPTED_ANSWERS,
  TIME_CORRECTION,
} from "../data/script";
import type {
  Clause,
  ClauseId,
  DemoFlags,
  EngineSnapshot,
  EngineView,
  Job,
  JobStatus,
  Language,
  WahiState,
} from "../types";
import {
  applyCorrection,
  colourMentions,
  detectAmbiguity,
  detectLanguage,
  isConfirm,
  isRejection,
  isSameClause,
  parseJobChoice,
  parseOrder,
  parseSpeaker,
  spokenFor,
  type ParsedOrder,
} from "./parse";
import { listen, ListenError, speechSupported, type ListenHandle, type ListenResult } from "./listen";
import { blendProfiles, compareProfiles, MicMonitor } from "./mic";
import { initVoices, speak, stopSpeaking, voiceSummary, type SpeakHandle } from "./speech";
import { WahiStore } from "./store";
import { speechErrorMessage } from "./speech-errors";

export type EngineRole = "stage" | "customer" | "worker";

/** The readback order is the spec's order, not the storage order. */
export const READBACK: ClauseId[] = ["garment", "fit", "colour", "place", "time", "person"];

const DEFAULT_FLAGS: DemoFlags = {
  forceDifferentVoice: false,
  forceOffline: false,
  openSecondJob: false,
  autoBargeIn: false,
  muteTts: false,
};

const VOICE_MATCH_LIMIT = 0.82;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function copy(lang: Language, key: keyof typeof P): string {
  return lang === "en" ? EN[key] : P[key];
}

function initialView(): EngineView {
  return {
    phase: "idle",
    transcript: "",
    prompt: null,
    activeClause: null,
    draft: null,
    jobTitle: null,
    jobId: null,
    listeningFor: null,
    error: null,
    note: null,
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

function jobGarment(job: Job): string {
  return job.clauses.find((c) => c.id === "garment")?.value ?? job.title;
}

/**
 * One engine drives the customer flow and, in stage mode, the simulated
 * worker call. All speech and listening is browser-native, so the whole
 * demo runs without a backend or a paid API.
 */
export class WahiEngine {
  readonly role: EngineRole;
  private store: WahiStore;
  private mic = new MicMonitor();
  private view: EngineView = initialView();
  private flags: DemoFlags = { ...DEFAULT_FLAGS };
  private snapshot: EngineSnapshot;
  private listeners = new Set<() => void>();

  private runId = 0;
  private destroyed = false;
  private readClauses = new Set<ClauseId>();
  private semanticRetries = 0;
  private draft: Clause[] | null = null;
  private activeJobId: string | null = null;
  private lang: Language = "hi";
  private inputLanguage: Language | null = null;
  private speakHandle: SpeakHandle | null = null;
  private listenHandle: ListenHandle | null = null;
  private demoFlow = false;
  private pendingBarge: ClauseId | null = null;
  private scripted: Partial<Record<"order" | "job" | "speaker" | "repair" | "confirm" | "colour" | "worker", string>> = {};
  private events: Array<{ id: number; text: string; at: number }> = [];
  private eventId = 0;
  private callTimer: ReturnType<typeof setInterval> | null = null;
  private unsubscribe: (() => void) | null = null;
  private lastLevel = 0;
  private lastLevelAt = 0;

  constructor(role: EngineRole = "stage") {
    this.role = role;
    this.store = new WahiStore();
    this.snapshot = {
      view: this.view,
      state: this.store.getState(),
      flags: this.flags,
      syncStatus: this.store.getSyncStatus(),
      role,
      inputMode: "live",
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
    this.syncWorker(state);

    this.unsubscribe = this.store.subscribe((next) => {
      this.view.queued = next.jobs.some((j) => j.status === "queued");
      this.syncWorker(next);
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
    this.store.destroy();
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.onOnline);
      window.removeEventListener("offline", this.onOffline);
    }
    this.listeners.clear();
  };

  /* ---------------------------------------------------------------- *
   * Public controls
   * ---------------------------------------------------------------- */

  setLanguage = (lang: Language): void => {
    if (!["idle", "done", "error"].includes(this.view.phase)) return;
    this.inputLanguage = lang;
    this.lang = lang;
    this.setView({ lang });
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
    if (this.view.phase === "speaking" || this.view.phase === "repair") {
      this.bargeInNow();
      return;
    }
    if (this.view.phase === "listening") {
      this.listenHandle?.stop();
      return;
    }
    this.demoFlow = false;
    this.flags = { ...this.flags, muteTts: false };
    this.scripted = {};
    this.pendingBarge = null;
    await this.startFlow();
  };

  /** Run one of the deterministic demo scenarios with scripted transcripts. */
  runScenario = async (kind: "order" | "barge" | "mummy" | "noisy" | "english" | "offline" | "twojobs"): Promise<void> => {
    if (this.role === "worker") return;
    this.cancel();
    this.demoFlow = true;
    this.scripted = {};
    this.pendingBarge = null;
    this.setFlag("forceDifferentVoice", false);
    this.setFlag("openSecondJob", false);
    this.setFlag("forceOffline", kind === "offline");

    switch (kind) {
      case "order":
        this.scripted.order = SAMPLE_UTTERANCE;
        break;
      case "barge":
        this.scripted.order = SAMPLE_UTTERANCE;
        this.scripted.repair = COLOUR_CORRECTION;
        this.pendingBarge = "colour";
        break;
      case "mummy":
        this.scripted.order = MUMMY_ORDER;
        this.scripted.speaker = "mummy";
        this.flags.forceDifferentVoice = true;
        break;
      case "noisy":
        this.scripted.order = BED_MISHEAR;
        this.scripted.colour = "laal";
        break;
      case "english":
        this.scripted.order = ENGLISH_ORDER;
        break;
      case "offline":
        this.setFlag("forceOffline", true);
        this.scripted.order = SAMPLE_UTTERANCE;
        break;
      case "twojobs":
        this.setFlag("openSecondJob", true);
        this.scripted.order = SAMPLE_UTTERANCE;
        this.scripted.job = "blouse";
        break;
    }

    await this.startFlow();
  };

  /** The visible "barge in" affordance, and the auto-barge for the demo. */
  bargeInNow = (): void => {
    if (this.view.phase !== "speaking" || !this.view.activeClause) return;
    this.onBarge(this.runId, this.view.activeClause);
  };

  sendFromButton = async (): Promise<void> => {
    if (this.view.phase !== "confirm") return;
    if (this.speakHandle) return;
    const run = ++this.runId;
    this.stopListening();
    await this.send(run);
  };

  /** Worker answers the incoming call. */
  answerCall = async (): Promise<void> => {
    if (this.role === "customer") return;
    const state = this.store.getState();
    const job =
      state.jobs.find((j) => j.id === this.view.workerJobId && (j.status === "ringing" || j.status === "in_call")) ??
      state.jobs.filter((j) => j.status === "ringing").sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!job) return;

    const run = ++this.runId;
    this.lang = job.lang;
    this.view.callPhase = "in_call";
    this.view.workerJobId = job.id;
    this.view.callSeconds = 0;
    this.view.workerLine = null;
    this.view.workerTalking = true;
    this.view.phase = "speaking";
    this.updateJob({ ...job, status: "in_call", callStartedAt: Date.now() });
    this.startCallTimer();
    this.log(`Call answered · ${job.title}`);

    this.lang = job.lang;
    if (!this.demoFlow) await this.mic.start();
    if (run !== this.runId) return;
    await this.speakWorker(job, run);
  };

  /** A scripted worker reply: "haan", "time", or free text. */
  workerReply = async (input: "haan" | "time" | string): Promise<void> => {
    if (this.role === "customer") return;
    const job = this.workerJob();
    if (!job || job.status !== "in_call" || this.view.workerTalking) return;
    this.runId++;
    this.listenHandle?.stop();
    this.speakHandle?.cancel();
    this.mic.disarmBargeIn();
    this.mic.clearSilence();
    const run = ++this.runId;
    const text = input === "haan" ? "haan" : input === "time" ? TIME_CORRECTION : input;
    await this.handleWorkerReply(job, text, run);
  };

  declineCall = (): void => {
    const job = this.workerJob();
    if (!job) return;
    this.runId++;
    this.stopListening();
    this.speakHandle?.cancel();
    this.stopCallTimer();
    this.mic.stop();
    if (job.status === "ringing" || job.status === "in_call") {
      this.updateJob({ ...job, status: "open", callStartedAt: undefined });
    }
    this.setView({ callPhase: "ended", workerTalking: false, workerLine: "Call cut.", phase: "idle" });
    this.log("Call declined");
  };

  hangUp = (): void => {
    this.declineCall();
  };

  /** Clear the queued state and ring now (used by the offline demo). */
  signalBack = (): void => {
    if (this.flags.forceOffline) this.setFlag("forceOffline", false);
    this.flushQueue();
  };

  setFlag = (flag: keyof DemoFlags, value?: boolean): void => {
    const next = value ?? !this.flags[flag];
    if (flag === "muteTts" && this.speakHandle) return;
    this.flags = { ...this.flags, [flag]: next };

    if (flag === "openSecondJob") {
      const state = this.store.getState();
      const kurta = state.jobs.find((j) => j.id === "kurta");
      if (kurta && !["accepted", "ringing", "in_call", "queued"].includes(kurta.status)) {
        this.updateJob({ ...kurta, status: next ? "open" : "draft" });
      }
    }
    if (flag === "forceOffline" && !next) this.flushQueue();
    if (flag === "muteTts" && next) stopSpeaking();
    this.emit();
  };

  enableSync = (room: string): void => {
    this.store.enableSync(room);
    this.log("External sync unavailable; use same-origin browser windows.");
    this.emit();
  };

  disableSync = (): void => {
    this.store.disableSync();
    this.log("Sync off");
    this.emit();
  };

  resetDemo = (): void => {
    this.cancel();
    this.mic.stop();
    this.stopCallTimer();
    this.flags = { ...DEFAULT_FLAGS };
    this.scripted = {};
    this.demoFlow = false;
    this.draft = null;
    this.pendingBarge = null;
    this.store.reset();
    const state = this.store.getState();
    const active = state.jobs.find((j) => j.id === state.activeJobId) ?? state.jobs[0];
    this.activeJobId = active?.id ?? null;
    this.lang = active?.lang ?? "hi";
    this.view = initialView();
    this.view.jobId = active?.id ?? null;
    this.view.jobTitle = active?.title ?? null;
    this.view.lang = this.lang;
    this.events = [];
    this.emit();
  };

  /* ---------------------------------------------------------------- *
   * Customer flow
   * ---------------------------------------------------------------- */

  private startFlow = async (): Promise<void> => {
    const run = ++this.runId;
    this.draft = null;
    this.readClauses.clear();
    this.semanticRetries = 0;
    this.setView({
      phase: "thinking",
      transcript: "",
      prompt: null,
      activeClause: null,
      listeningFor: null,
      error: null,
      draft: null,
      jobId: null,
      jobTitle: null,
      lang: this.lang,
    });

    const micOk = this.demoFlow ? false : await this.mic.start();
    if (run !== this.runId) return;
    this.setView({ micReady: micOk, unsupported: !speechSupported() });
    if (!micOk && !this.demoFlow) {
      this.fail(run, "Microphone unavailable. Allow microphone access in a supported browser, or choose a labelled scripted example below.");
      return;
    }

    const state = this.store.getState();
    const open = state.jobs.filter((j) => j.status === "open");
    if (open.length >= 2) {
      const chosen = await this.askJob(run, open);
      if (!chosen || run !== this.runId) return;
    } else {
      const preferred =
        state.jobs.find((j) => j.id === state.activeJobId) ?? open[0] ?? state.jobs[0];
      if (preferred) this.selectJob(preferred.id);
    }

    if (!this.draft) {
      this.fail(run, P.noSpeech);
      return;
    }

    await this.captureOrder(run, 0);
  };

  private selectJob(id: string): void {
    const job = this.store.getState().jobs.find((j) => j.id === id);
    if (!job) return;
    this.activeJobId = job.id;
    this.draft = job.clauses.map((c) => ({ ...c, changed: false, source: "memory" }));
    this.lang = (!this.demoFlow ? this.inputLanguage : null) ?? job.lang ?? "hi";
    this.setView({
      jobId: job.id,
      jobTitle: job.title,
      draft: this.draft,
      lang: this.lang,
    });
  }

  private askJob = async (run: number, jobs: Job[]): Promise<boolean> => {
    const prompt = copy(this.lang, "job");
    this.setView({ phase: "listening", listeningFor: "job", prompt, lang: this.lang });
    await this.say(prompt, run);
    if (run !== this.runId) return false;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.hear("job", {
        demoDefault: SCRIPTED_ANSWERS.job,
        timeoutMs: 6500,
        run,
      });
      if (run !== this.runId) return false;
      const choice = res ? parseJobChoice(res.transcript) : null;
      if (choice) {
        const job =
          jobs.find((j) => jobGarment(j).toLowerCase().includes(choice)) ??
          jobs.find((j) => j.title.toLowerCase().includes(choice)) ??
          jobs[0];
        this.selectJob(job.id);
        this.setView({ transcript: res?.transcript ?? choice });
        this.log(`Job chosen · ${job.title}`);
        return true;
      }
      if (attempt === 0) {
        await this.say(P.again, run);
        if (run !== this.runId) return false;
      }
    }

    this.fail(run, "Please choose blouse or kurta clearly. No order was changed.");
    return false;
  };

  private captureOrder = async (run: number, attempt: number): Promise<void> => {
    this.setView({
      phase: "listening",
      listeningFor: "order",
      prompt: copy(this.lang, "listen"),
      transcript: "",
      error: null,
    });
    this.mic.startProfile();
    this.mic.watchSilence(3200, () => {
      if (run === this.runId) this.listenHandle?.stop();
    });

    try {
      const res = await this.hear("order", {
        demoDefault: SCRIPTED_ANSWERS.order,
        long: true,
        timeoutMs: 15000,
        run,
      });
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

      if (code === "not-allowed" && !this.demoFlow) {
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
    this.setView({ phase: "thinking", listeningFor: null, transcript: text, prompt: null });
    const lang = detectLanguage(text);
    this.lang = lang;
    this.setView({ lang });

    const state = this.store.getState();
    const profile = state.voiceProfile;
    const differs =
      this.flags.forceDifferentVoice ||
      Boolean(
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
        this.fail(run, "Please identify Priya or Mummy before changing this order.");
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
      this.log(ambiguity === "colour" ? "Heard 'bed' · checking colour" : "Heard 'west' · checking waist");
      const resolved = await this.resolveAmbiguity(ambiguity, text, run);
      if (run !== this.runId) return;
      if (resolved === null) { this.fail(run, "That detail is still unclear. Please start again; no order was sent."); return; }
      fixed = resolved;
    }

    if (/^(wahi|same|the same|वही)[.!।\s]*$/i.test(fixed.trim())) {
      await this.readback(run, 0);
      return;
    }
    const parsed = parseOrder(fixed, this.draft ?? []);
    if (Object.keys(parsed).length === 0) {
      if (this.semanticRetries++ >= 1) { this.fail(run, "No supported order detail was recognised. Please start again."); return; }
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

  private askSpeaker = async (run: number): Promise<"priya" | "mummy" | null> => {
    const prompt = copy(this.lang, "speaker");
    this.setView({ phase: "listening", listeningFor: "speaker", prompt });
    await this.say(prompt, run);
    if (run !== this.runId) return null;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.hear("speaker", {
        demoDefault: SCRIPTED_ANSWERS.speaker,
        timeoutMs: 6500,
        run,
      });
      if (run !== this.runId) return null;
      const who = res ? parseSpeaker(res.transcript) : null;
      if (who) {
        const job = this.store.getState().jobs.find((j) => j.owner === who);
        if (job) this.selectJob(job.id);
        this.store.set((s) => ({ ...s, lastSpeaker: who }));
        this.flags = { ...this.flags, forceDifferentVoice: false };
        this.setView({ transcript: res?.transcript ?? who });
        this.log(`Speaker · ${who}`);
        return who;
      }
      if (attempt === 0) {
        await this.say(P.again, run);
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
    const prompt = kind === "colour" ? P.colour : P.waist;
    this.setView({ phase: "repair", prompt, listeningFor: "repair" });
    await this.say(prompt, run);
    if (run !== this.runId) return text;

    const res = await this.hear(kind === "colour" ? "colour" : "repair", {
      demoDefault: kind === "colour" ? SCRIPTED_ANSWERS.colour : "haan",
      timeoutMs: 6500,
      run,
    });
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
      const same = isSameClause(clause, parsedClause);
      return {
        ...clause,
        value: parsedClause.value,
        spokenHi: parsedClause.spokenHi ?? clause.spokenHi,
        spokenEn: parsedClause.spokenEn ?? clause.spokenEn,
        changed: !same,
        accepted: same,
        source: same ? ("memory" as const) : ("utterance" as const),
      };
    });
    this.draft = next;
    this.setView({ draft: next, lang });
  }

  private readback = async (run: number, from: number): Promise<void> => {
    if (!this.draft) return;
    for (let i = from; i < READBACK.length; i++) {
      if (run !== this.runId) return;
      const id = READBACK[i];
      const clause = this.draft.find((c) => c.id === id);
      if (!clause) continue;

      this.setView({ phase: "speaking", activeClause: id, listeningFor: null, prompt: null });
      const handle = speak(spokenFor(clause, this.lang), {
        lang: this.lang,
        muted: this.flags.muteTts,
      });
      this.speakHandle = handle;
      this.mic.armBargeIn(() => this.onBarge(run, id));

      if (this.pendingBarge === id) {
        this.pendingBarge = null;
        setTimeout(() => {
          if (run === this.runId && this.view.activeClause === id) {
            this.log("Demo barge-in · colour");
            this.onBarge(run, id);
          }
        }, this.flags.muteTts ? 350 : 1050);
      }

      const result = await handle.promise;
      this.mic.disarmBargeIn();
      if (this.speakHandle === handle) this.speakHandle = null;
      if (run !== this.runId) return;
      if (result.cancelled) return;
      if (!result.ok) { this.fail(run, "Readback failed. Enable a speech voice and try again; the order has not been sent."); return; }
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
    void this.repair(run, id);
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
    });
    this.log(`Barge-in · ${id}`);
    await this.say(this.lang === "en" ? "Yes?" : "हाँ?", run);
    if (run !== this.runId) return;

    let corrected: Clause | null = null;
    for (let attempt = 0; attempt < 2 && !corrected; attempt++) {
      const res = await this.hear("repair", {
        demoDefault: SCRIPTED_ANSWERS.repair,
        timeoutMs: 8000,
        run,
      });
      if (run !== this.runId) return;
      if (!res) break;
      corrected = applyCorrection(clause, res.transcript, this.lang);
      this.setView({ transcript: res.transcript });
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

    const next = this.draft?.map((c) =>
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

  private askConfirm = async (run: number): Promise<void> => {
    const prompt = copy(this.lang, "confirm");
    this.setView({ phase: "confirm", prompt, listeningFor: "confirm", activeClause: null });
    await this.say(prompt, run);
    if (run !== this.runId) return;

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.hear("confirm", {
        demoDefault: SCRIPTED_ANSWERS.confirm,
        timeoutMs: 8000,
        run,
      });
      if (run !== this.runId) return;
      if (res && isConfirm(res.transcript)) {
        await this.send(run);
        return;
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
  };

  private send = async (run: number): Promise<void> => {
    const job = this.job();
    if (!job || !this.draft || run !== this.runId) return;
    if (this.draft.some(c => !this.readClauses.has(c.id))) { this.fail(run, "Every detail must finish readback before sending."); return; }
    this.mic.stop();
    const clauses = this.draft.map((c) => ({ ...c, accepted: true }));
    const offline = this.isOffline();
    const status: JobStatus = offline ? "queued" : "ringing";
    const nextJob: Job = {
      ...job,
      clauses,
      lang: this.lang,
      status,
      queuedAt: offline ? Date.now() : undefined,
      acceptedAt: undefined,
    };
    this.updateJob(nextJob);
    this.draft = clauses;
    const message = copy(this.lang, offline ? "offline" : "sent");
    this.setView({
      phase: offline ? "queued" : "sent",
      draft: clauses,
      prompt: message,
      listeningFor: null,
      queued: offline,
      activeClause: null,
    });
    this.log(offline ? "No signal · queued" : `Sent to Salim · ${job.title}`);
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
    this.log("Stopped · no speech");
  }

  private toIdle(): void {
    this.runId++;
    this.stopListening();
    this.speakHandle?.cancel();
    this.speakHandle = null;
    this.mic.disarmBargeIn();
    this.mic.clearSilence();
    this.mic.stop();
    this.setView({
      phase: "idle",
      prompt: null,
      activeClause: null,
      listeningFor: null,
      transcript: "",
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
      await this.say(line, run);
      await pause(180);
    }

    if (run !== this.runId) return;
    const prompt = copy(lang, "worker");
    this.setView({ workerLine: prompt, workerTalking: true });
    await this.say(prompt, run);
    if (run !== this.runId) return;
    this.setView({ workerTalking: false, phase: "listening", listeningFor: "worker" });
    await this.askWorker(lang, run);
  };

  private askWorker = async (lang: Language, run: number): Promise<void> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.hear("worker", {
          demoDefault: SCRIPTED_ANSWERS.worker,
          timeoutMs: 8000,
          run,
          forceReal: true,
        });
        if (run !== this.runId) return;
        if (res) {
          await this.handleWorkerReply(this.workerJob(), res.transcript, run);
          return;
        }
      } catch (err) {
        if (run !== this.runId) return;
        const code = err instanceof ListenError ? err.code : "unknown";
        if (code === "not-allowed") break;
      }
      if (attempt === 0) {
        await this.say(lang === "en" ? "Yes, or correct one thing?" : "हाँ, या एक बात सुधारनी है?", run);
        if (run !== this.runId) return;
      }
    }
    this.setView({ phase: "listening", listeningFor: "worker", workerTalking: false });
  };

  private handleWorkerReply = async (job: Job | null, text: string, run: number): Promise<void> => {
    if (!job) return;
    const lang = job.lang;
    this.setView({ phase: "thinking", workerTalking: false, transcript: text, listeningFor: null });
    this.log(`Worker said · "${text}"`);

    if (isConfirm(text)) {
      await this.finishCall(job, run);
      return;
    }

    const order: ClauseId[] = ["time", "colour", "fit", "garment", "place", "person"];
    let corrected: Clause | null = null;
    let correctedId: ClauseId | null = null;
    for (const id of order) {
      const clause = job.clauses.find((c) => c.id === id);
      if (!clause) continue;
      const next = applyCorrection(clause, text, lang);
      if (next && !isSameClause(clause, next)) {
        corrected = next;
        correctedId = id;
        break;
      }
    }

    if (!corrected || !correctedId) {
      await this.say(copy(lang, "again"), run);
      if (run !== this.runId) return;
      await this.say(copy(lang, "worker"), run);
      if (run !== this.runId) return;
      this.setView({ phase: "listening", listeningFor: "worker" });
      await this.askWorker(lang, run);
      return;
    }

    const clauses = job.clauses.map((c) =>
      c.id === correctedId
        ? { ...corrected!, accepted: true, changed: true, source: "correction" as const }
        : c,
    );
    const nextJob = { ...job, clauses };
    this.updateJob(nextJob);
    this.setView({
      workerLine: spokenFor(corrected, lang),
      workerTalking: true,
      transcript: text,
    });
    this.log(`Worker corrected · ${correctedId} → ${corrected.value}`);
    await this.say(spokenFor(corrected, lang), run);
    if (run !== this.runId) return;
    await this.finishCall(nextJob, run);
  };

  private finishCall = async (job: Job, run: number): Promise<void> => {
    const latest = this.store.getState().jobs.find((j) => j.id === job.id) ?? job;
    const time = latest.clauses.find((c) => c.id === "time");
    const line = time ? timePhrase(time, latest.lang) : latest.lang === "en" ? "Okay." : "ठीक है।";
    this.setView({ workerLine: line, workerTalking: true, phase: "speaking" });
    await this.say(line, run);
    if (run !== this.runId) return;

    const clauses = latest.clauses.map((c) => ({ ...c, accepted: true }));
    this.updateJob({
      ...latest,
      clauses,
      status: "accepted",
      acceptedAt: Date.now(),
    });
    this.stopCallTimer();
    this.mic.stop();
    this.setView({
      callPhase: "ended",
      workerTalking: false,
      phase: "done",
      workerLine: line,
      listeningFor: null,
    });
    this.log(`Accepted · ${latest.title}`);
  };

  /* ---------------------------------------------------------------- *
   * Listening and speaking primitives
   * ---------------------------------------------------------------- */

  private hear = async (
    kind: "order" | "job" | "speaker" | "repair" | "confirm" | "colour" | "worker",
    opts: {
      demoDefault: string;
      long?: boolean;
      timeoutMs?: number;
      run: number;
      forceReal?: boolean;
    },
  ): Promise<ListenResult | null> => {
    const scripted = this.scripted[kind];
    const useDemo =
      scripted !== undefined ||
      (!opts.forceReal && this.demoFlow);

    if (useDemo) {
      const text = scripted ?? opts.demoDefault;
      await pause(opts.long ? 1150 : 850);
      if (opts.run !== this.runId) return null;
      this.setView({ transcript: text });
      return {
        transcript: text,
        alternatives: [text],
        via: "demo",
        lang: detectLanguage(text),
      };
    }

    const handle = listen({
      demoDefault: opts.demoDefault,
      long: opts.long,
      timeoutMs: opts.timeoutMs,
      demo: false,
      fallbackOnError: false,
      transport: "auto",
      onRecording: () => {
        this.mic.clearSilence();
        if (opts.run === this.runId) this.setView({ note: "Recording locally. Speak, then tap the button again when finished. The transcript appears after recording stops." });
      },
      lang: this.lang === "en" ? "en-IN" : "hi-IN",
      onProcessing: () => {
        if (opts.run === this.runId) this.setView({ phase: "thinking", prompt: "Transcribing on this computer…", note: "Usually a few seconds. This request stops after 30 seconds; Reset demo cancels it." });
      },
      onInterim: (text) => {
        if (opts.run === this.runId) this.setView({ transcript: text });
      },
    });
    this.listenHandle = handle;
    try {
      const result = await handle.promise;
      return result;
    } catch (error) {
      if (kind === "order") throw error;
      const code = error instanceof ListenError ? error.code : "unknown";
      this.log(`No recognised reply · ${kind} · ${code}`);
      if (!["no-speech", "aborted"].includes(code)) {
        this.fail(opts.run, speechErrorMessage(code));
        this.cancel();
      }
      return null;
    } finally {
      if (this.listenHandle === handle) this.listenHandle = null;
    }
  };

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
      this.fail(run, "Speech playback failed. Enable a device voice and restart the conversation.");
      this.cancel();
      return false;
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

  private updateJob = (job: Job): void => {
    this.store.set((state) => ({
      ...state,
      jobs: state.jobs.map((j) => (j.id === job.id ? { ...job, updatedAt: Date.now() } : j)),
      activeJobId: state.activeJobId ?? job.id,
    }));
  };

  private isOffline(): boolean {
    if (this.flags.forceOffline) return true;
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  private flushQueue = (): void => {
    if (this.isOffline()) return;
    const state = this.store.getState();
    const queued = state.jobs.filter((j) => j.status === "queued");
    if (!queued.length) return;
    for (const job of queued) {
      this.updateJob({ ...job, status: "ringing" });
    }
    this.log(`Signal back · ${queued.length} call ringing`);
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
    const inCall = state.jobs.find((j) => j.id === this.view.workerJobId && j.status === "in_call")
      ?? state.jobs.find(j => j.status === "in_call");
    if (inCall) {
      if (this.view.callPhase !== "in_call") {
        // A restored call must replay its accepted details before taking a reply.
        this.view.callPhase = "ringing";
        this.view.workerJobId = inCall.id;
      }
      return;
    }
    const ringing = state.jobs
      .filter((j) => j.status === "ringing")
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (ringing) {
      if (this.view.callPhase === "none" || this.view.callPhase === "ended") {
        this.view.callPhase = "ringing";
        this.view.workerJobId = ringing.id;
        this.view.workerLine = null;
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
    if (params.get("reset") === "1") {
      this.store.reset();
      params.delete("reset");
      const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}`;
      window.history.replaceState(null, "", next);
    }
    // Public relay activation via URL is intentionally unsupported.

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
      role: this.role,
      inputMode: this.demoFlow ? "scripted" : "live",
      events: this.events,
    };
    for (const listener of this.listeners) listener();
  }

  private cancel(): void {
    this.runId++;
    this.stopListening();
    this.speakHandle?.cancel();
    this.speakHandle = null;
    this.mic.disarmBargeIn();
    this.mic.clearSilence();
    this.mic.stop();
  }
}
