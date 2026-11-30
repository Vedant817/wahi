export type ClauseId = "garment" | "fit" | "colour" | "place" | "person" | "time";

export type Language = "hi" | "en";

export type ClauseSource = "memory" | "utterance" | "correction";

export type Clause = {
  id: ClauseId;
  label: string;
  value: string;
  spokenHi: string;
  spokenEn: string;
  accepted: boolean;
  changed?: boolean;
  source?: ClauseSource;
};

export type JobStatus = "draft" | "open" | "queued" | "ringing" | "in_call" | "review" | "accepted";

export type Job = {
  id: string;
  owner: string;
  customerName: string;
  workerName: string;
  title: string;
  status: JobStatus;
  clauses: Clause[];
  lang: Language;
  updatedAt: number;
  acceptedAt?: number;
  queuedAt?: number;
  callStartedAt?: number;
  workerNote?: string | null;
  previousAgreement?: { clauses: Clause[]; lang: Language; acceptedAt?: number };
  proposal?: Clause;
};

export type VoiceProfile = {
  centroid: number;
  rms: number;
  zcr: number;
  frames: number;
};

export type WahiState = {
  version: 1;
  jobs: Job[];
  activeJobId: string | null;
  voiceProfile: VoiceProfile | null;
  lastSpeaker: string | null;
  room: string;
  syncEnabled: boolean;
  updatedAt: number;
};

export type ViewPhase =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "repair"
  | "confirm"
  | "sent"
  | "queued"
  | "done"
  | "error";

export type ListenTarget = "order" | "job" | "speaker" | "repair" | "confirm" | "worker" | null;

export type CallPhase = "none" | "ringing" | "in_call" | "ended";

export type EngineView = {
  phase: ViewPhase;
  transcript: string;
  customerTranscript: string;
  workerTranscript: string;
  prompt: string | null;
  activeClause: ClauseId | null;
  draft: Clause[] | null;
  jobTitle: string | null;
  jobId: string | null;
  listeningFor: ListenTarget;
  error: string | null;
  note: string | null;
  storageWarning: string | null;
  micLevel: number;
  micReady: boolean;
  unsupported: boolean;
  queued: boolean;
  workerTalking: boolean;
  workerLine: string | null;
  callSeconds: number;
  callPhase: CallPhase;
  workerJobId: string | null;
  voiceName: string | null;
  voiceLang: string | null;
  lang: Language;
};

export type MemoryInput = {
  customerName: string;
  workerName: string;
  title: string;
  lang: Language;
  clauses: Array<{ id: ClauseId; value: string }>;
};

export type EngineSnapshot = {
  autoInputLanguage: boolean;
  view: EngineView;
  state: WahiState;
  flags: { muteTts: boolean };
  syncStatus: import("./lib/relay").SyncStatus;
  roomJobId: string | null;
  roomWritePending: boolean;
  role: "stage" | "customer" | "worker";
  events: Array<{ id: number; text: string; at: number }>;
};
