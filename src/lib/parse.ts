import type { Clause, ClauseId, Language } from "../types";

/* ------------------------------------------------------------------ *
 * Normalisation and tiny matching helpers
 * ------------------------------------------------------------------ */

export function norm(text: string): string {
  return text
    .toLowerCase()
    .replace(/don['’]?t/g, "do not")
    .replace(/doesn['’]?t/g, "does not")
    .replace(/didn['’]?t/g, "did not")
    .replace(/won['’]?t/g, "will not")
    .replace(/can['’]?t/g, "can not")
    .replace(/[।.,!?;:"“”'’()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** True when `text` contains one of `words` as a whole word/phrase. */
export function has(text: string, words: string[]): boolean {
  const t = norm(text);
  return words.some((w) => {
    const needle = w.toLowerCase();
    if (needle.includes(" ")) return t.includes(needle);
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(needle)}($|[^\\p{L}\\p{N}])`, "u").test(t);
  });
}

/** All start indices of `words` in normalised text, whole-word matched. */
function findWords(text: string, words: string[]): number[] {
  const t = norm(text);
  const out: number[] = [];
  for (const w of words) {
    const needle = w.toLowerCase();
    let from = 0;
    for (;;) {
      const i = t.indexOf(needle, from);
      if (i < 0) break;
      const before = i === 0 ? " " : t[i - 1];
      const after = i + needle.length >= t.length ? " " : t[i + needle.length];
      const boundary = !/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after);
      if (boundary) out.push(i);
      from = i + Math.max(1, needle.length);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

function tokenIndexAt(text: string, charIndex: number): number {
  const t = norm(text);
  const tokens = t.split(" ");
  let pos = 0;
  for (let i = 0; i < tokens.length; i++) {
    const start = t.indexOf(tokens[i], pos);
    if (start <= charIndex && charIndex < start + tokens[i].length) return i;
    pos = start + tokens[i].length;
  }
  return -1;
}

function windowAfter(text: string, charIndex: number, n: number): string {
  const tokens = norm(text).split(" ");
  const i = tokenIndexAt(text, charIndex);
  if (i < 0) return "";
  return tokens.slice(i, i + n + 1).join(" ");
}

function windowBefore(text: string, charIndex: number, n: number): string {
  const tokens = norm(text).split(" ");
  const i = tokenIndexAt(text, charIndex);
  if (i < 0) return "";
  return tokens.slice(Math.max(0, i - n), i + 1).join(" ");
}

/* ------------------------------------------------------------------ *
 * Vocabulary
 * ------------------------------------------------------------------ */

const NEG = ["no", "nahi", "nahin", "na", "mat", "not", "नहीं", "नही", "ना", "मत"];
const AFFIRM = ["hi", "hee", "only", "ही", "हाँ", "हां", "haan", "yes"];

const GARMENTS: Record<string, string[]> = {
  blouse: ["blouse", "blauz", "blous", "ब्लाउज", "ब्लाउज़"],
  kurta: ["kurta", "kurti", "कुर्ता", "कुर्ती"],
  shirt: ["shirt", "शर्ट"],
  frock: ["frock", "फ्रॉक"],
  saree: ["saree", "sari", "साड़ी"],
  suit: ["suit", "सूट"],
  salwar: ["salwar", "सलवार"],
};

const GARMENT_DISPLAY: Record<string, { en: string; hi: string }> = {
  blouse: { en: "Blouse", hi: "ब्लाउज़" },
  kurta: { en: "Kurta", hi: "कुर्ता" },
  shirt: { en: "Shirt", hi: "शर्ट" },
  frock: { en: "Frock", hi: "फ्रॉक" },
  saree: { en: "Saree", hi: "साड़ी" },
  suit: { en: "Suit", hi: "सूट" },
  salwar: { en: "Salwar", hi: "सलवार" },
};

const OCCASIONS: Record<string, string[]> = {
  Diwali: ["diwali", "दिवाली"],
  "school function": ["school function", "स्कूल फंक्शन"],
  wedding: ["wedding", "शादी"],
  Eid: ["eid", "ईद"],
  function: ["function", "फंक्शन"],
};

const OCCASION_HI: Record<string, string> = {
  Diwali: "दिवाली",
  "school function": "स्कूल फंक्शन",
  wedding: "शादी",
  Eid: "ईद",
  function: "फंक्शन",
};

const COLOURS: Record<string, string[]> = {
  red: ["red", "laal", "lal", "लाल"],
  yellow: ["yellow", "peela", "pila", "पीला"],
  maroon: ["maroon", "मरून"],
  blue: ["blue", "neela", "nila", "नीला"],
  green: ["green", "hara", "हरा"],
  black: ["black", "kaala", "kala", "काला"],
  white: ["white", "safed", "सफ़ेद", "सफेद"],
  pink: ["pink", "gulabi", "गुलाबी"],
};

const COLOUR_DISPLAY: Record<string, { en: string; hi: string }> = {
  red: { en: "Red", hi: "लाल" },
  yellow: { en: "Yellow", hi: "पीला" },
  maroon: { en: "Maroon", hi: "मरून" },
  blue: { en: "Blue", hi: "नीला" },
  green: { en: "Green", hi: "हरा" },
  black: { en: "Black", hi: "काला" },
  white: { en: "White", hi: "सफ़ेद" },
  pink: { en: "Pink", hi: "गुलाबी" },
};

const LOOSE = ["loose", "luus", "लूज", "लूज़", "ढीला", "ढीली", "ढीले", "dheela", "dheeli", "dheele", "dhela"];
const TIGHT = ["tight", "टाइट", "fitted", "fit", "फिट", "chhota", "छोटा"];

const WAIST = ["waist", "वेस्ट", "kamar", "कमर"];
const WEST = ["west", "वेस्ट"];

const PLACE_PEEPAL = ["peepal", "pipal", "पीपल"];
const PLACE_MANDIR = ["mandir", "temple", "मंदिर"];
const PLACE_HOUSE = ["ghar", "house", "घर"];
const BEHIND = ["peeche", "piche", "behind", "पीछे"];

const PERSON_RAJU = ["raju", "rajoo", "राजू"];
const PERSON_SALIM = ["salim", "saleem", "सलीम"];

const DAY_KAL = ["kal", "tomorrow", "कल"];
const DAY_AAJ = ["aaj", "today", "आज"];
const PART_SHAAM = ["shaam", "sham", "evening", "शाम"];
const PART_SUBAH = ["subah", "morning", "सुबह"];
const PART_DOPAHAR = ["dopahar", "afternoon", "दोपहर"];

const HINDI_MARKERS = [
  "nahi",
  "nahin",
  "hai",
  "kal",
  "aaj",
  "shaam",
  "subah",
  "dopahar",
  "peela",
  "laal",
  "bhejna",
  "bhejo",
  "mat",
  "wala",
  "wali",
  "thoda",
  "bas",
  "didi",
  "haan",
  "theek",
  "thik",
  "baje",
  "ghar",
  "mandir",
  "kamar",
  "dheela",
  "ढीला",
  "कल",
  "शाम",
  "सुबह",
  "दोपहर",
  "नहीं",
  "है",
  "ठीक",
];

const HINDI_NUMBERS: Record<string, string> = {
  "1": "एक",
  "2": "दो",
  "3": "तीन",
  "4": "चार",
  "5": "पाँच",
  "6": "छह",
  "7": "सात",
  "8": "आठ",
  "9": "नौ",
  "10": "दस",
  "11": "ग्यारह",
  "12": "बारह",
};

const ENGLISH_NUMBERS: Record<string, string> = {
  "1": "One",
  "2": "Two",
  "3": "Three",
  "4": "Four",
  "5": "Five",
  "6": "Six",
  "7": "Seven",
  "8": "Eight",
  "9": "Nine",
  "10": "Ten",
  "11": "Eleven",
  "12": "Twelve",
};

/* ------------------------------------------------------------------ *
 * Colours
 * ------------------------------------------------------------------ */

export type ColourMention = {
  key: string;
  index: number;
  negated: boolean;
  affirmed: boolean;
};

export function colourMentions(text: string): ColourMention[] {
  const raw: Array<{ key: string; index: number }> = [];
  for (const [key, words] of Object.entries(COLOURS)) {
    for (const i of findWords(text, words)) raw.push({ key, index: i });
  }
  raw.sort((a, b) => a.index - b.index);
  return raw.map((m, i) => {
    // Two words after a colour can negate or affirm it. A "mat" three words
    // later belongs to the next clause ("kal shaam, Raju ko mat bhejna").
    // A leading "not the yellow" is allowed when the previous colour is not
    // right next to that negation, so "peela nahi, maroon" keeps maroon clean.
    const after = windowAfter(text, m.index, 2);
    const prev = raw[i - 1];
    const allowBefore = !prev || m.index - prev.index >= 24;
    const before = allowBefore ? windowBefore(text, m.index, 2) : "";
    return {
      ...m,
      negated: has(after, NEG) || has(before, NEG),
      affirmed: has(after, AFFIRM) || has(before, AFFIRM),
    };
  });
}

function colourBefore(text: string, at: number): string | null {
  const t = norm(text);
  const before = t.slice(Math.max(0, at - 24), at);
  const mentions = colourMentions(before);
  return mentions.length ? mentions[mentions.length - 1].key : null;
}

function pickColour(text: string, opts: { exclude?: string | null; preferAffirmed?: boolean } = {}): ColourMention | null {
  let mentions = colourMentions(text);
  if (!mentions.length) return null;
  if (opts.exclude) {
    const filtered = mentions.filter((m) => m.key !== opts.exclude);
    if (filtered.length) mentions = filtered;
  }
  if (opts.preferAffirmed) {
    const affirmed = mentions.filter((m) => m.affirmed && !m.negated);
    if (affirmed.length) return affirmed[affirmed.length - 1];
  }
  const positive = mentions.filter((m) => !m.negated);
  if (positive.length) return positive[positive.length - 1];
  return mentions[mentions.length - 1];
}

/* ------------------------------------------------------------------ *
 * Garment / fit / place / person / time
 * ------------------------------------------------------------------ */

function findGarment(text: string): { key: string; index: number } | null {
  let best: { key: string; index: number } | null = null;
  for (const [key, words] of Object.entries(GARMENTS)) {
    const indices = findWords(text, words);
    if (indices.length) {
      const candidate = { key, index: indices[0] };
      if (!best || candidate.index < best.index) best = candidate;
    }
  }
  return best;
}

function findOccasion(text: string): string | null {
  for (const [key, words] of Object.entries(OCCASIONS)) {
    if (has(text, words)) return key;
  }
  return null;
}

function parseGarment(text: string, memory?: Clause): Partial<Clause> | null {
  const garment = findGarment(text);
  if (!garment) return null;
  const colourKey = colourBefore(text, garment.index);
  const occasion = findOccasion(text);

  // "Wahi kurta" or "same red blouse" restates the memory. Only a different
  // colour or a named occasion is a change; otherwise keep the whole clause,
  // including details the customer did not repeat.
  if (memory) {
    const memGarment = findGarment(memory.value);
    const memColour = pickColour(memory.value);
    const sameGarment = memGarment?.key === garment.key;
    const sameColour = !colourKey || (memColour && memColour.key === colourKey && !memColour.negated);
    if (sameGarment && sameColour && !occasion) {
      return {
        value: memory.value,
        spokenHi: memory.spokenHi,
        spokenEn: memory.spokenEn,
      };
    }
  }

  const g = GARMENT_DISPLAY[garment.key];
  const c = colourKey ? COLOUR_DISPLAY[colourKey] : null;
  const value = `${c ? c.en + " " : ""}${g.en.toLowerCase()}${occasion ? ", " + occasion : ""}`;
  const hi = `${c ? c.hi + " " : ""}${g.hi}${occasion ? ", " + (OCCASION_HI[occasion] ?? occasion) + " वाला" : ""}।`;
  const en = `${c ? c.en.toLowerCase() + " " : ""}${g.en.toLowerCase()}${occasion ? ", the " + occasion + " one" : ""}.`;
  return { value, spokenHi: hi, spokenEn: en };
}

function parseFit(text: string): Partial<Clause> | null {
  const waist = has(text, WAIST);
  if (!waist && !has(text, [...LOOSE, ...TIGHT])) return null;
  const modifier = exclusiveChoice(text, { loose: LOOSE, tight: TIGHT });
  if (has(text, [...LOOSE, ...TIGHT]) && !modifier) return null;
  if (modifier === "loose") {
    return {
      value: waist ? "Waist thoda loose" : "Thoda loose",
      spokenHi: waist ? "वेस्ट थोड़ा लूज़।" : "थोड़ा लूज़।",
      spokenEn: waist ? "Waist a little loose." : "A little loose.",
    };
  }
  if (modifier === "tight") {
    return {
      value: waist ? "Waist fitted" : "Fitted",
      spokenHi: waist ? "वेस्ट फिटेड।" : "फिटेड।",
      spokenEn: waist ? "Waist fitted." : "Fitted.",
    };
  }
  return { value: "Waist", spokenHi: "वेस्ट।", spokenEn: "Waist." };
}

function parseColourClause(text: string, memory?: Clause): Partial<Clause> | null {
  const garment = findGarment(text);
  const garmentColour = garment ? colourBefore(text, garment.index) : null;
  const mention = pickColour(text, { exclude: garmentColour });
  if (!mention) return null;
  const c = COLOUR_DISPLAY[mention.key];
  if (mention.negated) {
    return {
      value: `Not ${c.en.toLowerCase()}`,
      spokenHi: `${c.hi} नहीं।`,
      spokenEn: `Not the ${c.en.toLowerCase()} one.`,
    };
  }
  if (mention.affirmed) {
    return {
      value: c.en,
      spokenHi: `${c.hi} ही।`,
      spokenEn: `${c.en}.`,
    };
  }
  // A colour that merely restates the garment is not a separate change.
  if (memory && has(memory.value, [c.en.toLowerCase()])) return null;
  return { value: c.en, spokenHi: `${c.hi}।`, spokenEn: `${c.en}.` };
}

function parsePlace(text: string): Partial<Clause> | null {
  const landmark = exclusiveChoice(text, { peepal: PLACE_PEEPAL, temple: PLACE_MANDIR });
  if (has(text, [...PLACE_PEEPAL, ...PLACE_MANDIR]) && !landmark) return null;
  if (landmark === "peepal") {
    const behind = has(text, BEHIND) ? " behind the peepal" : "";
    const value = behind ? "House behind the peepal" : "House near the peepal";
    return {
      value,
      spokenHi: behind ? "पीपल वाले घर के पीछे।" : "पीपल वाले घर के पास।",
      spokenEn: behind ? "The house behind the peepal tree." : "The house near the peepal tree.",
    };
  }
  if (landmark === "temple") {
    return {
      value: "Near the blue temple",
      spokenHi: "नीले मंदिर के पास।",
      spokenEn: "Near the blue temple.",
    };
  }
  if (has(text, PLACE_HOUSE)) {
    return { value: "House", spokenHi: "घर।", spokenEn: "The house." };
  }
  return null;
}

function parsePerson(text: string): Partial<Clause> | null {
  const rajuIdx = findWords(text, PERSON_RAJU)[0];
  const salimIdx = findWords(text, PERSON_SALIM)[0];
  if (rajuIdx === undefined && salimIdx === undefined) return null;

  const negatedAt = (idx: number | undefined): boolean => {
    if (idx === undefined) return false;
    return has(windowAfter(text, idx, 2), NEG) || has(windowBefore(text, idx, 2), NEG);
  };
  const rajuNeg = negatedAt(rajuIdx);
  const salimNeg = negatedAt(salimIdx);

  if (rajuIdx !== undefined && salimIdx !== undefined) {
    if (rajuNeg && !salimNeg) {
      return {
        value: "Salim comes, not Raju",
        spokenHi: "राजू नहीं आएगा।",
        spokenEn: "Raju is not coming.",
      };
    }
    if (salimNeg && !rajuNeg) {
      return {
        value: "Raju comes, not Salim",
        spokenHi: "सलीम नहीं आएगा।",
        spokenEn: "Salim is not coming.",
      };
    }
    return { value: "Salim and Raju", spokenHi: "सलीम और राजू आएँगे।", spokenEn: "Salim and Raju are coming." };
  }
  if (rajuIdx !== undefined) {
    return rajuNeg
      ? { value: "Raju nahi aayega", spokenHi: "राजू नहीं आएगा।", spokenEn: "Raju is not coming." }
      : { value: "Raju aayega", spokenHi: "राजू आएगा।", spokenEn: "Raju is coming." };
  }
  return salimNeg
    ? { value: "Salim nahi aayega", spokenHi: "सलीम नहीं आएगा।", spokenEn: "Salim is not coming." }
    : { value: "Salim aayega", spokenHi: "सलीम आएगा।", spokenEn: "Salim is coming." };
}

export type TimeValue = {
  value: string;
  spokenHi: string;
  spokenEn: string;
  canonical: string;
};

function timeMentions(text: string): Array<{ key: string; index: number; negated: boolean; affirmed: boolean }> {
  const groups: Array<{ key: string; words: string[] }> = [
    { key: "kal", words: DAY_KAL },
    { key: "aaj", words: DAY_AAJ },
    { key: "shaam", words: PART_SHAAM },
    { key: "subah", words: PART_SUBAH },
    { key: "dopahar", words: PART_DOPAHAR },
  ];
  const raw: Array<{ key: string; index: number }> = [];
  for (const g of groups) {
    for (const i of findWords(text, g.words)) raw.push({ key: g.key, index: i });
  }
  raw.sort((a, b) => a.index - b.index);
  return raw.map((m, i) => {
    const after = windowAfter(text, m.index, m.key === "kal" || m.key === "aaj" ? 1 : 2);
    const prev = raw[i - 1];
    const allowBefore = !prev || m.index - prev.index >= 24;
    const before = allowBefore ? windowBefore(text, m.index, 2) : "";
    return { ...m, negated: has(after, NEG) || has(before, NEG), affirmed: has(after, AFFIRM) || has(before, AFFIRM) };
  });
}

function parseBaje(text: string): { n: string; minute: string; period: string; index: number } | null {
  const t = text.toLowerCase().replace(/[०-९]/g, digit => String("०१२३४५६७८९".indexOf(digit)));
  const digit = t.match(/(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(baje|बजे|pm|am|o['’]?clock|o clock)/);
  if (!digit) return null;
  const n = Number(digit[1]);
  const minute = digit[2] ?? "00";
  if (n < 1 || n > 12 || Number(minute) > 59) return null;
  return { n: String(n), minute, period: digit[3] === "am" ? "am" : digit[3] === "pm" ? "pm" : "", index: digit.index ?? 0 };
}

export function parseTimeValue(text: string): TimeValue | null {
  const parts = timeMentions(text);
  const positive = parts.filter((p) => !p.negated);
  const chosen = positive.length ? positive : parts;
  const day = chosen.find((p) => p.key === "kal" || p.key === "aaj")?.key ?? null;
  const part = chosen.find((p) => p.key === "shaam" || p.key === "subah" || p.key === "dopahar")?.key ?? null;
  const baje = parseBaje(text);
  // Do not quietly discard an invalid numeric time while retaining its day.
  if (!baje && /\d[\d:]*\s*(?:am|pm|baje|बजे|o['’]?clock|o clock)/i.test(text)) return null;
  if (!day && !part && !baje) return null;

  const dayEn = day === "kal" ? "Tomorrow" : day === "aaj" ? "This" : "";
  const dayHi = day === "kal" ? "कल" : day === "aaj" ? "आज" : "";
  const partEn = part === "shaam" ? "evening" : part === "subah" ? "morning" : part === "dopahar" ? "afternoon" : "";
  const partHi = part === "shaam" ? "शाम" : part === "subah" ? "सुबह" : part === "dopahar" ? "दोपहर" : "";

  if (baje) {
    const n = baje.n;
    const en = ENGLISH_NUMBERS[n] ?? n;
    const hi = HINDI_NUMBERS[n] ?? n;
    const minute = baje.minute === "00" ? "" : `:${baje.minute}`;
    const clock = `${n}${minute}`;
    const suffix = baje.period || "baje";
    const dayPrefix = day ? `${day === "kal" ? "Kal" : "Aaj"} ` : "";
    const periodHi = baje.period === "am" ? "सुबह " : baje.period === "pm" ? "शाम " : "";
    return {
      value: `${dayPrefix}${clock} ${suffix}${part ? ` ${part}` : ""}`,
      spokenHi: `${dayHi ? dayHi + " " : ""}${partHi ? partHi + " " : periodHi}${minute ? clock : hi} बजे।`,
      spokenEn: `${day ? (day === "kal" ? "Tomorrow " : "Today ") : ""}${minute ? clock : en} ${baje.period || "o'clock"}${partEn ? " in the " + partEn : ""}.`,
      // The demo's existing 5 baje memory defaults to its seeded pm slot.
      canonical: `${day ? day + "|" : ""}baje:${n}${minute}${baje.period === "am" ? ":am" : ""}${part ? "|" + part : ""}`,
    };
  }
  if (day && part) {
    return {
      value: `${day === "kal" ? "Kal" : "Aaj"} ${part}`,
      spokenHi: `${dayHi} ${partHi}।`,
      spokenEn: `${dayEn} ${partEn}.`.replace("This afternoon", "This afternoon").replace("This evening", "This evening"),
      canonical: `${day}|${part}`,
    };
  }
  if (part) {
    const label = part === "shaam" ? "Shaam" : part === "subah" ? "Subah" : "Dopahar";
    return { value: label, spokenHi: `${partHi}।`, spokenEn: `${partEn}.`, canonical: part };
  }
  if (day) {
    return {
      value: day === "kal" ? "Kal" : "Aaj",
      spokenHi: `${dayHi}।`,
      spokenEn: day === "kal" ? "Tomorrow." : "Today.",
      canonical: day,
    };
  }
  return null;
}

function parseTimeClause(text: string): Partial<Clause> | null {
  const t = parseTimeValue(text);
  if (!t) return null;
  return { value: t.value, spokenHi: t.spokenHi, spokenEn: t.spokenEn };
}

/* ------------------------------------------------------------------ *
 * Canonical comparison (used to keep "unchanged" clauses as memory)
 * ------------------------------------------------------------------ */

export function canonicalClause(id: ClauseId, value: string): string {
  const v = norm(value);
  switch (id) {
    case "garment": {
      const g = findGarment(v);
      const o = findOccasion(v);
      const colour = pickColour(v);
      return `${g?.key ?? "garment"}|${o ?? "none"}|${colour?.key ?? "none"}`;
    }
    case "fit": {
      if (has(v, LOOSE)) return "loose";
      if (has(v, TIGHT)) return "tight";
      return "waist";
    }
    case "colour": {
      const m = pickColour(v);
      return m ? `${m.key}${m.negated ? ":neg" : ""}` : v;
    }
    case "place": {
      if (has(v, PLACE_PEEPAL)) return `peepal:${has(v, BEHIND) ? "behind" : "near"}`;
      if (has(v, PLACE_MANDIR)) return "mandir";
      if (has(v, PLACE_HOUSE)) return "house";
      return v;
    }
    case "person": {
      const r = has(v, PERSON_RAJU);
      const s = has(v, PERSON_SALIM);
      const n = has(v, NEG);
      if (r && n) return "raju:neg";
      if (r) return "raju:pos";
      if (s && n) return "salim:neg";
      if (s) return "salim:pos";
      return v;
    }
    case "time": {
      const t = parseTimeValue(v);
      return t?.canonical ?? v;
    }
  }
}

export function isSameClause(memory: Clause, parsed: Partial<Clause>): boolean {
  if (!parsed.value) return false;
  return canonicalClause(memory.id, memory.value) === canonicalClause(memory.id, parsed.value);
}

/* ------------------------------------------------------------------ *
 * Public parsing entry points
 * ------------------------------------------------------------------ */

export type ParsedOrder = Partial<Record<ClauseId, Partial<Clause>>>;

export function parseOrder(text: string, memory: Clause[]): ParsedOrder {
  const out: ParsedOrder = {};
  const mem = (id: ClauseId) => memory.find((c) => c.id === id);

  const garment = parseGarment(text, mem("garment"));
  if (garment) out.garment = garment;

  const fit = parseFit(text);
  if (fit) out.fit = fit;

  const colour = parseColourClause(text, mem("colour"));
  if (colour) out.colour = colour;

  const place = parsePlace(text);
  if (place) out.place = place;

  const person = parsePerson(text);
  if (person) out.person = person;

  const time = parseTimeClause(text);
  if (time) out.time = time;

  return out;
}

export function applyCorrection(clause: Clause, text: string, lang: Language): Clause | null {
  let parsed: Partial<Clause> | null = null;
  switch (clause.id) {
    case "garment":
      parsed = parseGarment(text, clause);
      break;
    case "fit":
      parsed = parseFit(text);
      break;
    case "colour":
      parsed = correctionColour(text);
      break;
    case "place":
      parsed = parsePlace(text);
      break;
    case "person":
      parsed = parsePerson(text);
      break;
    case "time":
      parsed = parseTimeClause(text);
      break;
  }
  if (!parsed || !parsed.value) return null;
  return {
    ...clause,
    value: parsed.value,
    spokenHi: parsed.spokenHi ?? clause.spokenHi,
    spokenEn: parsed.spokenEn ?? clause.spokenEn,
    accepted: false,
    changed: true,
    source: "correction",
    ...(lang === "en" ? { spokenHi: parsed.spokenEn ?? clause.spokenHi } : {}),
  };
}

function correctionColour(text: string): Partial<Clause> | null {
  const mentions = colourMentions(text);
  if (!mentions.length) return null;
  const affirmed = mentions.filter((m) => m.affirmed && !m.negated);
  const positive = mentions.filter((m) => !m.negated);
  const chosen = (affirmed.length ? affirmed[affirmed.length - 1] : positive.length ? positive[positive.length - 1] : mentions[mentions.length - 1]);
  const c = COLOUR_DISPLAY[chosen.key];
  if (chosen.negated && !chosen.affirmed) {
    return {
      value: `Not ${c.en.toLowerCase()}`,
      spokenHi: `${c.hi} नहीं।`,
      spokenEn: `Not the ${c.en.toLowerCase()} one.`,
    };
  }
  return {
    value: c.en,
    spokenHi: `${c.hi} ही रहेगा।`,
    spokenEn: `${c.en} it is.`,
  };
}

/* ------------------------------------------------------------------ *
 * Failure handling helpers
 * ------------------------------------------------------------------ */

export type AmbiguityKind = "colour" | "waist" | null;

export function detectAmbiguity(text: string): AmbiguityKind {
  if (has(text, ["bed", "bad", "bhed"]) && has(text, ["blouse", "blauz", "ब्लाउज", "ब्लाउज़"])) return "colour";
  if (has(text, WEST) && !has(text, ["waist", "वेस्ट", "kamar", "कमर"])) return "waist";
  if (has(text, ["red", "laal", "लाल"]) && has(text, ["maroon", "मरून"]) && !has(text, NEG) && !has(text, AFFIRM)) {
    return "colour";
  }
  return null;
}

export function isConfirm(text: string): boolean {
  // A confirmation must consist only of affirmative phrases. A trailing
  // correction, hesitation or refusal must not dispatch an order.
  const t = norm(text).replace(/^please\s+|\s+please$/g, "");
  return /^(?:(?:theek hai|thik hai|theek|thik|haan|han|ha|yes|ok|okay|bhej do|bhejo|ठीक है|ठीक|हाँ|हां|भेज दो|भेजो)(?:\s+|$))+$/.test(t);
}

export function isRejection(text: string): boolean {
  if (isConfirm(text)) return false;
  return has(text, [...NEG, "no", "cancel", "rehne do", "rehne"]);
}

function exclusiveChoice<T extends string>(text: string, choices: Record<T, string[]>): T | null {
  const t = norm(text);
  const mentions = Object.entries(choices).flatMap(([key, words]) =>
    findWords(t, words as string[]).map(index => ({ key: key as T, index })),
  ).sort((a, b) => a.index - b.index);
  const positive = mentions.filter((mention, i) => {
    const before = t.slice(i === 0 ? 0 : mentions[i - 1].index, mention.index).trim().split(" ").slice(-2).join(" ");
    const after = windowAfter(t, mention.index, 1);
    // English negation precedes the selected name; Hindi negation follows it.
    return !has(before, ["not", "no"]) && !has(after, ["nahi", "nahin", "नहीं", "नही"]);
  });
  const unique = [...new Set(positive.map(mention => mention.key))];
  return unique.length === 1 ? unique[0] : null;
}

export function parseJobChoice(text: string): "blouse" | "kurta" | null {
  return exclusiveChoice(text, { blouse: GARMENTS.blouse, kurta: GARMENTS.kurta });
}

export function parseSpeaker(text: string): "priya" | "mummy" | null {
  return exclusiveChoice(text, {
    mummy: ["mummy", "mumma", "maa", "mother", "ammi", "अम्मी", "मम्मी", "माँ", "मां"],
    priya: ["priya", "प्रिया"],
  });
}

export function detectLanguage(text: string): Language {
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (has(text, HINDI_MARKERS)) return "hi";
  return "en";
}

export function spokenFor(clause: Clause, lang: Language): string {
  return lang === "en" ? clause.spokenEn : clause.spokenHi;
}
