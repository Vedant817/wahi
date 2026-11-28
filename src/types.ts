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

export type JobStatus = "draft" | "open" | "queued" | "ringing" | "in_call" | "accepted";

export type Job = {
  id: string;
  owner: "priya" | "mummy";
  title: string;
  status: JobStatus;
  clauses: Clause[];
  lang: Language;
  updatedAt: number;
  acceptedAt?: number;
  queuedAt?: number;
  callStartedAt?: number;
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
  lastSpeaker: "priya" | "mummy";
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
  prompt: string | null;
  activeClause: ClauseId | null;
  draft: Clause[] | null;
  jobTitle: string | null;
  jobId: string | null;
  listeningFor: ListenTarget;
  error: string | null;
  note: string | null;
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

export type EngineSnapshot = {
  inputMode: "live" | "scripted";
  view: EngineView;
  state: WahiState;
  flags: DemoFlags;
  syncStatus: "off" | "connecting" | "live" | "error";
  role: "stage" | "customer" | "worker";
  events: Array<{ id: number; text: string; at: number }>;
};

export type DemoFlags = {
  forceDifferentVoice: boolean;
  forceOffline: boolean;
  openSecondJob: boolean;
  autoBargeIn: boolean;
  muteTts: boolean;
};
