import type { Clause, ClauseId, Language } from "../types";

export type ParseContext = {
  customerName?: string;
  workerName?: string;
  title?: string;
};

/* ------------------------------------------------------------------ *
 * Normalisation and matching helpers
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
    if (!needle) continue;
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

function tokenIndexAfter(text: string, charIndex: number): number {
  const t = norm(text);
  const tokens = t.split(" ").filter(Boolean);
  let pos = 0;
  for (let i = 0; i < tokens.length; i++) {
    const start = t.indexOf(tokens[i], pos);
    if (start >= charIndex) return i;
    pos = start + tokens[i].length;
  }
  return tokens.length;
}

function windowAfter(text: string, charIndex: number, n: number): string {
  const tokens = norm(text).split(" ");
  const i = tokenIndexAt(text, charIndex);
  if (i < 0) return "";
  return tokens.slice(i, i + n + 1).join(" ");
}

function titleCase(s: string): string {
  return s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

function stripLeadingRefusal(text: string): string {
  return text.replace(/^\s*(?:no|nahi|nahin|नहीं|नही)\s*[,;.!?।]\s*/iu, "");
}

/* ------------------------------------------------------------------ *
 * Vocabulary
 * ------------------------------------------------------------------ */

// Keep bare "na" out of NEG so polite Hindi tags ("theek hai na", "peela hai na")
// are not treated as negations; handle explicit "na <word>" separately when needed.
const NEG = ["no", "nahi", "nahin", "mat", "not", "नहीं", "नही", "मत"];
const AFFIRM = ["hi", "hee", "only", "ही", "हाँ", "हां", "haan", "yes"];

const GARMENTS: Record<string, string[]> = {
  blouse: ["blouse", "blauz", "blous", "ब्लाउज", "ब्लाउज़"],
  kurta: ["kurta", "kurti", "कुर्ता", "कुर्ती"],
  shirt: ["shirt", "शर्ट"],
  frock: ["frock", "फ्रॉक"],
  saree: ["saree", "sari", "साड़ी"],
  suit: ["suit", "सूट"],
  salwar: ["salwar", "सलवार"],
  lehenga: ["lehenga", "lehnga", "लहंगा", "लहँगा"],
  pajama: ["pajama", "pyjama", "pajamas", "पाजामा", "पजामा"],
  sherwani: ["sherwani", "शेरवानी"],
  petticoat: ["petticoat", "पेटीकोट"],
  dupatta: ["dupatta", "दुपट्टा"],
  trouser: ["trouser", "trousers", "pant", "pants", "पैंट"],
  jeans: ["jeans", "जींस"],
  dress: ["dress", "ड्रेस"],
  gown: ["gown", "गाउन"],
  uniform: ["uniform", "यूनिफॉर्म"],
};

const GARMENT_DISPLAY: Record<string, { en: string; hi: string }> = {
  blouse: { en: "Blouse", hi: "ब्लाउज़" },
  kurta: { en: "Kurta", hi: "कुर्ता" },
  shirt: { en: "Shirt", hi: "शर्ट" },
  frock: { en: "Frock", hi: "फ्रॉक" },
  saree: { en: "Saree", hi: "साड़ी" },
  suit: { en: "Suit", hi: "सूट" },
  salwar: { en: "Salwar", hi: "सलवार" },
  lehenga: { en: "Lehenga", hi: "लहंगा" },
  pajama: { en: "Pajama", hi: "पाजामा" },
  sherwani: { en: "Sherwani", hi: "शेरवानी" },
  petticoat: { en: "Petticoat", hi: "पेटीकोट" },
  dupatta: { en: "Dupatta", hi: "दुपट्टा" },
  trouser: { en: "Trousers", hi: "पैंट" },
  jeans: { en: "Jeans", hi: "जींस" },
  dress: { en: "Dress", hi: "ड्रेस" },
  gown: { en: "Gown", hi: "गाउन" },
  uniform: { en: "Uniform", hi: "यूनिफॉर्म" },
};

const OCCASIONS: Record<string, string[]> = {
  Diwali: ["diwali", "दिवाली"],
  "school function": ["school function", "स्कूल फंक्शन"],
  wedding: ["wedding", "shaadi", "shadi", "शादी"],
  Eid: ["eid", "ईद"],
  puja: ["puja", "pooja", "पूजा"],
  function: ["function", "फंक्शन"],
  office: ["office", "ऑफिस"],
};

const OCCASION_HI: Record<string, string> = {
  Diwali: "दिवाली",
  "school function": "स्कूल फंक्शन",
  wedding: "शादी",
  Eid: "ईद",
  puja: "पूजा",
  function: "फंक्शन",
  office: "ऑफिस",
};

const COLOURS: Record<string, string[]> = {
  red: ["red", "laal", "lal", "लाल"],
  yellow: ["yellow", "peela", "pila", "पीला", "पीली"],
  maroon: ["maroon", "मरून"],
  blue: ["blue", "neela", "nila", "नीला", "नीली"],
  green: ["green", "hara", "hari", "हरा", "हरी"],
  black: ["black", "kaala", "kala", "काला", "काली"],
  white: ["white", "safed", "सफ़ेद", "सफेद"],
  pink: ["pink", "gulabi", "गुलाबी"],
  orange: ["orange", "narangi", "संतरी", "नारंगी"],
  purple: ["purple", "baingani", "jamuni", "बैंगनी", "जामुनी"],
  grey: ["grey", "gray", "सलेटी"],
  cream: ["cream", "क्रीम"],
  beige: ["beige", "बेज"],
  golden: ["golden", "gold", "सुनहरा"],
  silver: ["silver", "चांदी"],
  navy: ["navy", "नेवी"],
  brown: ["brown", "bhura", "भूरा"],
  magenta: ["magenta", "मैजेंटा"],
  peach: ["peach", "पीच"],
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
  orange: { en: "Orange", hi: "नारंगी" },
  purple: { en: "Purple", hi: "बैंगनी" },
  grey: { en: "Grey", hi: "सलेटी" },
  cream: { en: "Cream", hi: "क्रीम" },
  beige: { en: "Beige", hi: "बेज" },
  golden: { en: "Golden", hi: "सुनहरा" },
  silver: { en: "Silver", hi: "चाँदी" },
  navy: { en: "Navy", hi: "नेवी" },
  brown: { en: "Brown", hi: "भूरा" },
  magenta: { en: "Magenta", hi: "मैजेंटा" },
  peach: { en: "Peach", hi: "पीच" },
};

const LOOSE = ["loose", "looser", "lose", "luus", "लूज", "लूज़", "ढीला", "ढीली", "ढीले", "dheela", "dheeli", "dheele", "dhela"];
const TIGHT = ["tight", "tighter", "टाइट", "fitted", "fit", "फिट", "chhota", "छोटा"];

const FIT_PARTS: Array<{ key: string; en: string; hi: string; words: string[] }> = [
  { key: "waist", en: "Waist", hi: "वेस्ट", words: ["waist", "waste", "वेस्ट", "kamar", "कमर"] },
  { key: "shoulders", en: "Shoulders", hi: "कंधे", words: ["shoulder", "shoulders", "kandha", "kandhe", "कंधा", "कंधे"] },
  { key: "sleeves", en: "Sleeves", hi: "बाजू", words: ["sleeve", "sleeves", "aasteen", "astin", "baju", "बाजू", "आस्तीन"] },
  { key: "length", en: "Length", hi: "लम्बाई", words: ["length", "lambai", "lamba", "लम्बाई", "लंबाई", "लंबा"] },
  { key: "neck", en: "Neck", hi: "गला", words: ["neck", "gala", "गला"] },
  { key: "chest", en: "Chest", hi: "सीना", words: ["chest", "सीना"] },
  { key: "hem", en: "Hem", hi: "फॉल पिको", words: ["hem", "fall", "pico", "पिको", "फॉल"] },
  { key: "zip", en: "Zip", hi: "चेन", words: ["zip", "zipper", "chain", "चेन"] },
  { key: "lining", en: "Lining", hi: "अस्तर", words: ["lining", "astar", "अस्तर"] },
];

const WAIST = ["waist", "waste", "वेस्ट", "kamar", "कमर"];

const PLACE_PEEPAL = ["peepal", "pipal", "पीपल"];
const PLACE_MANDIR = ["mandir", "temple", "मंदिर"];
const PLACE_HOUSE = ["ghar", "house", "घर", "home"];
const BEHIND = ["peeche", "piche", "behind", "पीछे"];

const PERSON_RAJU = ["raju", "rajoo", "राजू"];
const PERSON_SALIM = ["salim", "saleem", "सलीम"];

const DAY_KAL = ["kal", "tomorrow", "कल"];
const DAY_AAJ = ["aaj", "today", "आज"];
const DAY_PARSON = ["parson", "parso", "day after tomorrow", "परसों"];
const WEEKDAYS: Array<{ key: string; en: string; hi: string; words: string[] }> = [
  { key: "monday", en: "Monday", hi: "सोमवार", words: ["monday", "somvar", "somwar", "सोमवार"] },
  { key: "tuesday", en: "Tuesday", hi: "मंगलवार", words: ["tuesday", "mangalvar", "mangalwar", "मंगलवार"] },
  { key: "wednesday", en: "Wednesday", hi: "बुधवार", words: ["wednesday", "budhvar", "budhwar", "बुधवार"] },
  { key: "thursday", en: "Thursday", hi: "गुरुवार", words: ["thursday", "guruvar", "guruwar", "गुरुवार"] },
  { key: "friday", en: "Friday", hi: "शुक्रवार", words: ["friday", "shukravar", "shukrawar", "शुक्रवार"] },
  { key: "saturday", en: "Saturday", hi: "शनिवार", words: ["saturday", "shanivar", "shaniwar", "शनिवार"] },
  { key: "sunday", en: "Sunday", hi: "रविवार", words: ["sunday", "ravivar", "raviwar", "रविवार"] },
];

const PART_SHAAM = ["shaam", "sham", "shyam", "evening", "शाम"];
const PART_SUBAH = ["subah", "morning", "सुबह"];
const PART_DOPAHAR = ["dopahar", "dopehar", "dober", "afternoon", "दोपहर"];

const HINDI_MARKERS = [
  "nahi",
  "nahin",
  "hai",
  "kal",
  "aaj",
  "parson",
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

const SPOKEN_HOUR_WORDS: Record<string, number> = {
  ek: 1, one: 1, "एक": 1,
  do: 2, two: 2, "दो": 2,
  teen: 3, three: 3, "तीन": 3,
  char: 4, chaar: 4, four: 4, "चार": 4,
  paanch: 5, panch: 5, five: 5, "पांच": 5, "पाँच": 5,
  chhah: 6, chhe: 6, six: 6, "छह": 6, "छे": 6,
  saat: 7, seven: 7, "सात": 7,
  aath: 8, eight: 8, "आठ": 8,
  nau: 9, nine: 9, "नौ": 9,
  das: 10, ten: 10, "दस": 10,
  gyarah: 11, eleven: 11, "ग्यारह": 11,
  barah: 12, twelve: 12, "बारह": 12,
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
  const t = norm(text);
  const tokens = t.split(" ").filter(Boolean);
  const hindiNeg = ["nahi", "nahin", "नहीं", "नही", "mat", "मत"];
  const englishNeg = ["not", "no"];
  return raw.map((m, i) => {
    const at = tokenIndexAt(t, m.index);
    const next = raw[i + 1];
    const nextAt = next ? tokenIndexAt(t, next.index) : tokens.length;
    // Only the words up to the next colour, and only a short span, belong to this one.
    const gapEnd = Math.min(nextAt, at + 4);
    const between = at >= 0 ? tokens.slice(at + 1, Math.max(at + 1, gapEnd)) : [];
    const before = at > 0 ? tokens[at - 1] ?? "" : "";
    const prev2 = at > 1 ? tokens[at - 2] ?? "" : "";
    const nextIsClose = Boolean(next) && nextAt - at <= 4;
    // "laal nahi, peela" refuses the first colour. "Red, not blue" refuses the second.
    // "not the yellow one" refuses yellow, including the word between not and the colour.
    const trailingNeg = between.some((tok) => hindiNeg.includes(tok) || (englishNeg.includes(tok) && !nextIsClose));
    const leadingNeg = englishNeg.includes(before) ||
      (englishNeg.includes(prev2) && ["the", "a", "an"].includes(before)) ||
      (!raw[i - 1] && (hindiNeg.includes(before) || englishNeg.includes(before)));
    const affirmed = AFFIRM.includes(between[0] ?? "") || AFFIRM.includes(before);
    return { ...m, negated: trailingNeg || leadingNeg, affirmed };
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
  const t = norm(text);
  const mentions: Array<{ key: string; index: number }> = [];
  for (const [key, words] of Object.entries(GARMENTS)) {
    for (const index of findWords(t, words)) mentions.push({ key, index });
  }
  mentions.sort((a, b) => a.index - b.index);
  if (!mentions.length) return null;

  // Prefer non-negated garments when user says e.g. "saree nahi suit bhejo"
  // or "mat bhejo saree, kurta bhejo". A trailing nahi belongs to the previous garment.
  const positive = mentions.filter((mention, i) => {
    const prev = i === 0 ? null : mentions[i - 1];
    let spanStart = 0;
    if (prev) {
      const prevToken = t.slice(prev.index).split(" ")[0] ?? "";
      spanStart = prev.index + prevToken.length;
    }
    const between = t.slice(spanStart, mention.index).trim();
    const betweenTokens = between.split(/\s+/).filter(Boolean);
    // "saree nahi, peela kurta" refuses the saree. The colour belongs to the kurta.
    const prevTookRefusal = Boolean(prev) && /^(?:nahi|nahin|नहीं|नही)$/iu.test(betweenTokens[0] ?? "");
    const leading = (prevTookRefusal ? betweenTokens.slice(1) : betweenTokens).slice(-3).join(" ");
    const after = windowAfter(t, mention.index, 1);
    const refused = has(leading, ["not", "no", "nahi", "nahin", "नहीं", "नही", "mat", "मत"]) ||
      /(?:^|[^\p{L}\p{N}])(?:mat|मत)\s+bhej/iu.test(leading) ||
      has(after, ["nahi", "nahin", "नहीं", "नही"]);
    return !refused;
  });
  return positive[0] ?? null;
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

function parseFit(text: string, memory?: Pick<Clause, "value">): Partial<Clause> | null {
  const namedParts = FIT_PARTS.filter((p) => has(text, p.words));
  const part = namedParts[0];
  const fragments = text.split(/[;।!?]|,(?!\d)|(?<!\d)\.(?!\d)/u);
  if (part && fragments.length > 1) {
    let value = memory?.value;
    let result: Partial<Clause> | null = null;
    for (const fragment of fragments) {
      if (!FIT_PARTS.some(candidate => has(fragment, candidate.words))) continue;
      const updated = parseFit(fragment.trim(), value ? { value } : undefined);
      if (updated?.value) {
        result = updated;
        value = updated.value;
      }
    }
    if (result) return result;
  }
  if (!part && /^(?:fit|फिट)\s+(?:theek hai|ठीक है|is fine)$/u.test(norm(text))) return null;
  if (!part && memory && /[,;]/.test(memory.value)) return null;
  const hasModifier = has(text, [...LOOSE, ...TIGHT]);
  if (!part && !hasModifier) return null;
  // "shoulders loose and sleeves tight" names two modifiers. Split before the
  // single-modifier check, which would otherwise reject the whole sentence.
  if (namedParts.length > 1 && fragments.length === 1) {
    const pieces = text.split(/\band\b|(?<![\p{L}\p{N}])और(?![\p{L}\p{N}])/iu).map((piece) => piece.trim()).filter(Boolean);
    const parsedPieces = pieces
      .filter((piece) => FIT_PARTS.some((candidate) => has(piece, candidate.words)))
      .map((piece) => parseFit(piece))
      .filter((piece): piece is Partial<Clause> => Boolean(piece?.value));
    if (parsedPieces.length >= 2 && new Set(parsedPieces.map((piece) => piece.value)).size >= 2) {
      let value = memory?.value ?? "";
      for (const piece of pieces) {
        if (!FIT_PARTS.some((candidate) => has(piece, candidate.words))) continue;
        const updated = parseFit(piece, value ? { value } : undefined);
        if (updated?.value) value = updated.value;
      }
      if (value) return { value, spokenHi: value, spokenEn: value };
    }
  }
  const modifier = exclusiveChoice(text, { loose: LOOSE, tight: TIGHT });
  if (hasModifier && !modifier) return null;
  const hasMeasurement = /(?:\b\d+(?:[.,]\d+)?|\b(?:one|two|three|four|half|ek|do|teen|char|aadha))\s*(?:inch(?:es)?|in|cm|centimet(?:er|re)s?)\b|इंच|सेंटीमीटर/iu.test(text);
  const adjustment = has(text, ["kam", "zyada", "कम", "ज़्यादा", "shorter", "longer", "shorten", "lengthen"]);
  if (namedParts.length > 1 && modifier && hasMeasurement && fragments.length === 1) {
    const measured = text.match(/(?:\b\d+(?:[.,]\d+)?|\b(?:one|two|three|four|half|ek|do|teen|char|aadha))\s*(?:inch(?:es)?|in|cm|centimet(?:er|re)s?)\b|इंच|सेंटीमीटर/iu)?.[0] ?? "";
    const label = modifier === "loose" ? "loose" : "fitted";
    const apply = (named: (typeof namedParts)[number]) => `${named.en} ${measured} ${label}`.replace(/\s+/g, " ").trim();
    if (!memory?.value) {
      const detail = namedParts.map(apply).join(", ");
      return { value: detail, spokenHi: detail, spokenEn: detail };
    }
    const oldParts = memory.value.split(/[;]|,(?!\d)\s*/).map((old) => old.trim()).filter(Boolean);
    const next = oldParts.map((old) => {
      const named = namedParts.find((candidate) => has(old, candidate.words));
      return named ? apply(named) : old;
    });
    for (const named of namedParts) {
      if (!oldParts.some((old) => has(old, named.words))) next.push(apply(named));
    }
    const detail = next.join(", ");
    return { value: detail, spokenHi: detail, spokenEn: detail };
  }
  if (namedParts.length > 1 && modifier && fragments.length === 1) {
    const label = modifier === "loose" ? "loose" : "fitted";
    if (!memory?.value) {
      const detail = namedParts.map((named) => `${named.en} ${label}`).join(", ");
      return { value: detail, spokenHi: detail, spokenEn: detail };
    }
    const oldParts = memory.value.split(/[;]|,(?!\d)\s*/).map((old) => old.trim()).filter(Boolean);
    const next = oldParts.map((old) => {
      const named = namedParts.find((candidate) => has(old, candidate.words));
      return named ? `${named.en} ${label}` : old;
    });
    for (const named of namedParts) {
      if (!oldParts.some((old) => has(old, named.words))) next.push(`${named.en} ${label}`);
    }
    const detail = next.join(", ");
    return { value: detail, spokenHi: detail, spokenEn: detail };
  }
  if ((hasMeasurement || adjustment) && !part) return null;
  const preserveOtherParts = (value: string): Partial<Clause> => {
    const oldParts = memory?.value.split(/[;]|,(?!\d)\s*/).map(old => old.trim())
      .filter(old => FIT_PARTS.some(candidate => has(old, candidate.words))) ?? [];
    const index = part ? oldParts.findIndex(old => has(old, part.words)) : -1;
    if (index >= 0) oldParts[index] = value;
    else oldParts.push(value);
    const detail = oldParts.join(", ");
    return { value: detail, spokenHi: detail, spokenEn: detail };
  };
  if (part && (hasMeasurement || adjustment)) {
    if (fragments.length > 1) return null;
    return preserveOtherParts(text.trim());
  }
  if (part && modifier && memory && (/[,;]/.test(memory.value) ||
      (!has(memory.value, part.words) && FIT_PARTS.some(candidate => has(memory.value, candidate.words))))) {
    return preserveOtherParts(`${part.en} ${modifier === "loose" ? "loose" : "fitted"}`);
  }

  if (modifier === "loose") {
    if (!part) return { value: "Thoda loose", spokenHi: "थोड़ा लूज़।", spokenEn: "A little loose." };
    if (part.key === "waist") {
      return { value: "Waist thoda loose", spokenHi: "वेस्ट थोड़ा लूज़।", spokenEn: "Waist a little loose." };
    }
    return {
      value: `${part.en} loose`,
      spokenHi: `${part.hi} ढीला।`,
      spokenEn: `${part.en} a little loose.`,
    };
  }
  if (modifier === "tight") {
    if (!part) return { value: "Fitted", spokenHi: "फिटेड।", spokenEn: "Fitted." };
    if (part.key === "waist") {
      return { value: "Waist fitted", spokenHi: "वेस्ट फिटेड।", spokenEn: "Waist fitted." };
    }
    return {
      value: `${part.en} fitted`,
      spokenHi: `${part.hi} फिटेड।`,
      spokenEn: `${part.en} fitted.`,
    };
  }
  return null;
}

function parseColourClause(text: string, memory?: Clause): Partial<Clause> | null {
  const garment = findGarment(text);
  const garmentColour = garment ? colourBefore(text, garment.index) : null;
  const colourHits = colourMentions(text);
  const attached = garment && garmentColour
    ? colourHits.filter((mention) => mention.index < garment.index && mention.key === garmentColour).at(-1)
    : undefined;
  const dropAttached = attached && garment && garment.index - attached.index <= 24 ? attached.index : -1;
  const mentions = colourHits.filter((mention) => mention.index !== dropAttached);
  const mention = pickColourFromList(mentions);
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
  // A colour that merely restates the garment or current memory colour is not a separate change.
  if (memory && has(memory.value, [c.en.toLowerCase()])) return null;
  return { value: c.en, spokenHi: `${c.hi}।`, spokenEn: `${c.en}.` };
}

function pickColourFromList(mentions: ColourMention[]): ColourMention | null {
  if (!mentions.length) return null;
  const positive = mentions.filter((m) => !m.negated);
  if (positive.length) return positive[positive.length - 1];
  return mentions[mentions.length - 1];
}

const DETAILED_PLACE = /\b(?:road|marg|street|gali|lane|sector|nagar|colony|chowk|flat|block|phase|oak|pine|main|cross)\b/i;

function placeClause(value: string): Partial<Clause> {
  return { value, spokenHi: `${value}।`, spokenEn: `${value}.` };
}

function parsePlace(text: string, memory?: Clause): Partial<Clause> | null {
  const customAddress = extractCustomPlace(text);
  if (customAddress && DETAILED_PLACE.test(customAddress)) return placeClause(customAddress);
  const hasPeepal = has(text, PLACE_PEEPAL);
  const hasMandir = has(text, PLACE_MANDIR);
  const allowDemoLandmark = !memory || /peepal|पीपल|temple|mandir|मंदिर/i.test(memory.value);
  if (allowDemoLandmark && (hasPeepal || hasMandir)) {
    const landmark = exclusiveChoice(text, { peepal: PLACE_PEEPAL, temple: PLACE_MANDIR });
    if (!landmark) return null;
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
      const mandirIdx = findWords(text, PLACE_MANDIR)[0];
      const templeColour = mandirIdx !== undefined ? colourBefore(text, mandirIdx) : null;
      if (templeColour) {
        const c = COLOUR_DISPLAY[templeColour];
        return {
          value: `Near the ${c.en.toLowerCase()} temple`,
          spokenHi: `${c.hi} मंदिर के पास।`,
          spokenEn: `Near the ${c.en.toLowerCase()} temple.`,
        };
      }
      const isBlueMem = memory ? /\bblue\b|नीले/i.test(memory.value) : true;
      if (isBlueMem) {
        return {
          value: "Near the blue temple",
          spokenHi: "नीले मंदिर के पास।",
          spokenEn: "Near the blue temple.",
        };
      }
      return {
        value: "Near the temple",
        spokenHi: "मंदिर के पास।",
        spokenEn: "Near the temple.",
      };
    }
  }

  if (customAddress) return placeClause(customAddress);

  if (has(text, PLACE_HOUSE)) {
    return { value: "House", spokenHi: "घर।", spokenEn: "The house." };
  }
  return null;
}

function extractCustomPlace(text: string): string | null {
  const cleaned = text.trim();
  const clockLead = cleaned.match(/^(?:deliver\s+)?at\s+\d{1,2}(?:[:.\s]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)(?:\s+(?:tomorrow|today|tonight|morning|evening|afternoon|kal|aaj|shaam|subah|dopahar|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar))?\s+/i);
  if (clockLead) return extractCustomPlace(cleaned.slice(clockLead[0].length));
  const patterns = [
    // Prefix landmarks first so "at Metro Gate 2" keeps its full address.
    /\b((?:behind|near|opposite|beside|at)\s+(?:the\s+)?[a-z0-9][a-z0-9\s-]{2,40})/i,
    /\b([a-z0-9\s-]+?\s+(?:road|marg|street|gali|lane|sector|nagar|colony|chowk|(?:main|cross)(?:\s+(?:road|marg|street|gali|lane))?|phase|block|flat)(?:\s*,?\s*(?:behind|near|opposite|beside)\s+[a-z0-9\s-]+)?)/i,
    /\b((?:sector|gali|lane|block|phase|flat|house)\s*(?:no\.?|number)?\s*[a-z0-9-]+(?:\s*,\s*[a-z0-9\s-]+)?)/i,
    /\b([a-z0-9\s-]{2,35}\s+(?:ke\s+(?:peeche|piche|paas|pas|saamne|samne)|gali|sector|road|nagar|colony|chowk|gate|bazaar|market|dukaan|shop))/i,
  ];
  for (const re of patterns) {
    const match = cleaned.match(re);
    if (match?.[1]) {
      const candidate = match[1].replace(/\s+/g, " ").trim().replace(/[,.]+$/, "");
      const start = match.index ?? 0;
      const span = cleaned.slice(start, start + match[0].length + 12);
      // The address pattern stops at an apostrophe, so "at five o'clock" would
      // otherwise become the place "at five o".
      if (/\b(?:baje|बजे|o['’]?clock|o clock)\b/iu.test(span)) continue;
      // "at 5 pm" is a clock. "at 123 Oak Road" is an address.
      const clockOnly = /^\s*(?:deliver\s+)?at\s+\d{1,2}(?:[:.\s]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?(?:\s+(?:tomorrow|today|tonight|morning|evening|afternoon|kal|aaj|shaam|subah|dopahar|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar))?\s*$/i.test(candidate);
      if (!clockOnly && candidate.length >= 4 &&
          !/\b(?:baje|बजे|o['’]?clock|o clock)\b/u.test(candidate)) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1);
      }
    }
  }
  return null;
}

function extractPersonNames(text: string, memory?: Clause, ctx?: ParseContext): string[] {
  const names = new Set<string>();
  const skip = new Set([
    "blouse", "kurta", "shirt", "frock", "saree", "suit", "salwar", "lehenga", "pajama",
    "red", "yellow", "maroon", "blue", "green", "black", "white", "pink", "orange", "purple",
    "diwali", "eid", "school", "function", "wedding", "waist", "loose", "tight", "fitted",
    "peepal", "mandir", "temple", "house", "ghar", "behind", "near", "kal", "aaj", "shaam",
    "subah", "dopahar", "tomorrow", "today", "evening", "morning", "afternoon", "baje",
    "not", "no", "nahi", "nahin", "mat", "the", "and", "or", "comes", "not", "send", "will",
    "bhejna", "bhejo", "aayega", "picks", "up", "didi", "wahi", "same", "only", "please",
    "sector", "gali", "road", "nagar", "colony", "delhi", "west", "east", "north", "south",
    "ok", "okay", "yes", "theek", "hai", "haan",
    "it", "that", "this", "them", "there", "him", "her", "us", "me", "you", "now", "yet",
    "coming", "hi", "hee", "he", "she", "they", "going", "nobody", "anybody", "anyone",
    "here", "later", "order", "details", "do", "does", "hold", "stop", "cancel",
  ]);

  if (ctx?.workerName) {
    const first = ctx.workerName.trim().toLowerCase().split(/\s+/)[0];
    if (first && first.length >= 2) names.add(first);
  }
  const garmentWords = new Set(Object.values(GARMENTS).flat().map((word) => norm(word)));
  const colourWords = new Set(Object.values(COLOURS).flat().map((word) => norm(word)));
  if (memory) {
    for (const token of norm(memory.value).split(" ")) {
      if (token.length >= 3 && !skip.has(token) && !garmentWords.has(token) && !colourWords.has(token) && /^[a-z\u0900-\u097f]+$/i.test(token)) {
        names.add(canonicalPersonName(token));
      }
    }
  }
  // Also extract names explicitly targeted by person verbs in the utterance
  const explicitPatterns = [
    /\b([\p{L}]{2,20})\s+(?:(?:hi|hee)\s+)?(?:ko\s+(?:mat\s+)?bhej(?:na|o)|(?:(?:nahi|nahin)\s+)?aayeg[ai]|(?:will\s+)?(?:not\s+)?(?:come|comes|coming)|picks?\s+up)\b/giu,
    /\b(?:send)\s+([\p{L}]{2,20})\b/giu,
    /\b([\p{L}]{2,20})\s+ke\s+bajaye\b/giu,
    /\bke\s+bajaye\s+([\p{L}]{2,20})\b/giu,
  ];
  for (const re of explicitPatterns) {
    for (const match of text.matchAll(re)) {
      const candidate = norm(match[1] ?? "");
      // "Send jeans" names a garment. "Send Ramesh" names a person.
      if (candidate && !skip.has(candidate) && !garmentWords.has(candidate) && !colourWords.has(candidate)) {
        names.add(canonicalPersonName(candidate));
      }
    }
  }

  // Keep Raju/Salim recognized when present in memory or utterance
  if (has(text, PERSON_RAJU) || (memory && has(memory.value, PERSON_RAJU))) names.add("raju");
  if (has(text, PERSON_SALIM) || (memory && has(memory.value, PERSON_SALIM))) names.add("salim");

  return [...names];
}

function canonicalPersonName(name: string): string {
  const token = norm(name);
  if (PERSON_RAJU.some((word) => norm(word) === token)) return "raju";
  if (PERSON_SALIM.some((word) => norm(word) === token)) return "salim";
  return token;
}

function aliasesForName(name: string): string[] {
  if (name === "raju") return PERSON_RAJU;
  if (name === "salim") return PERSON_SALIM;
  return [name];
}

function personMentions(text: string, memory?: Clause, ctx?: ParseContext) {
  text = stripLeadingRefusal(text);
  const candidates = extractPersonNames(text, memory, ctx);
  const t = norm(text);
  const mentions: Array<{ name: string; index: number }> = [];

  for (const name of candidates) {
    for (const index of findWords(t, aliasesForName(name))) mentions.push({ name, index });
  }
  mentions.sort((a, b) => a.index - b.index);
  const detailed = mentions.map((m, i) => {
    const prevEnd = i === 0 ? 0 : mentions[i - 1].index + mentions[i - 1].name.length;
    const beforeSpan = t.slice(Math.max(prevEnd, m.index - 24), m.index).trim();
    const afterSpan = t.slice(m.index).split(" ").slice(1).join(" ");
    // Do not bleed a trailing "nahi" from the previous person into this person.
    // A leading refusal before the first person stays attached to that person.
    const ownBefore = i > 0 ? beforeSpan.replace(/^(nahi|nahin|नहीं|नही)\b\s*/i, "") : beforeSpan;
    const negated = /^(?:(?:ko|hi|hee|bhi|dono) )?(?:nahi|nahin|mat|नहीं|नही|मत|ke bajaye)(?= |$)/u.test(afterSpan)
      || /^(?:(?:will|is) )?not (?:come|coming)\b/u.test(afterSpan)
      || /(?:^|\s)(?:not|no|nahi|nahin|नहीं|नही)(?: send)?$/u.test(ownBefore);
    const exclusive = /^(?:(?:only|sirf|सिर्फ़|सिर्फ)\s+)/iu.test(afterSpan)
      || /(?:^|\s)(?:only|sirf|सिर्फ़|सिर्फ)$/iu.test(ownBefore)
      || /^(?:hi|hee|ही)(?= |$)/u.test(afterSpan);
    return { ...m, negated, exclusive };
  });
  // "Not Raju; Raju will come" keeps the later instruction for that person.
  const lastByName = new Map<string, (typeof detailed)[number]>();
  for (const mention of detailed) lastByName.set(mention.name, mention);
  return [...lastByName.values()].sort((a, b) => a.index - b.index);
}

function parsePerson(text: string, memory?: Clause, ctx?: ParseContext): Partial<Clause> | null {
  const analysed = personMentions(text, memory, ctx);
  if (!analysed.length) return null;
  if (analysed.length > 1 && has(text, NEG) && has(text, ["and", "aur", "और", "dono", "दोनों"])) return null;

  if (analysed.length >= 2) {
    const pos = analysed.filter((a) => !a.negated);
    const neg = analysed.filter((a) => a.negated);
    if (pos.length === 1 && neg.length === 1) {
      const pName = titleCase(pos[0].name);
      const nName = titleCase(neg[0].name);
      const exclusive = pos[0].exclusive || /^(?:only|sirf|सिर्फ़|सिर्फ)\b/iu.test(norm(text));
      if (exclusive) {
        return {
          value: `Only ${pName} comes, not ${nName}`,
          spokenHi: `सिर्फ़ ${pName} आएगा, ${nName} नहीं।`,
          spokenEn: `Only ${pName} is coming, not ${nName}.`,
        };
      }
      return {
        value: `${pName} comes, not ${nName}`,
        spokenHi: `${pName} आएगा, ${nName} नहीं।`,
        spokenEn: `${pName} is coming, not ${nName}.`,
      };
    }
    if (pos.length >= 2) {
      const pNames = pos.map((p) => titleCase(p.name)).join(" and ");
      if (neg.length) {
        const nNames = neg.map((person) => titleCase(person.name)).join(" and ");
        return {
          value: `${pNames} come, not ${nNames}`,
          spokenHi: `${pNames} आएँगे, ${nNames} नहीं।`,
          spokenEn: `${pNames} are coming, not ${nNames}.`,
        };
      }
      const exclusive = pos.some((person) => person.exclusive) ||
        /^(?:only|sirf|सिर्फ़|सिर्फ)\b/iu.test(norm(text));
      if (exclusive) {
        return {
          value: `Only ${pNames}`,
          spokenHi: `सिर्फ़ ${pNames} आएँगे।`,
          spokenEn: `Only ${pNames} are coming.`,
        };
      }
      return {
        value: pNames,
        spokenHi: `${pNames} आएँगे।`,
        spokenEn: `${pNames} are coming.`,
      };
    }
    return null;
  }

  const single = analysed[0];
  const sName = titleCase(single.name);
  const hindiName = sName === "Raju" ? "राजू" : sName === "Salim" ? "सलीम" : sName;
  if (single.negated) {
    return {
      value: `${sName} nahi aayega`,
      spokenHi: `${hindiName} नहीं आएगा।`,
      spokenEn: `${sName} is not coming.`,
    };
  }
  if (single.exclusive) {
    return {
      value: `Only ${sName}`,
      spokenHi: `सिर्फ़ ${hindiName} आएगा।`,
      spokenEn: `Only ${sName} is coming.`,
    };
  }
  return {
    value: `${sName} aayega`,
    spokenHi: `${hindiName} आएगा।`,
    spokenEn: `${sName} is coming.`,
  };
}

export type TimeValue = {
  value: string;
  spokenHi: string;
  spokenEn: string;
  canonical: string;
};

function phraseSpans(text: string, words: string[]): Array<{ index: number; end: number }> {
  const spans: Array<{ index: number; end: number }> = [];
  for (const word of words) {
    const needle = word.toLowerCase();
    if (!needle) continue;
    let from = 0;
    for (;;) {
      const index = text.indexOf(needle, from);
      if (index < 0) break;
      const before = index === 0 ? " " : text[index - 1];
      const after = index + needle.length >= text.length ? " " : text[index + needle.length];
      if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) {
        spans.push({ index, end: index + needle.length });
      }
      from = index + Math.max(1, needle.length);
    }
  }
  return spans;
}

function timeMentions(text: string): Array<{ key: string; index: number; negated: boolean; affirmed: boolean }> {
  const t = norm(text);
  const groups: Array<{ key: string; words: string[] }> = [
    { key: "kal", words: DAY_KAL },
    { key: "aaj", words: DAY_AAJ },
    { key: "parson", words: DAY_PARSON },
    ...WEEKDAYS.map((w) => ({ key: w.key, words: w.words })),
    { key: "shaam", words: PART_SHAAM },
    { key: "subah", words: PART_SUBAH },
    { key: "dopahar", words: PART_DOPAHAR },
  ];
  const raw: Array<{ key: string; index: number; end: number }> = [];
  for (const g of groups) {
    for (const span of phraseSpans(t, g.words)) raw.push({ key: g.key, ...span });
  }
  const kept = raw.filter((span) => !raw.some((other) =>
    other !== span && other.index <= span.index && other.end >= span.end && other.end - other.index > span.end - span.index,
  ));
  kept.sort((a, b) => a.index - b.index);
  const tokens = t.split(" ").filter(Boolean);
  const hindiNeg = ["nahi", "nahin", "नहीं", "नही", "mat", "मत"];
  const englishNeg = ["not", "no"];
  return kept.map((m, i) => {
    const at = tokenIndexAt(t, m.index);
    // A phrase such as "day after tomorrow" occupies several tokens. The
    // refusal that follows it starts after the phrase, not after its first word.
    const after = tokenIndexAfter(t, m.end);
    const next = kept[i + 1];
    const nextAt = next ? tokenIndexAt(t, next.index) : tokens.length;
    const between = tokens.slice(after, Math.max(after, Math.min(nextAt, after + 2)));
    const before = at > 0 ? tokens[at - 1] ?? "" : "";
    const nextIsClose = Boolean(next) && nextAt - at <= 4;
    // "shaam nahi, dopahar" refuses the first part. "evening, not morning" refuses the second.
    const trailingNeg = between.some((tok) => hindiNeg.includes(tok) || (englishNeg.includes(tok) && !nextIsClose));
    const leadingNeg = englishNeg.includes(before) || (!kept[i - 1] && (hindiNeg.includes(before) || englishNeg.includes(before)));
    const affirmed = AFFIRM.includes(between[0] ?? "") || AFFIRM.includes(before);
    return { key: m.key, index: m.index, negated: trailingNeg || leadingNeg, affirmed };
  });
}

function normalizeDevanagariDigits(text: string): string {
  return text.toLowerCase().replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
}

function parseBaje(text: string): { clock: { n: string; minute: string; period: string; index: number; explicit: boolean } | null; invalid: boolean; refused: boolean } {
  const t = normalizeDevanagariDigits(text);

  // Match all numeric clock candidates (including "5:30 pm", "5 30 pm", "530pm", "5.30 baje", "17:30", "5 baje am")
  const matches = [
    ...t.matchAll(
      /(?<![\d:])(\d{1,2})(?:[:.\s](\d{2}))?\s*(baje|बजे)(?:\s*(am|pm))?(?=$|[^\p{L}\p{N}])|(?<![\d:])(\d{1,2})(?:[:.\s](\d{2}))?\s*(pm|am|o['’]?clock|o clock)\b|(?<![\d:])(\d{1,2})(\d{2})\s*(pm|am)\b|(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\p{L}\p{N}])/gu,
    ),
  ];

  const parsed: Array<{ n: string; minute: string; period: string; index: number; negated: boolean; explicit: boolean }> = [];
  const consumedRefusals: Array<{ start: number; end: number }> = [];
  let previousEnd = 0;
  for (const m of matches) {
    let rawH = 0;
    let minute = "00";
    let period = "";
    let explicit = false;
    if (m[1]) {
      rawH = Number(m[1]);
      minute = m[2] ?? "00";
      period = m[4] ?? "";
      explicit = period === "am" || period === "pm";
    } else if (m[5]) {
      rawH = Number(m[5]);
      minute = m[6] ?? "00";
      const marker = m[7] ?? "";
      if (marker === "am" || marker === "pm") {
        period = marker;
        explicit = true;
      }
    } else if (m[8]) {
      rawH = Number(m[8]);
      minute = m[9];
      period = m[10];
      explicit = period === "am" || period === "pm";
    } else if (m[11]) {
      const hour = Number(m[11]);
      rawH = hour;
      minute = m[12];
      // A bare 24-hour clock keeps its own part of day: 00:30 is 12:30 am.
      // Hours 1–11 do not name am or pm; a later "evening" can still correct them.
      if (hour === 0) {
        rawH = 12;
        period = "am";
        explicit = true;
      } else if (hour < 12) {
        period = "am";
      } else if (hour === 12) {
        period = "pm";
        explicit = true;
      } else {
        rawH -= 12;
        period = "pm";
        explicit = true;
      }
    }

    if (rawH >= 13 && rawH <= 23 && !period) {
      rawH -= 12;
      period = "pm";
      explicit = true;
    }
    if (rawH < 1 || rawH > 12 || Number(minute) > 59) return { clock: null, invalid: true, refused: false };

    const idx = m.index ?? 0;
    const after = t.slice(idx + m[0].length).trimStart();
    const before = t.slice(Math.max(previousEnd, idx - 12), idx);
    const suffix = after.match(/^(?:nahi|nahin|नहीं|नही)(?![\p{L}\p{M}])/u)?.[0] ?? "";
    const negated = Boolean(suffix) || /(?:^|\s)(?:not|no|nahi|nahin|नहीं|नही)\s*$/u.test(before);
    previousEnd = idx + m[0].length;
    if (suffix) {
      const suffixAt = t.indexOf(suffix, previousEnd);
      if (suffixAt >= 0) {
        consumedRefusals.push({ start: suffixAt, end: suffixAt + suffix.length });
        previousEnd = suffixAt + suffix.length;
      }
    }
    parsed.push({ n: String(rawH), minute, period, index: idx, negated, explicit });
  }

  // A later spoken clock can replace an earlier number: "5 pm, actually six o'clock".

  // Spoken Hindi/English clocks: "paanch baje", "पाँच बजे", "saadhe paanch baje",
  // "dedh baje", "dhai baje". Boundaries are Unicode-aware so Devanagari
  // hour tokens (which include combining marks) match.
  const clockPhraseEnd = (start: number): number => {
    const keyword = t.slice(start).match(/(?:baje|बजे|o['’]?clock|o clock)/iu);
    return keyword && keyword.index !== undefined
      ? start + keyword.index + keyword[0].length
      : start;
  };
  const clockNegated = (start: number): boolean => {
    const end = clockPhraseEnd(start);
    const after = t.slice(end).trimStart();
    const before = t.slice(Math.max(0, start - 12), start);
    const suffix = after.match(/^(?:nahi|nahin|नहीं|नही|not|no)(?![\p{L}\p{M}])/u)?.[0] ?? "";
    const lead = before.match(/(?:^|\s)(not|no|nahi|nahin|नहीं|नही)\s*$/u);
    let leading = Boolean(lead);
    if (lead && lead.index !== undefined) {
      const wordAt = lead[0].lastIndexOf(lead[1]);
      const abs = start - before.length + lead.index + wordAt;
      if (consumedRefusals.some((span) => abs >= span.start && abs < span.end)) leading = false;
    }
    return Boolean(suffix) || leading;
  };

  const spoken: Array<{ n: string; minute: string; period: string; index: number; negated: boolean; explicit: boolean }> = [];
  const addSpoken = (n: string, minute: string, period: string, index: number) => {
    spoken.push({ n, minute, period, index, negated: clockNegated(index), explicit: false });
  };
  const hasClockMarker = (match: RegExpMatchArray): boolean => {
    const end = (match.index ?? 0) + match[0].length;
    return /^(?:baje|बजे|o['’]?clock|o clock)(?![\p{L}\p{N}])/iu.test(t.slice(end).trimStart());
  };
  // "dhai baje" is 2:30. "sleeves dhai inch shorter" is a measurement, not a clock.
  for (const dedh of t.matchAll(/(?:^|[^\p{L}\p{N}])(dedh|डेढ़)(?![\p{L}\p{N}])/giu)) {
    if (hasClockMarker(dedh)) addSpoken("1", "30", "", dedh.index ?? 0);
  }
  for (const dhai of t.matchAll(/(?:^|[^\p{L}\p{N}])(dhai|ढाई)(?![\p{L}\p{N}])/giu)) {
    if (hasClockMarker(dhai)) addSpoken("2", "30", "", dhai.index ?? 0);
  }
  for (const saadhe of t.matchAll(/(?<![\p{L}\p{N}])(?:saadhe|sadhe|साढ़े)\s+([\p{L}\p{M}]+)(?![\p{L}\p{N}])/gu)) {
    if (SPOKEN_HOUR_WORDS[saadhe[1]] !== undefined && hasClockMarker(saadhe)) {
      addSpoken(String(SPOKEN_HOUR_WORDS[saadhe[1]]), "30", "", saadhe.index ?? 0);
    }
  }
  for (const wordBaje of t.matchAll(/(?<![\p{L}\p{N}])([\p{L}\p{M}]+)\s+(baje|बजे|o['’]?clock|o clock)(?![\p{L}\p{N}])/gu)) {
    if (SPOKEN_HOUR_WORDS[wordBaje[1]] === undefined) continue;
    // "saadhe paanch baje" is already the half-hour clock. The bare hour must not replace it.
    const before = t.slice(Math.max(0, (wordBaje.index ?? 0) - 16), wordBaje.index ?? 0);
    if (/(?:saadhe|sadhe|साढ़े)\s*$/u.test(before)) continue;
    addSpoken(String(SPOKEN_HOUR_WORDS[wordBaje[1]]), "00", "", wordBaje.index ?? 0);
  }
  const candidates = [
    ...parsed.filter((item) => !item.negated),
    ...spoken.filter((item) => !item.negated),
  ].sort((a, b) => a.index - b.index);
  const chosen = candidates.at(-1);
  if (chosen) {
    return {
      clock: { n: chosen.n, minute: chosen.minute, period: chosen.period, index: chosen.index, explicit: chosen.explicit },
      invalid: false,
      refused: false,
    };
  }
  // "5 baje nahi, deliver tomorrow" refuses a valid clock. It is not "5:90".
  const refused = parsed.some((item) => item.negated) || spoken.some((item) => item.negated);
  return { clock: null, invalid: false, refused };
}

export function parseTimeValue(text: string): TimeValue | null {
  text = stripLeadingRefusal(text);
  if (/^(?:not|no|nahi|nahin|नहीं|नही)(?:\s|$)/iu.test(norm(text))) {
    const separator = text.match(/[,;।]|\b(?:but|instead)\b/iu);
    return separator?.index === undefined ? null : parseTimeValue(text.slice(separator.index + separator[0].length));
  }
  const parts = timeMentions(text);
  const positive = parts.filter((p) => !p.negated);
  const chosen = positive;
  const weekday = chosen.find((p) => WEEKDAYS.some((w) => w.key === p.key))?.key ?? null;
  const day = chosen.find((p) => p.key === "kal" || p.key === "aaj" || p.key === "parson")?.key ?? weekday;
  const part = chosen.find((p) => p.key === "shaam" || p.key === "subah" || p.key === "dopahar")?.key ?? null;
  const reading = parseBaje(text);
  if (reading.invalid) return null;
  const baje = reading.clock;

  // Reject malformed clocks such as "13 pm" or "25:00". A refused valid clock
  // ("5 baje nahi") must still leave the delivery day.
  const normDigits = normalizeDevanagariDigits(text);
  if (!baje && !reading.refused && (/\d[\d:.\s]*(?:am|pm|baje|बजे|o['’]?clock|o clock)/i.test(normDigits) || /(?<![\d:])\d{1,2}:\d{2}(?![\d:])/.test(normDigits))) return null;
  if (!day && !part && !baje) return null;

  const weekdayMeta = WEEKDAYS.find((w) => w.key === day);
  const dayValue = day === "kal" ? "Kal" : day === "aaj" ? "Aaj" : day === "parson" ? "Parson" : weekdayMeta?.en ?? "";
  const dayEn = day === "kal" ? "Tomorrow" : day === "aaj" ? "This" : day === "parson" ? "Day after tomorrow" : weekdayMeta?.en ?? "";
  const dayHi = day === "kal" ? "कल" : day === "aaj" ? "आज" : day === "parson" ? "परसों" : weekdayMeta?.hi ?? "";
  const partEn = part === "shaam" ? "evening" : part === "subah" ? "morning" : part === "dopahar" ? "afternoon" : "";
  const partHi = part === "shaam" ? "शाम" : part === "subah" ? "सुबह" : part === "dopahar" ? "दोपहर" : "";

  if (baje) {
    const n = baje.n;
    const en = ENGLISH_NUMBERS[n] ?? n;
    const hi = HINDI_NUMBERS[n] ?? n;
    const minute = baje.minute === "00" ? "" : `:${baje.minute}`;
    const clock = `${n}${minute}`;
    let period = baje.period;
    // "Tomorrow evening at 5:30" names the part of day. A bare hour does not.
    // "kal shaam 5.30 baje" leaves the period empty, so the value stays "baje".
    if (!baje.explicit && period) {
      if (part === "shaam" || part === "dopahar") period = "pm";
      else if (part === "subah") period = "am";
    }
    const effectivePeriod = period || (part === "subah" ? "am" : "");
    const suffix = period || "baje";
    const dayPrefix = dayValue ? `${dayValue} ` : "";
    const periodHi = effectivePeriod === "am" ? "सुबह " : effectivePeriod === "pm" ? "शाम " : "";
    return {
      value: `${dayPrefix}${clock} ${suffix}${part ? ` ${part}` : ""}`,
      spokenHi: `${dayHi ? dayHi + " " : ""}${partHi ? partHi + " " : periodHi}${minute ? clock : hi} बजे।`,
      spokenEn: `${day ? (day === "kal" ? "Tomorrow " : day === "aaj" ? "Today " : dayEn + " ") : ""}${minute ? clock : en} ${period || "o'clock"}${partEn ? " in the " + partEn : ""}.`,
      canonical: `${day ? day + "|" : ""}baje:${n}${minute}${effectivePeriod === "am" ? ":am" : ""}${part ? "|" + part : ""}`,
    };
  }
  if (day && part) {
    return {
      value: `${dayValue} ${part}`,
      spokenHi: `${dayHi} ${partHi}।`,
      spokenEn: `${dayEn} ${partEn}.`,
      canonical: `${day}|${part}`,
    };
  }
  if (part) {
    const label = part === "shaam" ? "Shaam" : part === "subah" ? "Subah" : "Dopahar";
    return { value: label, spokenHi: `${partHi}।`, spokenEn: `${partEn}.`, canonical: part };
  }
  if (day) {
    return {
      value: dayValue,
      spokenHi: `${dayHi}।`,
      spokenEn: `${day === "aaj" ? "Today" : dayEn}.`,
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
      return `${g?.key ?? v}|${o ?? "none"}|${colour?.key ?? "none"}`;
    }
    case "fit": {
      if (/\d|[,;]|इंच|\b(?:inch|inches|cm)\b/u.test(value)) return v;
      const part = FIT_PARTS.find((p) => has(v, p.words))?.key ?? "waist";
      if (has(v, LOOSE)) return `${part}:loose`;
      if (has(v, TIGHT)) return `${part}:tight`;
      return v;
    }
    case "colour": {
      const m = pickColour(v);
      return m ? `${m.key}${m.negated ? ":neg" : ""}` : v;
    }
    case "place": {
      if (!DETAILED_PLACE.test(v) && has(v, PLACE_PEEPAL)) return `peepal:${has(v, BEHIND) ? "behind" : "near"}`;
      if (!DETAILED_PLACE.test(v) && has(v, PLACE_MANDIR)) {
        const idx = findWords(v, PLACE_MANDIR)[0];
        const col = idx !== undefined ? colourBefore(v, idx) : null;
        return `mandir:${col ?? "any"}`;
      }
      if (has(v, PLACE_HOUSE) && v.split(" ").length <= 2) return "house";
      return v;
    }
    case "person": {
      const mentions = personMentions(v);
      if (!mentions.length) return v;
      return mentions
        .map(({ name, negated, exclusive }) => `${name}:${negated ? "neg" : "pos"}${exclusive ? ":only" : ""}`)
        .sort()
        .join("|");
    }
    case "time": {
      const t = parseTimeValue(v);
      return t?.canonical ?? v;
    }
  }
}

export function isSameClause(memory: Clause, parsed: Partial<Clause>): boolean {
  if (!parsed.value) return false;
  if (memory.id === "person") {
    const old = personMentions(memory.value, memory);
    const next = personMentions(parsed.value, memory);
    if (next.length) {
      const subset = next.every(candidate =>
        old.some(person => person.name === candidate.name && person.negated === candidate.negated),
      );
      if (!subset) return false;
      // An explicit "only Ramesh" narrows the agreed people; a plain restatement does not.
      if (next.some(candidate => candidate.exclusive)) {
        const positivesNext = next.filter(candidate => !candidate.negated);
        const positivesOld = old.filter(person => !person.negated);
        return positivesNext.length === positivesOld.length &&
          positivesNext.every(candidate => positivesOld.some(person => person.name === candidate.name));
      }
      return true;
    }
  }
  return canonicalClause(memory.id, memory.value) === canonicalClause(memory.id, parsed.value);
}

/* ------------------------------------------------------------------ *
 * Public parsing entry points
 * ------------------------------------------------------------------ */

export type ParsedOrder = Partial<Record<ClauseId, Partial<Clause>>>;

export function parseOrder(text: string, memory: Clause[], ctx?: ParseContext): ParsedOrder {
  const out: ParsedOrder = {};
  const mem = (id: ClauseId) => memory.find((c) => c.id === id);

  const garment = parseGarment(text, mem("garment"));
  if (garment) out.garment = garment;

  const fit = parseFit(text, mem("fit"));
  if (fit) out.fit = fit;

  const colour = parseColourClause(text, mem("colour"));
  if (colour) out.colour = colour;

  const place = parsePlace(text, mem("place"));
  if (place) out.place = place;

  const person = parsePerson(text, mem("person"), ctx);
  if (person) out.person = person;

  const time = parseTimeClause(text);
  if (time) out.time = time;

  return out;
}

export function applyCorrection(clause: Clause, text: string, lang: Language, ctx?: ParseContext): Clause | null {
  let parsed: Partial<Clause> | null = null;
  switch (clause.id) {
    case "garment":
      parsed = parseGarment(text, clause);
      break;
    case "fit":
      parsed = parseFit(text, clause);
      break;
    case "colour":
      parsed = correctionColour(text);
      break;
    case "place":
      parsed = parsePlace(text, clause);
      break;
    case "person":
      parsed = parsePerson(text, clause, ctx);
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
    ...(lang === "en" ? { spokenHi: parsed.spokenHi ?? parsed.spokenEn ?? clause.spokenHi } : {}),
  };
}

function correctionColour(text: string): Partial<Clause> | null {
  const mentions = colourMentions(text);
  if (!mentions.length) return null;
  const affirmed = mentions.filter((m) => m.affirmed && !m.negated);
  const positive = mentions.filter((m) => !m.negated);
  const chosen = affirmed.length ? affirmed[affirmed.length - 1] : positive.length ? positive[positive.length - 1] : mentions[mentions.length - 1];
  const c = COLOUR_DISPLAY[chosen.key];
  // "Haan, peela nahi" is both a yes and a refusal. The refusal wins.
  if (chosen.negated) {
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
  const t = norm(text);
  const hasGarment = has(t, Object.values(GARMENTS).flat());
  const badNotNegated = /\b(bed|bhed)\b/i.test(t) || (/\bbad\b/i.test(t) && !/\b(not|no|very|too|is)\s+bad\b/i.test(t));
  if (badNotNegated && hasGarment) return "colour";

  const westAsWaist = /\bwest\b/i.test(t)
    && !has(t, WAIST)
    && !/\bwest\s+(delhi|bengal|side|end|gate|coast|block|zone)\b/i.test(t)
    && (has(t, [...LOOSE, ...TIGHT]) || has(t, ["thoda", "little", "bit", "inch", "size"]) || hasGarment);
  if (westAsWaist) return "waist";

  if (has(text, ["red", "laal", "लाल"]) && has(text, ["maroon", "मरून"]) && !has(text, NEG) && !has(text, AFFIRM)) {
    return "colour";
  }
  return null;
}

export function isConfirm(text: string): boolean {
  const t = norm(text)
    .replace(/^please\s+|\s+please$/g, "")
    .replace(/\b(koi dikkat nahi|no problem)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return false;
  return /^(?:(?:theek hai na|theek hai|thik hai|theek|thik|haan ji|haan na|haan|han|ha|yes|ok|okay|bilkul|send it|kar do|bhej do na|bhej do|bhejo|ठीक है ना|ठीक है|ठीक|हाँ जी|हाँ ना|हाँ|हां|भेज दो|भेजो|कर दो)(?:\s+|$))+$/.test(t);
}

export function isRejection(text: string): boolean {
  if (isConfirm(text)) return false;
  return has(text, [...NEG, "no", "cancel", "rehne do", "rehne", "रुको", "wait"]);
}

export function isCancellation(text: string): boolean {
  const t = norm(text).replace(/^please | please$/g, "");
  return /^(?:(?:no|nahi|nahin|नहीं|नही)\s+)?(?:no|not now|do not send(?: it| the order)?|cancel(?: it| the order)?|stop|wait|nahi|nahin|rehne do|mat bhejo|mat bhejna|नहीं|नही|मत भेजो|रहने दो|रुको)$/u.test(t);
}

/**
 * An explicit refusal to send the whole order ("don't send it, wait until
 * tomorrow"), as opposed to a detail-level correction ("not 5 pm, 6 pm") or a
 * person correction ("don't send Raju, send Salim").
 */
export function isSendRefusal(text: string, memory: Clause[] = [], ctx?: ParseContext): boolean {
  const t = norm(text);
  if (isConfirm(t)) return false;
  const orderLevel =
    /\b(?:don'?t|do\s*not|won'?t|should\s*not)\s+(?:send|bhej)/iu.test(t) ||
    /(?:mat|मत)\s+(?:bhej(?:o|na)?|भेज)/iu.test(t) ||
    /(?:bhej(?:o|na)?|भेज(?:ो|ो|ना)?)\s*(?:mat|nahi|nahin|नहीं|नही)\b/iu.test(t);
  if (!orderLevel) return false;
  // Read the object before punctuation is stripped. "Don't send, Salim will
  // come" is a refusal. "Don't send Raju, send Salim" is a person correction.
  // \b is an ASCII boundary, so it misses "भेजो" after a space.
  const verb = /(?<![\p{L}\p{N}])(?:send|bhej(?:o|na)?|भेज(?:ो|ना)?)(?![\p{L}\p{N}])/giu;
  let sendAt = -1;
  for (const match of text.matchAll(verb)) {
    const index = match.index ?? 0;
    const before = text.slice(Math.max(0, index - 24), index);
    const after = text.slice(index + match[0].length);
    const negated = /(?:don['’]?t|do\s*not|won['’]?t|should\s*not|mat|मत)\s*$/iu.test(before)
      || /^\s*(?:mat|nahi|nahin|नहीं|नही)\b/iu.test(after);
    if (negated) sendAt = index;
  }
  // Keep the comma on the verb boundary. "Don't send, Salim..." has no object.
  const afterVerb = sendAt < 0 ? "" : text.slice(sendAt).replace(/^[^\s,;।!?]+/, "");
  const sameClause = (afterVerb.split(/[,;।!?]/)[0] ?? "").trim();
  const objectWord = norm(sameClause).split(" ")[0] ?? "";
  const notAPerson = new Set([
    "", "the", "it", "this", "that", "order", "details", "to", "him", "her",
    "mat", "मत", "nahi", "nahin", "नहीं", "नही", "no", "not", "please",
    "tomorrow", "today", "now", "later", "kal", "aaj", "my", "our", "your",
    "anything", "something", "nothing", "yet", "until", "before", "after", "again", "soon",
  ]);
  if (notAPerson.has(objectWord)) return true;
  const named = parsePerson(t, memory.find((clause) => clause.id === "person"), ctx);
  return !(named || /^[\p{L}\p{M}]{2,}$/u.test(objectWord));
}

function longestChoice<T extends string>(text: string, choices: Record<T, string[]>): T | null {
  const t = norm(text);
  const hits: Array<{ key: T; phrase: string; index: number }> = [];
  for (const [key, words] of Object.entries(choices) as Array<[T, string[]]>) {
    for (const word of words) {
      const phrase = word.toLowerCase();
      if (!phrase) continue;
      const index = t.indexOf(phrase);
      if (index < 0) continue;
      const beforeChar = index === 0 ? " " : t[index - 1];
      const afterChar = index + phrase.length >= t.length ? " " : t[index + phrase.length];
      if (/[\p{L}\p{N}]/u.test(beforeChar) || /[\p{L}\p{N}]/u.test(afterChar)) continue;
      const lead = t.slice(0, index).trim().split(" ").at(-1) ?? "";
      const trail = t.slice(index + phrase.length).trim().split(" ")[0] ?? "";
      // "not Mummy" refuses Mummy. "Mummy nahi Priya" refuses Mummy, not Priya.
      if (["not", "no"].includes(lead) || ["nahi", "nahin", "नहीं", "नही"].includes(trail)) continue;
      hits.push({ key, phrase, index });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => b.phrase.length - a.phrase.length || a.index - b.index);
  const best = hits[0];
  if (hits.some((hit) => hit.phrase.length === best.phrase.length && hit.key !== best.key)) return null;
  const bestEnd = best.index + best.phrase.length;
  const outside = hits.some((hit) => hit.key !== best.key && (hit.index < best.index || hit.index + hit.phrase.length > bestEnd));
  return outside ? null : best.key;
}

function refusedChoiceSpans(text: string, choices: Record<string, string[]>): Array<{ start: number; end: number }> {
  const t = norm(text);
  const spans: Array<{ start: number; end: number }> = [];
  for (const words of Object.values(choices)) {
    for (const word of words) {
      const phrase = word.toLowerCase();
      if (!phrase) continue;
      let from = 0;
      for (;;) {
        const index = t.indexOf(phrase, from);
        if (index < 0) break;
        const beforeChar = index === 0 ? " " : t[index - 1];
        const afterChar = index + phrase.length >= t.length ? " " : t[index + phrase.length];
        const bounded = !/[\p{L}\p{N}]/u.test(beforeChar) && !/[\p{L}\p{N}]/u.test(afterChar);
        const lead = t.slice(0, index).trim().split(" ").at(-1) ?? "";
        const trail = t.slice(index + phrase.length).trim().split(" ")[0] ?? "";
        if (bounded && (["not", "no"].includes(lead) || ["nahi", "nahin", "नहीं", "नही"].includes(trail))) {
          spans.push({ start: index, end: index + phrase.length });
        }
        from = index + Math.max(1, phrase.length);
      }
    }
  }
  return spans;
}

function exclusiveChoice<T extends string>(text: string, choices: Record<T, string[]>): T | null {
  const t = norm(text);
  const mentions = Object.entries(choices).flatMap(([key, words]) =>
    findWords(t, words as string[]).map((index) => ({ key: key as T, index })),
  ).sort((a, b) => a.index - b.index);
  const positive = mentions.filter((mention, i) => {
    const before = t.slice(i === 0 ? 0 : mentions[i - 1].index, mention.index).trim().split(" ").slice(-2).join(" ");
    const after = windowAfter(t, mention.index, 1);
    return !has(before, ["not", "no"]) && !has(after, ["nahi", "nahin", "नहीं", "नही"]);
  });
  const unique = [...new Set(positive.map((mention) => mention.key))];
  return unique.length === 1 ? unique[0] : null;
}

function choiceStandsAlone(
  text: string,
  picked: string,
  choices: Record<string, string[]>,
  tokens: Record<string, string[]>,
): boolean {
  const t = norm(text);
  const spans: Array<{ start: number; end: number }> = [];
  for (const phrase of choices[picked] ?? []) {
    const needle = phrase.toLowerCase();
    if (!needle) continue;
    let from = 0;
    for (;;) {
      const index = t.indexOf(needle, from);
      if (index < 0) break;
      const beforeChar = index === 0 ? " " : t[index - 1];
      const afterChar = index + needle.length >= t.length ? " " : t[index + needle.length];
      if (!/[\p{L}\p{N}]/u.test(beforeChar) && !/[\p{L}\p{N}]/u.test(afterChar)) {
        spans.push({ start: index, end: index + needle.length });
      }
      from = index + Math.max(1, needle.length);
    }
  }
  if (!spans.length) return true;
  const blocked = refusedChoiceSpans(text, choices);
  for (const [id, words] of Object.entries(tokens)) {
    if (id === picked) continue;
    const competes = findWords(t, words).some((index) =>
      spans.every((span) => index < span.start || index >= span.end) &&
      blocked.every((span) => index < span.start || index >= span.end));
    if (competes) return false;
  }
  return true;
}

export function parseJobChoice(
  text: string,
  jobs?: Array<{ id: string; title: string; clauses: Clause[] }>,
): string | null {
  if (jobs && jobs.length > 0) {
    const choices: Record<string, string[]> = {};
    const tokens: Record<string, string[]> = {};
    for (const job of jobs) {
      const garmentClause = job.clauses.find((c) => c.id === "garment")?.value ?? "";
      const gKey = findGarment(garmentClause)?.key ?? findGarment(job.title)?.key;
      const gWords = gKey ? GARMENTS[gKey] ?? [] : [];
      const titleTokens = norm(job.title).split(" ").filter((tok) => tok.length >= 3);
      choices[job.id] = [...new Set([norm(job.title), norm(garmentClause)].filter((value) => value.length > 0))];
      tokens[job.id] = [...new Set([job.id.toLowerCase(), ...gWords, ...titleTokens])];
    }
    const picked = longestChoice(text, choices);
    // "Diwali blouse or kurta" names a second order. A lone title still stands.
    if (picked && choiceStandsAlone(text, picked, choices, tokens)) return picked;
    const blocked = refusedChoiceSpans(text, choices);
    const visible: Record<string, string[]> = {};
    const normalized = norm(text);
    for (const [id, words] of Object.entries(tokens)) {
      visible[id] = words.filter((word) => findWords(normalized, [word]).some((index) =>
        !blocked.some((span) => index >= span.start && index < span.end)));
    }
    return exclusiveChoice(text, visible);
  }
  return exclusiveChoice(text, { blouse: GARMENTS.blouse, kurta: GARMENTS.kurta });
}

export function parseSpeaker(
  text: string,
  speakers?: Array<{ owner: string; customerName: string }>,
): string | null {
  if (speakers && speakers.length > 0) {
    const choices: Record<string, string[]> = {};
    const tokens: Record<string, string[]> = {};
    for (const s of speakers) {
      const lower = norm(s.customerName);
      const extras = lower === "mummy"
        ? ["mummy", "mumma", "maa", "mother", "ammi", "अम्मी", "मम्मी", "माँ", "मां"]
        : lower === "priya"
          ? ["priya", "प्रिया"]
          : [];
      choices[s.owner] = [lower];
      tokens[s.owner] = [...new Set([...lower.split(" ").filter((part) => part.length >= 2), ...extras])];
    }
    const picked = longestChoice(text, choices);
    // "Priya or Maa" names a second speaker. "Maa" alone still selects Mummy.
    if (picked && choiceStandsAlone(text, picked, choices, tokens)) return picked;
    const blocked = refusedChoiceSpans(text, choices);
    const visible: Record<string, string[]> = {};
    const normalized = norm(text);
    for (const [id, words] of Object.entries(tokens)) {
      visible[id] = words.filter((word) => findWords(normalized, [word]).some((index) =>
        !blocked.some((span) => index >= span.start && index < span.end)));
    }
    return exclusiveChoice(text, visible);
  }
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
