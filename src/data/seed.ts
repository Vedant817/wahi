import type { Clause, ClauseId, Job, WahiState } from "../types";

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
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function seedJobs(now = Date.now()): Job[] {
  return [
    {
      id: "blouse",
      owner: "priya",
      title: "Diwali blouse",
      status: "open",
      lang: "hi",
      updatedAt: now,
      clauses: [
        makeClause("garment", "Red blouse, Diwali", "लाल ब्लाउज़, दिवाली वाला।", "Red blouse, the Diwali one."),
        makeClause("fit", "Waist fitted", "वेस्ट फिटेड।", "Waist fitted."),
        makeClause("colour", "Red", "लाल।", "Red."),
        makeClause(
          "place",
          "House behind the peepal, not the blue temple",
          "पीपल वाले घर के पीछे, नीले मंदिर वाला नहीं।",
          "The house behind the peepal tree, not the blue temple.",
        ),
        makeClause("person", "Salim comes, not Raju", "सलीम आएगा, राजू नहीं।", "Salim comes, not Raju."),
        makeClause("time", "5 pm", "पाँच बजे।", "Five pm."),
      ],
    },
    {
      id: "kurta",
      owner: "mummy",
      title: "School kurta",
      status: "draft",
      lang: "hi",
      updatedAt: now,
      clauses: [
        makeClause("garment", "Blue kurta, school function", "नीला कुर्ता, स्कूल फंक्शन।", "Blue kurta, the school function."),
        makeClause("fit", "Shoulders loose", "कंधे ढीले।", "Shoulders a little loose."),
        makeClause("colour", "Blue", "नीला।", "Blue."),
        makeClause("place", "House behind the peepal", "पीपल वाले घर के पीछे।", "The house behind the peepal tree."),
        makeClause("person", "Raju picks up", "राजू ले जाएगा।", "Raju picks it up."),
        makeClause("time", "Today evening", "आज शाम।", "This evening."),
      ],
    },
  ];
}

export function seedState(): WahiState {
  const now = Date.now();
  return {
    version: 1,
    jobs: seedJobs(now),
    activeJobId: "blouse",
    voiceProfile: null,
    lastSpeaker: "priya",
    room: roomCode(),
    syncEnabled: false,
    updatedAt: now,
  };
}
