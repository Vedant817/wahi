import { describe, expect, it } from "vitest";
import { seedJobs } from "../data/seed";
import {
  BED_MISHEAR,
  COLOUR_CORRECTION,
  ENGLISH_ORDER,
  SAMPLE_UTTERANCE,
  TIME_CORRECTION,
  WEST_ACCENT,
} from "../data/script";
import {
  applyCorrection,
  canonicalClause,
  detectAmbiguity,
  detectLanguage,
  isConfirm,
  isSameClause,
  parseJobChoice,
  parseOrder,
  parseSpeaker,
  parseTimeValue,
} from "./parse";
import type { ClauseId } from "../types";

const blouse = seedJobs(1)[0];

function mem(id: ClauseId) {
  const c = blouse.clauses.find((x) => x.id === id);
  if (!c) throw new Error(`missing ${id}`);
  return c;
}

describe("parseOrder", () => {
  const parsed = parseOrder(SAMPLE_UTTERANCE, blouse.clauses);

  it("splits the sample sentence into the six clauses", () => {
    expect(parsed.garment?.value).toBe("Red blouse, Diwali");
    expect(parsed.fit?.value).toBe("Waist thoda loose");
    expect(parsed.colour?.value).toBe("Not yellow");
    expect(parsed.place?.value).toBe("House behind the peepal");
    expect(parsed.person?.value).toBe("Raju nahi aayega");
    expect(parsed.time?.value).toBe("Kal shaam");
  });

  it("speaks the sample back in the spec's Hindi lines", () => {
    expect(parsed.fit?.spokenHi).toBe("वेस्ट थोड़ा लूज़।");
    expect(parsed.colour?.spokenHi).toBe("पीला नहीं।");
    expect(parsed.place?.spokenHi).toBe("पीपल वाले घर के पीछे।");
    expect(parsed.person?.spokenHi).toBe("राजू नहीं आएगा।");
    expect(parsed.time?.spokenHi).toBe("कल शाम।");
  });

  it("marks only fit, colour and time as changed", () => {
    expect(isSameClause(mem("garment"), parsed.garment!)).toBe(true);
    expect(isSameClause(mem("fit"), parsed.fit!)).toBe(false);
    expect(isSameClause(mem("colour"), parsed.colour!)).toBe(false);
    expect(isSameClause(mem("place"), parsed.place!)).toBe(true);
    expect(isSameClause(mem("person"), parsed.person!)).toBe(true);
    expect(isSameClause(mem("time"), parsed.time!)).toBe(false);
  });

  it("keeps the memory when only 'wahi' is said", () => {
    const empty = parseOrder("wahi", blouse.clauses);
    expect(Object.keys(empty)).toHaveLength(0);
  });

  it("reads a full English sentence as English", () => {
    expect(detectLanguage(ENGLISH_ORDER)).toBe("en");
    const english = parseOrder(ENGLISH_ORDER, blouse.clauses);
    expect(english.garment?.value).toBe("Red blouse, Diwali");
    expect(english.colour?.value).toBe("Not yellow");
    expect(english.person?.value).toBe("Raju nahi aayega");
  });

  it("reads Hinglish as Hindi", () => {
    expect(detectLanguage(SAMPLE_UTTERANCE)).toBe("hi");
  });
});

describe("corrections", () => {
  it("repairs only the colour clause", () => {
    const colour = mem("colour");
    const next = applyCorrection(colour, COLOUR_CORRECTION, "hi");
    expect(next?.value).toBe("Yellow");
    expect(next?.spokenHi).toBe("पीला ही रहेगा।");
    expect(next?.changed).toBe(true);
    expect(next?.accepted).toBe(false);
  });

  it("repairs only the time clause", () => {
    const time = mem("time");
    const next = applyCorrection(time, TIME_CORRECTION, "hi");
    expect(next?.value).toBe("Dopahar");
    expect(next?.spokenHi).toBe("दोपहर।");
  });

  it("does not invent a correction from silence-like text", () => {
    expect(applyCorrection(mem("colour"), "hmm", "hi")).toBeNull();
  });
});

describe("failure handling", () => {
  it("flags a misheard red as an ambiguity", () => {
    expect(detectAmbiguity(BED_MISHEAR)).toBe("colour");
  });

  it("flags west as a waist ambiguity", () => {
    expect(detectAmbiguity(WEST_ACCENT)).toBe("waist");
  });

  it("does not flag the clean sample", () => {
    expect(detectAmbiguity(SAMPLE_UTTERANCE)).toBeNull();
  });

  it("accepts only a clear confirmation", () => {
    expect(isConfirm("theek hai")).toBe(true);
    expect(isConfirm("haan bhej do")).toBe(true);
    expect(isConfirm("nahi")).toBe(false);
    expect(isConfirm("peela nahi")).toBe(false);
  });

  it("understands the two-job and speaker answers", () => {
    expect(parseJobChoice("kurta")).toBe("kurta");
    expect(parseJobChoice("blouse wala")).toBe("blouse");
    expect(parseSpeaker("mummy")).toBe("mummy");
    expect(parseSpeaker("Priya")).toBe("priya");
    expect(parseSpeaker("something else")).toBeNull();
  });

  it("canonicalises 5 pm and 5 baje as the same time", () => {
    expect(canonicalClause("time", "5 pm")).toBe(canonicalClause("time", "5 baje"));
    expect(parseTimeValue("kal shaam")?.canonical).toBe("kal|shaam");
    expect(parseTimeValue("shaam nahi, dopahar")?.canonical).toBe("dopahar");
  });
});


describe("fail-closed natural replies", () => {
  it.each(["no okay", "okay but wait", "I said no, okay", "yes tomorrow morning", "हाँ लेकिन रुको", "haan shaam nahi dopahar"])("does not confirm compound or contradictory reply: %s", text => {
    expect(isConfirm(text)).toBe(false);
  });
  it.each(["yes", "okay", "theek hai", "haan bhej do", "ठीक है", "हाँ भेज दो", "please yes"])("accepts explicit confirmation: %s", text => {
    expect(isConfirm(text)).toBe(true);
  });
  it("respects negation and refuses ambiguous job choices", () => {
    expect(parseJobChoice("blouse nahi kurta")).toBe("kurta");
    expect(parseJobChoice("not blouse, kurta")).toBe("kurta");
    expect(parseJobChoice("blouse or kurta")).toBeNull();
    expect(parseJobChoice("blouse nahi")).toBeNull();
  });
  it("respects negation and refuses ambiguous speaker choices", () => {
    expect(parseSpeaker("mummy nahi Priya")).toBe("priya");
    expect(parseSpeaker("not mummy, Priya")).toBe("priya");
    expect(parseSpeaker("Priya or mummy")).toBeNull();
    expect(parseSpeaker("mummy nahi")).toBeNull();
  });
});

describe("time and change fidelity", () => {
  it("retains day, minutes and am/pm in spoken and canonical values", () => {
    expect(parseTimeValue("5:30 pm")?.value).toBe("5:30 pm");
    expect(parseTimeValue("tomorrow at 5 pm")?.value).toBe("Kal 5 pm");
    expect(parseTimeValue("kal 5 baje")?.canonical).toBe("kal|baje:5");
    expect(parseTimeValue("5 am")?.canonical).not.toBe(parseTimeValue("5 pm")?.canonical);
    expect(parseTimeValue("5:30 pm")?.spokenEn).toContain("5:30 pm");
    expect(parseTimeValue("कल ५:३० बजे")?.value).toBe("Kal 5:30 baje");
  });
  it.each(["13 pm", "5:90 pm", "tomorrow at 25 pm", "0 am"])("rejects invalid numeric time: %s", text => {
    expect(parseTimeValue(text)).toBeNull();
  });
  it("keeps tomorrow when replacing evening with afternoon", () => {
    expect(parseTimeValue("kal shaam nahi dopahar")?.value).toBe("Kal dopahar");
  });
  it("marks landmark relation and garment colour changes", () => {
    expect(canonicalClause("place", "House behind the peepal")).not.toBe(canonicalClause("place", "House near the peepal"));
    expect(canonicalClause("garment", "Red blouse, Diwali")).not.toBe(canonicalClause("garment", "Yellow blouse, Diwali"));
  });
  it("understands common Devanagari fit transcription and a negated fit correction", () => {
    expect(parseOrder("वेस्ट थोड़ा लूज़", blouse.clauses).fit?.value).toBe("Waist thoda loose");
    expect(applyCorrection(mem("fit"), "waist loose nahi tight", "hi")?.value).toBe("Waist fitted");
    expect(applyCorrection(mem("fit"), "not loose", "en")).toBeNull();
  });
});


it("does not select a negated landmark or guess between two positive landmarks", () => {
  expect(parseOrder("not behind peepal, temple", blouse.clauses).place?.value).toBe("Near the blue temple");
  expect(parseOrder("peepal nahi mandir", blouse.clauses).place?.value).toBe("Near the blue temple");
  expect(parseOrder("peepal or temple", blouse.clauses).place).toBeUndefined();
});
