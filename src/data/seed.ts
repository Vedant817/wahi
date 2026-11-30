import type { Clause, ClauseId, WahiState } from "../types";

const LABELS: Record<ClauseId, string> = {
  garment: "Garment",
  fit: "Fit",
  colour: "Colour",
  place: "Place",
  person: "Who comes",
  time: "Time",
};

export function makeClause(
  id: ClauseId,
  value: string,
  spokenHi: string,
  spokenEn: string,
  opts: Partial<Pick<Clause, "accepted" | "changed" | "source">> = {},
): Clause {
  return {
    id,
    label: LABELS[id],
    value,
    spokenHi,
    spokenEn,
    accepted: opts.accepted ?? true,
    changed: opts.changed ?? false,
    source: opts.source ?? "memory",
  };
}

export function roomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A new workspace has no saved orders until the customer creates one. */
export function emptyState(): WahiState {
  return { version: 1, jobs: [], activeJobId: null, voiceProfile: null, lastSpeaker: null,
    room: roomCode(), syncEnabled: false, updatedAt: 0 };
}
