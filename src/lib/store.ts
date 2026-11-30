import { emptyState, roomCode } from "../data/seed";
import type { Job, WahiState } from "../types";
import type { SyncStatus } from "./relay";

export const WORKSPACE_KEY = "wahi.v2.workspace";
export const ROOM_SHARE_KEY = "wahi.v2.workspace.room-share";

type PendingRoomWrite = { jobId: string; revision: number; generation: number | null };
type RoomShare = { room: string; jobId: string; pending?: PendingRoomWrite & { job: Job; submitted?: Job } };

export function normalizeRoomCode(room: string): string {
  return room.trim().toLowerCase();
}

export function validRoomCode(room: string): boolean {
  return /^[a-f0-9]{32}$/.test(room);
}

function savedRoomShare(): RoomShare | null {
  try {
    const share = JSON.parse(localStorage.getItem(ROOM_SHARE_KEY) ?? "null");
    return typeof share?.room === "string" && validRoomCode(share.room) && typeof share.jobId === "string"
      ? share : null;
  } catch {
    return null;
  }
}

function validClause(clause: unknown, ids: Set<string>): boolean {
  if (!clause || typeof clause !== "object") return false;
  const c = clause as { id?: unknown; value?: unknown; label?: unknown; spokenHi?: unknown; spokenEn?: unknown; accepted?: unknown };
  return typeof c.id === "string" && ids.has(c.id) &&
    typeof c.value === "string" &&
    typeof c.label === "string" &&
    typeof c.spokenHi === "string" &&
    typeof c.spokenEn === "string" &&
    typeof c.accepted === "boolean";
}

function validClauseList(clauses: unknown, ids: Set<string>): boolean {
  return Array.isArray(clauses) &&
    clauses.length === 6 &&
    new Set(clauses.map((clause) => (clause as { id?: unknown })?.id)).size === 6 &&
    clauses.every((clause) => validClause(clause, ids));
}

function valid(state: unknown): state is WahiState {
  if (!state || typeof state !== "object") return false;
  const s = state as WahiState;
  const ids = new Set(["garment", "fit", "colour", "place", "person", "time"]);
  return (
    s.version === 1 &&
    typeof s.room === "string" &&
    Number.isFinite(s.updatedAt) &&
    (s.lastSpeaker === null || typeof s.lastSpeaker === "string") &&
    Array.isArray(s.jobs) &&
    s.jobs.length <= 50 &&
    (s.activeJobId === null || s.jobs.some((job) => job?.id === s.activeJobId)) &&
    s.jobs.every(
      (job) =>
        job &&
        typeof job.id === "string" &&
        typeof job.title === "string" &&
        typeof job.owner === "string" &&
        job.owner.length > 0 &&
        typeof job.customerName === "string" &&
        job.customerName.trim().length > 0 &&
        typeof job.workerName === "string" &&
        job.workerName.trim().length > 0 &&
        ["hi", "en"].includes(job.lang) &&
        ["draft", "open", "queued", "ringing", "in_call", "review", "accepted"].includes(job.status) &&
        Number.isFinite(job.updatedAt) &&
        validClauseList(job.clauses, ids) &&
        (job.previousAgreement === undefined || (
          !!job.previousAgreement &&
          typeof job.previousAgreement === "object" &&
          ["hi", "en"].includes(job.previousAgreement.lang) &&
          validClauseList(job.previousAgreement.clauses, ids) &&
          (job.previousAgreement.acceptedAt === undefined || Number.isFinite(job.previousAgreement.acceptedAt))
        )) &&
        (job.proposal === undefined || validClause(job.proposal, ids)),
    )
  );
}

function load(key: string): {
  state: WahiState; warning: string | null; sharedJobId?: string; pending?: { jobId: string; revision: number; generation: number | null }; submitted?: string;
} {
  try {
    const share = savedRoomShare();
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (valid(parsed)) {
        const { sharedJobId, pendingRoomWrite, ...state } =
          parsed as WahiState & { sharedJobId?: string; pendingRoomWrite?: { jobId: string; revision: number; generation: number | null; submitted?: Job } };
        const room = share?.room ?? state.room;
        const pending = share ? share.pending : pendingRoomWrite;
        let submitted: string | undefined;
        if (share?.pending?.job && share.pending.jobId === share.jobId) {
          const restored = [...state.jobs.filter(job => job.id !== share.jobId), share.pending.job];
          const activeJobId = restored.some(job => job.id === state.activeJobId) ? state.activeJobId : restored[0]?.id ?? null;
          if (valid({ ...state, jobs: restored, activeJobId })) state.jobs = restored;
          if (share.pending.submitted && valid({ ...state, jobs: [share.pending.submitted], activeJobId: share.jobId })) {
            submitted = JSON.stringify(share.pending.submitted);
          }
        } else if (pendingRoomWrite?.submitted && pendingRoomWrite.jobId &&
            valid({ ...state, jobs: [pendingRoomWrite.submitted], activeJobId: pendingRoomWrite.jobId })) {
          submitted = JSON.stringify(pendingRoomWrite.submitted);
        }
        return {
          state: { ...state, room: validRoomCode(room) ? room : roomCode(), syncEnabled: false },
          warning: null,
          sharedJobId: share?.jobId ?? (validRoomCode(room) && state.jobs.some(job => job.id === sharedJobId)
            ? sharedJobId : undefined),
          pending: validRoomCode(room) && pending && Number.isSafeInteger(pending.revision) &&
            pending.revision >= 0 && state.jobs.some(job => job.id === pending.jobId) ? pending : undefined,
          submitted,
        };
      }
      return {
        state: emptyState(),
        warning: "Saved orders on this browser could not be read and were reset cleanly.",
      };
    }
  } catch {
    return {
      state: emptyState(),
      warning: "Browser storage is unavailable or unreadable; starting with a clean workspace.",
    };
  }
  return { state: emptyState(), warning: null };
}

function recordId(value: unknown): string | null {
  if (!value || typeof value !== "object" || !("id" in value)) return null;
  const id = (value as { id: unknown }).id;
  return typeof id === "string" ? id : null;
}

function overlayEdits(base: unknown, edited: unknown, remote: unknown): unknown {
  if (Array.isArray(edited) && Array.isArray(base) && Array.isArray(remote)) {
    const keyed = [edited, base, remote].every((list) => list.every((item) => recordId(item)));
    if (keyed) {
      // A room can return colour and fit in a different order. Match by id.
      return remote.map((current) => {
        const id = recordId(current);
        const item = edited.find((candidate) => recordId(candidate) === id);
        const before = base.find((candidate) => recordId(candidate) === id);
        if (!item || !before || JSON.stringify(item) === JSON.stringify(before)) return current;
        if (current && typeof item === "object" && typeof current === "object") return overlayEdits(before, item, current);
        return item;
      });
    }
    return edited.map((item, index) => {
      const before = base[index];
      const current = remote[index];
      if (JSON.stringify(item) === JSON.stringify(before)) return current ?? item;
      if (item && before && current && typeof item === "object") return overlayEdits(before, item, current);
      return item;
    });
  }
  if (edited && base && remote && typeof edited === "object" && typeof base === "object" && typeof remote === "object") {
    const editedRecord = edited as Record<string, unknown>;
    const baseRecord = base as Record<string, unknown>;
    const remoteRecord = remote as Record<string, unknown>;
    const out: Record<string, unknown> = { ...remoteRecord };
    const keys = new Set([...Object.keys(editedRecord), ...Object.keys(baseRecord)]);
    for (const key of keys) {
      const before = baseRecord[key];
      const after = editedRecord[key];
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      if (after === undefined) {
        delete out[key];
        continue;
      }
      const current = remoteRecord[key];
      out[key] = before && current && typeof after === "object"
        ? overlayEdits(before, after, current)
        : after;
    }
    return out;
  }
  return JSON.stringify(edited) === JSON.stringify(base) ? remote : edited;
}

function scrubForRelay(state: WahiState): WahiState {
  // Never transmit on-device acoustic voice features to the room relay.
  return { ...state, voiceProfile: null, syncEnabled: true };
}

export class WahiStore {
  private key = WORKSPACE_KEY;
  private state: WahiState;
  private loadWarning: string | null;
  private listeners = new Set<(state: WahiState) => void>();
  private statusListeners = new Set<(status: SyncStatus) => void>();
  private channel: BroadcastChannel | null = null;
  private syncStatus: SyncStatus = "off";
  private senderId = crypto.randomUUID();
  private storageHandler: ((event: StorageEvent) => void) | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pushing = false;
  private pendingPush = false;
  private connectionId = 0;
  private sharedJobId: string | null = null;
  private ownsRoom = false;
  private roomRevision: number | null = null;
  private roomGeneration: number | null = null;
  /** Successful room writes. A lookup that started earlier must not undo one. */
  private roomEpoch = 0;
  private pulling = false;
  private pullController: AbortController | null = null;
  private pullSerial = 0;
  /** The first unacknowledged room write. A retry must not replace this with a later edit. */
  private unackedSnapshot: string | null = null;
  private savedPending: { jobId: string; revision: number; generation: number | null } | undefined;

  constructor() {
    const loaded = load(this.key);
    this.state = loaded.state;
    this.loadWarning = loaded.warning;
    this.sharedJobId = loaded.sharedJobId ?? null;
    this.savedPending = loaded.pending;
    this.unackedSnapshot = loaded.submitted ?? null;

    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(this.key);
      this.channel.onmessage = (event: MessageEvent) => {
        const data = event.data as { senderId?: string; state?: unknown };
        if (data?.senderId === this.senderId) return;
        this.applyRemote(data?.state, undefined, true);
      };
    }

    if (typeof window !== "undefined") {
      this.storageHandler = (event: StorageEvent) => {
        if (event.key !== this.key || !event.newValue) return;
        try {
          this.applyRemote(JSON.parse(event.newValue), undefined, true);
        } catch {
          // ignore a partial write
        }
      };
      window.addEventListener("storage", this.storageHandler);
    }
  }

  getState = (): WahiState => this.state;

  getLoadWarning = (): string | null => this.loadWarning;

  clearLoadWarning = (): void => {
    this.loadWarning = null;
  };

  subscribe = (listener: (state: WahiState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSyncStatus = (): SyncStatus => this.syncStatus;
  getSharedJobId = (): string | null => this.ownsRoom ? this.sharedJobId : null;
  getRoomJobId = (): string | null => this.state.syncEnabled ? this.sharedJobId : null;
  canUpdateOrder = (jobId?: string): boolean => {
    // A shared order edited while sync is off never reaches the room. Reject it.
    if (!this.state.syncEnabled) return !jobId || !this.isSharedOrder(jobId);
    // A dead room blocks the shared order only. Private orders never enter the relay.
    if (jobId && jobId !== this.sharedJobId) return true;
    return this.roomRevision !== null && this.syncStatus !== "unavailable";
  };
  hasPendingRoomWrite = (): boolean => this.syncStatus !== "live" && (this.pendingPush || this.pushing);
  isSharedOrder = (id: string): boolean => this.getSharedJobId() === id || savedRoomShare()?.jobId === id;

  subscribeStatus = (listener: (status: SyncStatus) => void): (() => void) => {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  };

  set = (updater: (state: WahiState) => WahiState): void => {
    const previous = this.state;
    const next: WahiState = {
      ...updater(this.state),
      version: 1,
      syncEnabled: previous.syncEnabled,
      updatedAt: Math.max(Date.now(), this.state.updatedAt + 1),
    };
    if (next.jobs.length > 50) {
      throw new Error("This workspace supports up to 50 saved orders. Remove an old order first.");
    }
    if (!next.syncEnabled) {
      const sharedId = this.sharedJobId ?? savedRoomShare()?.jobId ?? null;
      if (sharedId) {
        const before = previous.jobs.find((job) => job.id === sharedId) ?? null;
        const after = next.jobs.find((job) => job.id === sharedId) ?? null;
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          throw new Error("Turn room sharing back on before changing the shared order.");
        }
      }
    }
    const changedSharedOrder = next.syncEnabled && this.sharedJobId &&
      previous.jobs.find(job => job.id === this.sharedJobId) !== next.jobs.find(job => job.id === this.sharedJobId);
    if (changedSharedOrder) this.pendingPush = true;
    this.state = next;
    this.persist();
    this.emit();
    this.channel?.postMessage({ senderId: this.senderId, state: next });
    if (changedSharedOrder) void this.pushRoom();
  };

  /** Re-send the current snapshot after a network gap. */
  republish = (): void => {
    if (!this.state.syncEnabled) return;
    if (this.pendingPush) void this.pushRoom();
    else void this.pullRoom();
  };

  reset = (): void => {
    const { room, syncEnabled } = this.state;
    const next = emptyState();
    next.room = room;
    next.syncEnabled = syncEnabled;
    this.set(() => next);
  };

  /** Restore a previously authorized share after navigation or refresh. */
  resumeSync = (room?: string): boolean => {
    if (!this.sharedJobId || (room && room !== this.state.room)) return false;
    const pending = this.savedPending?.jobId === this.sharedJobId ? this.savedPending : undefined;
    this.connect(this.state.room, this.sharedJobId, true, pending?.revision ?? null, pending?.generation ?? null);
    return true;
  };

  enableSync = (room: string, publishExisting = false, sharedJobId: string | null = null): { ok: boolean; room?: string; error?: string } => {
    const clean = normalizeRoomCode(room);
    if (!validRoomCode(clean)) {
      return { ok: false, error: "Use the room code generated by WAHI, or open a worker link." };
    }
    if (!sharedJobId && this.state.jobs.length && clean !== this.state.room) {
      return { ok: false, error: "Open a different room in a separate browser profile to keep your saved orders private." };
    }
    if (publishExisting && !sharedJobId) return { ok: false, error: "Select an order to share first." };
    const resume = !publishExisting && clean === this.state.room ? this.savedPending : undefined;
    this.connect(
      clean,
      resume?.jobId ?? sharedJobId,
      publishExisting,
      publishExisting ? 0 : resume?.revision ?? null,
      publishExisting ? null : resume?.generation ?? null,
    );
    return { ok: true, room: clean };
  };

  private connect(room: string, sharedJobId: string | null, ownsRoom: boolean, pendingRevision: number | null, pendingGeneration: number | null = null): void {
    this.connectionId++;
    this.abortPull();
    this.savedPending = undefined;
    this.sharedJobId = sharedJobId;
    this.ownsRoom = ownsRoom;
    this.roomRevision = pendingRevision;
    this.roomGeneration = pendingGeneration;
    this.pushing = false;
    this.pendingPush = pendingRevision !== null;
    this.state = {
      ...this.state,
      room,
      syncEnabled: true,
      activeJobId: ownsRoom && this.state.jobs.some(job => job.id === sharedJobId) ? sharedJobId : this.state.activeJobId,
    };
    this.persist();
    this.emit();
    this.setSyncStatus("connecting");
    if (this.pendingPush) void this.pushRoom();
    else void this.pullRoom();
    this.startPolling();
  }

  disableSync = (): void => {
    this.connectionId++;
    this.abortPull();
    this.stopPolling();
    if (this.ownsRoom) {
      try {
        localStorage.setItem(ROOM_SHARE_KEY, "null");
      } catch {
        // The connection can still stop if storage is unavailable.
      }
    }
    this.ownsRoom = false;
    this.sharedJobId = null;
    this.pendingPush = false;
    this.unackedSnapshot = null;
    this.pushing = false;
    this.setSyncStatus("off");
    if (this.state.syncEnabled) {
      this.state = {
        ...this.state,
        syncEnabled: false,
        updatedAt: Math.max(Date.now(), this.state.updatedAt + 1),
      };
      this.persist();
      this.emit();
    }
  };

  destroy = (): void => {
    this.connectionId++;
    this.abortPull();
    this.unackedSnapshot = null;
    this.stopPolling();
    this.channel?.close();
    this.channel = null;
    if (this.storageHandler && typeof window !== "undefined") {
      window.removeEventListener("storage", this.storageHandler);
    }
    this.listeners.clear();
    this.statusListeners.clear();
  };

  private setSyncStatus(status: SyncStatus): void {
    if (this.syncStatus === status) return;
    this.syncStatus = status;
    for (const listener of this.statusListeners) listener(status);
  }

  private startPolling(): void {
    this.stopPolling();
    if (typeof window === "undefined") return;
    this.pollTimer = setInterval(() => {
      if (this.syncStatus !== "unavailable") this.republish();
    }, 2500);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private abortPull(): void {
    this.pullController?.abort();
    this.pullController = null;
    this.pulling = false;
  }

  private async pullRoom(): Promise<void> {
    if (typeof fetch === "undefined" || !this.state.syncEnabled || this.pushing || this.pulling) return;
    const room = this.state.room;
    const connectionId = this.connectionId;
    const epoch = this.roomEpoch;
    const serial = ++this.pullSerial;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    this.pullController = controller;
    this.pulling = true;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(room)}`, { cache: "no-store", signal: controller.signal });
      if (connectionId !== this.connectionId || this.pushing || serial !== this.pullSerial || epoch !== this.roomEpoch) return;
      if (res.status === 404) {
        // A create or a newer lookup that finished after this one still owns the room.
        if (epoch === this.roomEpoch && serial === this.pullSerial) this.setSyncStatus("unavailable");
        return;
      }
      if (!res.ok) {
        this.setSyncStatus("error");
        return;
      }
      const data = await res.json();
      if (connectionId !== this.connectionId || this.pushing || serial !== this.pullSerial || epoch !== this.roomEpoch) return;
      if (!this.receiveRoom(data, room)) {
        this.setSyncStatus("error");
        return;
      }
      if (!this.pendingPush) this.setSyncStatus("live");
    } catch {
      if (connectionId === this.connectionId && serial === this.pullSerial && epoch === this.roomEpoch) this.setSyncStatus("error");
    } finally {
      clearTimeout(timer);
      if (this.pullController === controller) {
        this.pullController = null;
        this.pulling = false;
      }
    }
  }

  private async pushRoom(): Promise<void> {
    if (typeof fetch === "undefined" || !this.state.syncEnabled || this.pushing || !this.pendingPush ||
        !this.sharedJobId || this.roomRevision === null) return;
    this.pendingPush = false;
    this.pushing = true;
    this.persist();
    this.setSyncStatus("connecting");
    const room = this.state.room;
    const jobs = this.state.jobs.filter(job => job.id === this.sharedJobId);
    const state = { ...this.state, jobs, activeJobId: jobs[0]?.id ?? null, lastSpeaker: null };
    const connectionId = this.connectionId;
    if (jobs[0] && this.unackedSnapshot === null) this.unackedSnapshot = JSON.stringify(jobs[0]);
    const submittedSnapshot = this.unackedSnapshot;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(room)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          state: scrubForRelay(state),
          expectedRevision: this.roomRevision,
          expectedGeneration: this.roomGeneration,
        }),
        signal: controller.signal,
      });
      if (connectionId !== this.connectionId) return;
      if (res.ok) {
        const { revision, generation } = await res.json();
        if (connectionId !== this.connectionId) return;
        if (!Number.isSafeInteger(revision) || revision !== this.roomRevision + 1) throw new Error("Invalid room revision");
        this.roomRevision = revision;
        this.roomGeneration = Number.isSafeInteger(generation) ? generation : this.roomGeneration;
        this.roomEpoch += 1;
        this.unackedSnapshot = null;
        if (!this.pendingPush) this.setSyncStatus("live");
      } else if (res.status === 409) {
        const data = await res.json();
        if (connectionId !== this.connectionId) return;
        if (data?.revision === 0 && data.state === null) {
          this.pendingPush = true;
          this.setSyncStatus("unavailable");
        } else {
          const serverGeneration = Number.isSafeInteger(data?.generation) ? data.generation as number : null;
          const knownMismatch = this.roomGeneration !== null && serverGeneration !== null && serverGeneration !== this.roomGeneration;
          const unboundCollision = this.roomGeneration === null && serverGeneration !== null &&
            typeof data?.revision === "number" && this.roomRevision !== null && data.revision <= this.roomRevision;
          if (knownMismatch || unboundCollision) {
            // A recreated room must be reviewed. Do not replay the stale write.
            this.loadWarning = "This room was recreated. The unsent edit was not applied. Review the current order before changing it.";
            const adopted = Boolean(data && this.receiveRoom(data, room, true));
            this.pendingPush = false;
            this.unackedSnapshot = null;
            this.setSyncStatus(adopted ? "live" : "error");
          } else {
            // Keep only an edit made after this request was built. The submitted
            // snapshot itself must not be replayed over a newer room withdrawal.
            const localNow = this.state.jobs.find(job => job.id === this.sharedJobId) ?? null;
            const editedAfterSubmit = submittedSnapshot !== null && localNow !== null &&
              JSON.stringify(localNow) !== submittedSnapshot;
            if (!data || typeof data.revision !== "number" || data.revision <= (this.roomRevision ?? -1) || !this.receiveRoom(data, room)) {
              throw new Error("Invalid room conflict response");
            }
            const remoteJob = this.state.jobs.find(job => job.id === this.sharedJobId);
            // Clocks differ between phones. The snapshot shows what this phone
            // changed; the server revision already proved the remote write is newer.
            if (editedAfterSubmit && submittedSnapshot && localNow && remoteJob) {
              const merged = overlayEdits(JSON.parse(submittedSnapshot), localNow, remoteJob) as Job;
              this.state = {
                ...this.state,
                jobs: this.state.jobs.map(job => job.id === remoteJob.id ? merged : job),
              };
              this.pendingPush = true;
              // The next conflict compares against the order this retry submits.
              this.unackedSnapshot = JSON.stringify(merged);
              this.emit();
              this.setSyncStatus("connecting");
            } else {
              this.unackedSnapshot = null;
              this.setSyncStatus("live");
            }
          }
        }
      } else {
        throw new Error("Room delivery failed");
      }
    } catch {
      if (connectionId === this.connectionId) {
        this.pendingPush = true;
        this.setSyncStatus("error");
      }
    } finally {
      clearTimeout(timer);
      if (connectionId === this.connectionId) {
        this.pushing = false;
        this.persist();
        if (this.pendingPush && this.syncStatus === "connecting") void this.pushRoom();
      }
    }
  }

  private receiveRoom(data: { revision?: unknown; generation?: unknown; state?: unknown }, room: string, force = false): boolean {
    const { revision, generation, state } = data ?? {};
    const serverGeneration = Number.isSafeInteger(generation) ? generation as number : null;
    const generationChanged = serverGeneration !== null && this.roomGeneration !== null && serverGeneration !== this.roomGeneration;
    const retarget = force || generationChanged;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1 ||
        !valid(state) || state.room !== room || state.jobs.length > 1 ||
        (!retarget && state.jobs[0] && this.sharedJobId && state.jobs[0].id !== this.sharedJobId)) return false;
    if (!force && !generationChanged && this.roomRevision !== null && revision <= this.roomRevision) {
      if (serverGeneration !== null && this.roomGeneration === null) this.roomGeneration = serverGeneration;
      return true;
    }
    const previousRevision = this.roomRevision;
    const previousGeneration = this.roomGeneration;
    const previousPending = this.pendingPush;
    const previousShared = this.sharedJobId;
    if (generationChanged) {
      this.loadWarning = "This room was recreated. The unsent edit was not applied. Review the current order before changing it.";
    }
    this.roomRevision = revision;
    if (serverGeneration !== null) this.roomGeneration = serverGeneration;
    this.pendingPush = false;
    if (retarget && state.jobs[0]) this.sharedJobId = state.jobs[0].id;
    else this.sharedJobId ??= state.jobs[0]?.id ?? null;
    // A newer room snapshot must not erase an edit another tab has not finished sending.
    // A recreated room drops that edit so the new generation is not overwritten unseen.
    if (!this.applyRemote(state, room, !retarget)) {
      this.roomRevision = previousRevision;
      this.roomGeneration = previousGeneration;
      this.pendingPush = previousPending;
      this.sharedJobId = previousShared;
      return false;
    }
    return true;
  }

  private applyRemote(candidate: unknown, expectedRoom?: string, passive = false): boolean {
    if (!valid(candidate)) return false;
    if (expectedRoom && (candidate.room !== expectedRoom || this.state.room !== expectedRoom)) return false;
    if (!expectedRoom && this.state.syncEnabled && candidate.room !== this.state.room) return false;
    if (!expectedRoom && candidate.updatedAt <= this.state.updatedAt) return false;
    // The voice profile is on-device only. Even if a relay message carries
    // one, never accept it from the network.
    const sharedJob = expectedRoom ? candidate.jobs[0] : null;
    const jobs = expectedRoom
      ? this.state.jobs.flatMap(job => job.id === this.sharedJobId ? sharedJob ? [sharedJob] : [] : [job])
      : [...candidate.jobs];
    if (!expectedRoom && this.state.syncEnabled && this.sharedJobId) {
      // Same-browser tabs can broadcast a shared order before the room accepts it.
      // Keep the local shared job; the relay is the only source of that change.
      const localShared = this.state.jobs.find(job => job.id === this.sharedJobId);
      if (localShared) {
        const index = jobs.findIndex(job => job.id === localShared.id);
        if (index >= 0) jobs[index] = localShared;
        else if (jobs.length < 50) jobs.push(localShared);
        else {
          this.loadWarning = "This workspace already has 50 saved orders. The shared order was not added.";
          return false;
        }
      }
    }
    if (sharedJob && !jobs.some(job => job.id === sharedJob.id)) {
      // Never persist a workspace that would exceed the validated limit; the
      // existing orders stay intact and the caller keeps the previous revision.
      if (jobs.length >= 50) {
        this.loadWarning = "This workspace already has 50 saved orders. The shared order was not added.";
        return false;
      }
      jobs.push(sharedJob);
    }
    this.state = {
      ...candidate,
      jobs,
      ...(expectedRoom ? {
        activeJobId: this.ownsRoom && sharedJob ? sharedJob.id :
          jobs.some(job => job.id === this.state.activeJobId) ? this.state.activeJobId : jobs[0]?.id ?? null,
        lastSpeaker: this.state.lastSpeaker,
      } : {}),
      updatedAt: expectedRoom ? Math.max(candidate.updatedAt, this.state.updatedAt + 1) : candidate.updatedAt,
      syncEnabled: this.state.syncEnabled,
      voiceProfile: this.state.voiceProfile,
    };
    this.persist(passive);
    this.emit();
    return true;
  }

  private persist(preserveForeignShare = false): void {
    try {
      const pendingRoomWrite = this.state.syncEnabled && (this.pushing || this.pendingPush) &&
        this.roomRevision !== null && this.sharedJobId
        ? { jobId: this.sharedJobId, revision: this.roomRevision, generation: this.roomGeneration } : undefined;
      let submitted: Job | undefined;
      if (this.unackedSnapshot && this.sharedJobId) {
        try {
          const parsed = JSON.parse(this.unackedSnapshot) as Job;
          if (parsed?.id === this.sharedJobId) submitted = parsed;
        } catch {
          submitted = undefined;
        }
      }
      const pendingRecord = pendingRoomWrite
        ? { ...pendingRoomWrite, ...(submitted ? { submitted } : {}) }
        : undefined;
      if (this.ownsRoom && this.sharedJobId) {
        const saved = preserveForeignShare && !pendingRoomWrite ? savedRoomShare() : null;
        const keepForeign = Boolean(
          saved && saved.room === this.state.room && saved.jobId === this.sharedJobId && saved.pending,
        );
        // A broadcast must not erase an edit another owner tab has not finished sending.
        if (!keepForeign) {
          const job = pendingRoomWrite && this.state.jobs.find(candidate => candidate.id === pendingRoomWrite.jobId);
          const share: RoomShare = {
            room: this.state.room,
            jobId: this.sharedJobId,
            pending: pendingRoomWrite && job ? { ...pendingRoomWrite, job, ...(submitted ? { submitted } : {}) } : undefined,
          };
          localStorage.setItem(ROOM_SHARE_KEY, JSON.stringify(share));
        }
      }
      localStorage.setItem(this.key, JSON.stringify({
        ...this.state,
        pendingRoomWrite: pendingRecord,
      }));
    } catch {
      // The app still works in memory if storage is unavailable.
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.state);
  }
}
