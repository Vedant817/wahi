import { seedState } from "../data/seed";
import type { WahiState } from "../types";
import type { SyncStatus } from "./relay";

const KEY = "wahi.v1.state";
const CHANNEL = "wahi.v1";
function valid(state: unknown): state is WahiState {
  if (!state || typeof state !== "object") return false;
  const s = state as WahiState;
  const ids = new Set(["garment", "fit", "colour", "place", "person", "time"]);
  return s.version === 1 && typeof s.room === "string" && Number.isFinite(s.updatedAt)
    && ["priya", "mummy"].includes(s.lastSpeaker) && Array.isArray(s.jobs) && s.jobs.length > 0
    && s.jobs.every(job => job && typeof job.id === "string" && typeof job.title === "string"
      && ["priya", "mummy"].includes(job.owner) && ["hi", "en"].includes(job.lang)
      && ["draft", "open", "queued", "ringing", "in_call", "accepted"].includes(job.status)
      && Number.isFinite(job.updatedAt) && Array.isArray(job.clauses) && job.clauses.length === 6
      && new Set(job.clauses.map(c => c.id)).size === 6
      && job.clauses.every(c => c && ids.has(c.id) && typeof c.value === "string" && typeof c.label === "string"
        && typeof c.spokenHi === "string" && typeof c.spokenEn === "string" && typeof c.accepted === "boolean"));
}

function load(): WahiState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (valid(parsed)) return { ...parsed, syncEnabled: false };
    }
  } catch {
    // Private mode or a corrupt snapshot: fall back to the seeded memory.
  }
  return seedState();
}

export class WahiStore {
  private state: WahiState;
  private listeners = new Set<(state: WahiState) => void>();
  private statusListeners = new Set<(status: SyncStatus) => void>();
  private channel: BroadcastChannel | null = null;
  private syncStatus: SyncStatus = "off";
  private senderId = crypto.randomUUID();
  private storageHandler: ((event: StorageEvent) => void) | null = null;

  constructor() {
    this.state = load();

    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(CHANNEL);
      this.channel.onmessage = (event: MessageEvent) => {
        const data = event.data as { senderId?: string; state?: unknown };
        if (data?.senderId === this.senderId) return;
        this.applyRemote(data?.state);
      };
    }

    if (typeof window !== "undefined") {
      this.storageHandler = (event: StorageEvent) => {
        if (event.key !== KEY || !event.newValue) return;
        try {
          this.applyRemote(JSON.parse(event.newValue));
        } catch {
          // ignore a partial write
        }
      };
      window.addEventListener("storage", this.storageHandler);
    }

  }

  getState = (): WahiState => this.state;

  subscribe = (listener: (state: WahiState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSyncStatus = (): SyncStatus => this.syncStatus;

  subscribeStatus = (listener: (status: SyncStatus) => void): (() => void) => {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  };

  set = (updater: (state: WahiState) => WahiState): void => {
    const next: WahiState = { ...updater(this.state), version: 1, syncEnabled: false, updatedAt: Math.max(Date.now(), this.state.updatedAt + 1) };
    this.state = next;
    this.persist();
    this.emit();
    this.channel?.postMessage({ senderId: this.senderId, state: next });

  };

  /** Re-send the current snapshot after a network gap. */
  republish = (): void => {
    // Same-origin storage/BroadcastChannel transport requires no network relay.
  };

  reset = (): void => {
    const { room, syncEnabled } = this.state;
    const next = seedState();
    next.room = room;
    next.syncEnabled = syncEnabled;
    this.set(() => next);
  };

  enableSync = (_room: string): void => {
    // External publication is intentionally unavailable in this prototype.
    this.disableSync();
  };

  disableSync = (): void => {
    if (this.state.syncEnabled) this.set(state => ({ ...state, syncEnabled: false }));
  };

  destroy = (): void => {
    this.channel?.close();
    this.channel = null;
    if (this.storageHandler && typeof window !== "undefined") {
      window.removeEventListener("storage", this.storageHandler);
    }
    this.listeners.clear();
    this.statusListeners.clear();
  };

  private applyRemote(candidate: unknown): void {
    if (!valid(candidate)) return;
    if (candidate.updatedAt <= this.state.updatedAt) return;
    // The voice profile is on-device only. Even if a relay message carries
    // one, never accept it from the network.
    this.state = { ...candidate, syncEnabled: false, voiceProfile: this.state.voiceProfile };
    this.persist();
    this.emit();
  }

  private persist(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    } catch {
      // The app still works in memory if storage is unavailable.
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.state);
  }
}
