import { describe, expect, it } from "vitest";
import { makeClause } from "../data/seed";
import {
  applyCorrection,
  canonicalClause,
  detectAmbiguity,
  detectLanguage,
  isConfirm,
  isSameClause,
  isSendRefusal,
  parseJobChoice,
  parseOrder,
  parseSpeaker,
  parseTimeValue,
} from "./parse";
import type { ClauseId, Clause, Job } from "../types";

const SAMPLE_UTTERANCE =
  "Didi, wahi red blouse, Diwali wala, bas waist thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.";
const COLOUR_CORRECTION = "peela hi, maroon nahi";
const TIME_CORRECTION = "shaam nahi, dopahar";
const BED_MISHEAR =
  "Didi, wahi bed blouse, Diwali wala, bas waist thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.";
const WEST_ACCENT =
  "Didi, wahi red blouse, Diwali wala, bas west thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.";
const ENGLISH_ORDER =
  "Same red blouse, the Diwali one, waist a little loose, not the yellow one, behind the peepal tree, tomorrow evening, don't send Raju.";

/** Saved-order fixture for parser cases. The running app does not load it. */
const blouse: Job = {
  id: "saved-order",
  owner: "customer",
  customerName: "Customer",
  workerName: "Worker",
  title: "Saved order",
  status: "open",
  lang: "hi",
  updatedAt: 1,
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
};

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

describe("generalized bilingual & custom-workspace parsing", () => {
  it("accepts natural confirmations and rejects compound/contradictory ones", () => {
    expect(isConfirm("theek hai na")).toBe(true);
    expect(isConfirm("haan bhej do na")).toBe(true);
    expect(isConfirm("yes send it")).toBe(true);
    expect(isConfirm("okay, send it please")).toBe(true);
    expect(isConfirm("koi dikkat nahi bhej do")).toBe(true);
    expect(isConfirm("haan na")).toBe(true);
  });

  it("handles spoken times, spaces, 24h clocks, negation, and am/pm", () => {
    expect(parseTimeValue("at 5 30pm")?.value).toBe("5:30 pm");
    expect(parseTimeValue("at 530pm")?.value).toBe("5:30 pm");
    expect(parseTimeValue("kal shaam 5.30 baje")?.value).toBe("Kal 5:30 baje shaam");
    expect(parseTimeValue("kal shaam paanch baje")?.value).toBe("Kal 5 baje shaam");
    expect(parseTimeValue("kal saadhe paanch baje")?.value).toBe("Kal 5:30 baje");
    expect(parseTimeValue("kal dopahar dedh baje")?.value).toBe("Kal 1:30 baje dopahar");
    expect(parseTimeValue("kal 17:30")?.value).toBe("Kal 5:30 pm");
    expect(parseTimeValue("kal 5 baje nahi 6 baje")?.value).toBe("Kal 6 baje");
    expect(parseTimeValue("kal 5 baje am")?.canonical).toContain(":am");
  });

  it("handles custom garments, fit parts, homophones, negation, and non-seeded names/places", () => {
    const customMem = [
      { id: "garment" as const, label: "Garment", value: "Green lehenga", spokenHi: "Green lehenga", spokenEn: "Green lehenga", accepted: true },
      { id: "fit" as const, label: "Fit", value: "Shoulders fitted", spokenHi: "Shoulders fitted", spokenEn: "Shoulders fitted", accepted: true },
      { id: "colour" as const, label: "Colour", value: "Green", spokenHi: "Green", spokenEn: "Green", accepted: true },
      { id: "place" as const, label: "Place", value: "Sector 14, behind Park", spokenHi: "Sector 14, behind Park", spokenEn: "Sector 14, behind Park", accepted: true },
      { id: "person" as const, label: "Who comes", value: "Ramesh picks up", spokenHi: "Ramesh picks up", spokenEn: "Ramesh picks up", accepted: true },
      { id: "time" as const, label: "Time", value: "6 pm", spokenHi: "6 pm", spokenEn: "6 pm", accepted: true },
    ];
    const p1 = parseOrder("waste a little lose, saree nahi lehenga, peela hai na", customMem, { customerName: "Ananya", workerName: "Ramesh" });
    expect(p1.fit?.value).toBe("Shoulders fitted, Waist loose");
    expect(p1.garment?.value).toBe("Green lehenga");
    expect(p1.colour?.value).toBe("Yellow");
    expect(parseOrder("saree nahi kurta", customMem).garment?.value).toBe("kurta");

    const p2 = parseOrder("ramesh ko mat bhejna, suresh ko bhejo, behind Metro Pillar 42", customMem, { customerName: "Ananya", workerName: "Ramesh" });
    expect(p2.person?.value).toBe("Suresh comes, not Ramesh");
    expect(p2.place?.value).toBe("Behind Metro Pillar 42");

    const p3 = parseOrder("raju nahi salim, peela mandir ke paas", blouse.clauses);
    expect(p3.person?.value).toBe("Salim comes, not Raju");
    expect(p3.place?.value).toBe("Near the yellow temple");

    expect(detectAmbiguity("west delhi mein ghar hai")).toBeNull();
    expect(detectAmbiguity("the blouse is not bad")).toBeNull();
  });

  it("matches arbitrary saved jobs and speakers dynamically", () => {
    const jobs = [
      { id: "j1", title: "Wedding lehenga", clauses: [{ id: "garment" as const, label: "Garment", value: "Green lehenga", spokenHi: "", spokenEn: "", accepted: true }] },
      { id: "j2", title: "Office shirt", clauses: [{ id: "garment" as const, label: "Garment", value: "White shirt", spokenHi: "", spokenEn: "", accepted: true }] },
    ];
    expect(parseJobChoice("lehenga", jobs)).toBe("j1");
    expect(parseJobChoice("not lehenga, shirt", jobs)).toBe("j2");
    expect(parseSpeaker("not Ananya, Karthik", [{ owner: "o1", customerName: "Ananya" }, { owner: "o2", customerName: "Karthik" }])).toBe("o2");
  });
});


it("keeps fit measurements instead of reducing them to body-part labels", () => {
  expect(parseOrder("sleeves 9 inch", []).fit?.value).toBe("sleeves 9 inch");
  expect(parseOrder("length 2 inch kam", []).fit?.value).toBe("length 2 inch kam");
  expect(parseOrder("fit theek hai", []).fit).toBeUndefined();
  const fit = { ...mem("fit"), value: "Waist fitted, sleeves 9 inch" };
  expect(parseOrder("waist theek hai, sleeves 2 inch kam", [fit]).fit?.value).toBe("Waist fitted, sleeves 2 inch kam");
  expect(isSameClause(fit, parseOrder("sleeves 9 inch", [fit]).fit!)).toBe(true);
});

it("never turns a spoken refusal or negated time into a new person or time", () => {
  expect(parseOrder("no don't send it", blouse.clauses)).toEqual({});
  expect(parseOrder("not now", blouse.clauses)).toEqual({});
  for (const text of ["no, not today", "not tomorrow", "kal nahi", "not 5 pm", "no 5 pm", "no tomorrow", "nahi shaam", "not tomorrow evening", "no tomorrow at 5 pm", "not five o clock"]) {
    expect(parseTimeValue(text)).toBeNull();
  }
  expect(parseTimeValue("no, tomorrow evening")?.value).toBe("Kal shaam");
  expect(parseTimeValue("not today, tomorrow at 5 pm")?.value).toBe("Kal 5 pm");
  expect(parseOrder("not the saree", blouse.clauses).garment).toBeUndefined();
  expect(parseOrder("saree nahi", blouse.clauses).garment).toBeUndefined();
  expect(parseOrder("no Raju", blouse.clauses).person?.value).toBe("Raju nahi aayega");
  expect(parseOrder("Raju aur Salim dono nahi aayenge", blouse.clauses).person).toBeUndefined();
  expect(parseOrder("Raju bhi nahi aayega, Salim bhi nahi", blouse.clauses).person).toBeUndefined();
});

describe("review regressions", () => {
  it("does not treat a spoken clock as an address", () => {
    expect(parseOrder("at five o clock", []).place).toBeUndefined();
    expect(parseTimeValue("at five o clock")?.value).toBe("5 baje");
    expect(parseTimeValue("at paanch baje")?.value).toBe("5 baje");
    expect(parseOrder("at Metro Gate 2", []).place?.value).toBe("At Metro Gate 2");
  });

  it("keeps a refusal that precedes the first person", () => {
    expect(parseOrder("nahi Raju", blouse.clauses).person?.value).toBe("Raju nahi aayega");
    expect(parseOrder("Raju nahi Salim", blouse.clauses).person?.value).toBe("Salim comes, not Raju");
  });

  it("rejects a negated spoken clock and reads Devanagari hours", () => {
    expect(parseTimeValue("five o clock nahi")).toBeNull();
    expect(parseTimeValue("paanch baje")?.value).toBe("5 baje");
    expect(parseTimeValue("पाँच बजे")?.value).toBe("5 baje");
    expect(parseTimeValue("पांच बजे")?.value).toBe("5 baje");
    expect(parseTimeValue("five o clock")?.value).toBe("5 baje");
    expect(parseTimeValue("dedh baje nahi")).toBeNull();
  });

  it("parses morning and midnight 24-hour clocks", () => {
    expect(parseTimeValue("tomorrow 09:30")?.value).toBe("Kal 9:30 am");
    expect(parseTimeValue("tomorrow 00:30")?.value).toBe("Kal 12:30 am");
    expect(parseTimeValue("tomorrow 12:00")?.value).toBe("Kal 12 pm");
    expect(parseTimeValue("tomorrow 17:30")?.value).toBe("Kal 5:30 pm");
  });

  it("treats an explicit only as a change to the agreed people", () => {
    const both: Clause[] = blouse.clauses.map((clause) =>
      clause.id === "person"
        ? { ...clause, value: "Ramesh and Suresh", spokenHi: "Ramesh and Suresh", spokenEn: "Ramesh and Suresh" }
        : clause,
    );
    const person = both.find((c) => c.id === "person")!;
    const parsed = parseOrder("only Ramesh", both).person;
    expect(parsed?.value).toBe("Only Ramesh");
    expect(isSameClause(person, parsed!)).toBe(false);
    // A plain restatement of a subset still counts as the same agreement.
    expect(isSameClause(person, parseOrder("Ramesh aayega", both).person!)).toBe(true);
  });

  it("recognises an explicit refusal to send the order", () => {
    expect(isSendRefusal("don't send the order, wait until tomorrow")).toBe(true);
    expect(isSendRefusal("mat bhejo")).toBe(true);
    expect(isSendRefusal("bhejo mat")).toBe(true);
    expect(isSendRefusal("don't send Raju, send Salim", [mem("person")])).toBe(false);
    expect(isSendRefusal("Don't send the order; Salim will come tomorrow", [mem("person")])).toBe(true);
    expect(isSendRefusal("not 5 pm, 6 pm")).toBe(false);
    expect(isSendRefusal("theek hai")).toBe(false);
  });

  it("keeps a spoken clock that follows a refused numeric clock", () => {
    expect(parseTimeValue("5 baje nahi, six o'clock")?.value).toBe("6 baje");
    expect(parseTimeValue("at five o'clock")?.value).toBe("5 baje");
    expect(parseOrder("at five o'clock", []).place).toBeUndefined();
  });

  it("treats a leading Hindi colour refusal as a refusal and keeps a polite na", () => {
    expect(parseOrder("nahi peela", blouse.clauses).colour?.value).toBe("Not yellow");
    expect(parseOrder("peela hai na", blouse.clauses).colour?.value).toBe("Yellow");
  });

  it("keeps exclusivity when only names a group", () => {
    const three: Clause[] = blouse.clauses.map((clause) =>
      clause.id === "person"
        ? { ...clause, value: "Ramesh and Suresh and Salim", spokenHi: "Ramesh and Suresh and Salim", spokenEn: "Ramesh and Suresh and Salim" }
        : clause,
    );
    const person = three.find((clause) => clause.id === "person")!;
    const narrowed = parseOrder("only Ramesh and Suresh", three).person!;
    expect(narrowed.value).toBe("Only Ramesh and Suresh");
    expect(isSameClause(person, narrowed)).toBe(false);
    expect(isSameClause(person, parseOrder("Ramesh and Suresh", three).person!)).toBe(true);
  });

  it("chooses the garment targeted by mat bhejo and every named fit part", () => {
    expect(parseOrder("mat bhejo saree, kurta bhejo", blouse.clauses).garment?.value).toBe("kurta");
    expect(parseOrder("saree nahi kurta", blouse.clauses).garment?.value).toBe("kurta");
    const fit = { ...mem("fit"), value: "Waist fitted, Sleeves fitted, Neck fitted" };
    expect(parseOrder("waist and sleeves loose", [fit]).fit?.value).toBe("Waist loose, Sleeves loose, Neck fitted");
  });

  it("keeps a detailed temple address distinct from the landmark shorthand", () => {
    const saved = { ...mem("place"), value: "Near the temple on Oak Road" };
    const parsed = parseOrder("near the temple on Pine Road", [saved]).place!;
    expect(parsed.value).toBe("Near the temple on Pine Road");
    expect(isSameClause(saved, parsed)).toBe(false);
    expect(parseOrder("near the temple", [saved]).place?.value).toBe("Near the temple");
  });

  it("prefers a full job title or customer name over a shared word", () => {
    const jobs = [
      { id: "j1", title: "Wedding lehenga", clauses: [{ id: "garment" as const, label: "Garment", value: "Wedding lehenga", spokenHi: "", spokenEn: "", accepted: true }] },
      { id: "j2", title: "Wedding saree", clauses: [{ id: "garment" as const, label: "Garment", value: "Wedding saree", spokenHi: "", spokenEn: "", accepted: true }] },
    ];
    expect(parseJobChoice("the wedding lehenga", jobs)).toBe("j1");
    expect(parseJobChoice("wedding", jobs)).toBeNull();
    const speakers = [
      { owner: "o1", customerName: "Ananya Sharma" },
      { owner: "o2", customerName: "Ananya Iyer" },
    ];
    expect(parseSpeaker("Ananya Sharma", speakers)).toBe("o1");
    expect(parseSpeaker("Ananya", speakers)).toBeNull();
    const nested = [
      { id: "short", title: "Wedding lehenga", clauses: [{ id: "garment" as const, label: "Garment", value: "lehenga", spokenHi: "", spokenEn: "", accepted: true }] },
      { id: "long", title: "Wedding lehenga deluxe", clauses: [{ id: "garment" as const, label: "Garment", value: "lehenga", spokenHi: "", spokenEn: "", accepted: true }] },
    ];
    expect(parseJobChoice("the wedding lehenga deluxe", nested)).toBe("long");
    expect(parseJobChoice("the wedding lehenga", nested)).toBe("short");
  });

  it("keeps numbered streets, later spoken clocks, exclusions, and invalid bare clocks", () => {
    expect(parseOrder("at 123 Oak Road", []).place?.value).toBe("At 123 Oak Road");
    expect(parseOrder("at 5 pm", []).place).toBeUndefined();
    expect(parseTimeValue("five o'clock nahi, six o'clock")?.value).toBe("6 baje");
    expect(parseTimeValue("day after tomorrow nahi")).toBeNull();
    expect(parseTimeValue("tomorrow 25:00")).toBeNull();
    expect(parseTimeValue("tomorrow")?.value).toBe("Kal");
    expect(parseOrder("waist and sleeves loose", []).fit?.value).toBe("Waist loose, Sleeves loose");
    const three: Clause[] = blouse.clauses.map((clause) =>
      clause.id === "person"
        ? { ...clause, value: "Ramesh and Suresh and Salim", spokenHi: "", spokenEn: "" }
        : clause,
    );
    const person = three.find((clause) => clause.id === "person")!;
    const excluded = parseOrder("Ramesh comes, Suresh comes, not Salim", three).person!;
    expect(excluded.value).toBe("Ramesh and Suresh come, not Salim");
    expect(isSameClause(person, excluded)).toBe(false);
    expect(isSendRefusal("Don't send, Salim will come tomorrow", [mem("person")])).toBe(true);
  });

  it("binds colour negation, ignores garment names, and reads a Devanagari send object", () => {
    const green = blouse.clauses.map((clause) => clause.id === "colour" ? { ...clause, value: "Green" } : clause);
    expect(parseOrder("Red, not blue", green).colour?.value).toBe("Red");
    expect(parseOrder("laal nahi, peela", blouse.clauses).colour?.value).toBe("Yellow");
    expect(parseOrder("send jeans", blouse.clauses).person).toBeUndefined();
    expect(parseOrder("send jeans", blouse.clauses).garment?.value).toMatch(/jeans/i);
    expect(parseOrder("send Ramesh", blouse.clauses).person?.value).toMatch(/Ramesh/);
    expect(isSendRefusal("मत भेजो", [mem("person")])).toBe(true);
    expect(isSendRefusal("मत भेजो राजू, सलीम", [mem("person")])).toBe(false);
    expect(isSendRefusal("don't send my order")).toBe(true);
    expect(parseOrder("send cream gown", []).person).toBeUndefined();
    expect(parseOrder("Deliver at 5 pm tomorrow", []).place).toBeUndefined();
    expect(parseTimeValue("Tomorrow evening, not morning")?.value).toBe("Kal shaam");
    expect(parseTimeValue("shaam nahi, dopahar")?.value).toBe("Dopahar");
    expect(parseOrder("Shorten sleeves by 2 inches and make the waist loose", []).fit?.value).toBe("Shorten sleeves by 2 inches, Waist loose");
    expect(parseOrder("waist and sleeves loose", []).fit?.value).toBe("Waist loose, Sleeves loose");
    expect(parseSpeaker("Mummy nahi Priya", [{ owner: "mummy", customerName: "Mummy" }, { owner: "priya", customerName: "Priya" }])).toBe("priya");
  });

  it("keeps street types, refused clocks, split fits, and refused titles", () => {
    expect(parseOrder("12 Main Street", []).place?.value).toBe("12 Main Street");
    expect(parseOrder("12 Main Road", []).place?.value).toBe("12 Main Road");
    expect(parseOrder("at 123 Oak Road", []).place?.value).toBe("At 123 Oak Road");
    expect(parseTimeValue("5 baje nahi, deliver tomorrow")?.value).toBe("Kal");
    expect(parseTimeValue("tomorrow 25:00")).toBeNull();
    expect(parseTimeValue("5:90 pm")).toBeNull();
    expect(parseOrder("saree nahi, peela kurta bhejo", []).garment?.value).toMatch(/kurta/i);
    expect(parseOrder("not kurta", []).garment).toBeUndefined();
    expect(parseOrder("shoulders loose and sleeves tight", []).fit?.value).toBe("Shoulders loose, Sleeves fitted");
    expect(parseOrder("shoulders and sleeves loose", []).fit?.value).toBe("Shoulders loose, Sleeves loose");
    expect(parseOrder("Saleem will come", []).person?.value).toBe("Salim aayega");
    expect(isSendRefusal("Don't send anything until Friday")).toBe(true);
    expect(isSendRefusal("don't send Raju, send Salim")).toBe(false);
    const jobs = [
      { id: "school", title: "School kurta", clauses: [{ id: "garment" as const, label: "Garment", value: "School kurta", spokenHi: "", spokenEn: "", accepted: true }] },
      { id: "diwali", title: "Diwali blouse", clauses: [{ id: "garment" as const, label: "Garment", value: "Diwali blouse", spokenHi: "", spokenEn: "", accepted: true }] },
    ];
    expect(parseJobChoice("not school kurta", jobs)).toBeNull();
    expect(parseJobChoice("kurta", jobs)).toBe("school");
  });

  it("keeps a later clock, a named evening, and a measurement that only sounds like a time", () => {
    expect(parseTimeValue("5 pm, actually six o'clock")?.value).toBe("6 baje");
    expect(parseTimeValue("six o'clock, actually 5 pm")?.value).toBe("5 pm");
    expect(parseTimeValue("dhai baje")?.value).toBe("2:30 baje");
    expect(parseTimeValue("dedh baje")?.value).toBe("1:30 baje");
    expect(parseTimeValue("Sleeves dhai inch shorter")).toBeNull();
    expect(parseOrder("Sleeves dhai inch shorter", []).time).toBeUndefined();
    const evening = parseTimeValue("Tomorrow evening at 5:30");
    expect(evening?.value).toBe("Kal 5:30 pm shaam");
    expect(evening?.spokenEn).toContain("pm");
    expect(evening?.spokenEn).not.toContain("am");
    expect(parseTimeValue("kal shaam 5.30 baje")?.value).toBe("Kal 5:30 baje shaam");
    expect(parseTimeValue("kal 17:30")?.value).toBe("Kal 5:30 pm");
    expect(parseOrder("At 5 pm Monday", []).place).toBeUndefined();
    expect(parseTimeValue("At 5 pm Monday")?.value).toBe("Monday 5 pm");
    expect(parseOrder("at Metro Gate 2", []).place?.value).toBe("At Metro Gate 2");
  });

  it("keeps the latest instruction for one person and a refusal that follows yes", () => {
    expect(parseOrder("Not Raju; Raju will come", []).person?.value).toBe("Raju aayega");
    expect(parseOrder("Not Raju", []).person?.value).toBe("Raju nahi aayega");
    expect(parseOrder("Raju nahi Salim", []).person?.value).toBe("Salim comes, not Raju");
    const colour = blouse.clauses.find((clause) => clause.id === "colour")!;
    expect(applyCorrection(colour, "Haan, peela nahi", "hi")?.value).toBe("Not yellow");
    expect(applyCorrection(colour, "peela hi", "hi")?.value).toBe("Yellow");
    expect(isSendRefusal("Don't send yet")).toBe(true);
    expect(isSendRefusal("Don't send again")).toBe(true);
    expect(isSendRefusal("Don't send Ramesh")).toBe(false);
  });

  it("does not pick one saved order or speaker when another alias is also named", () => {
    const jobs = [
      { id: "school", title: "School kurta", clauses: [{ id: "garment" as const, label: "Garment", value: "School kurta", spokenHi: "", spokenEn: "", accepted: true }] },
      { id: "diwali", title: "Diwali blouse", clauses: [{ id: "garment" as const, label: "Garment", value: "Diwali blouse", spokenHi: "", spokenEn: "", accepted: true }] },
    ];
    expect(parseJobChoice("Diwali blouse or kurta", jobs)).toBeNull();
    expect(parseJobChoice("Diwali blouse", jobs)).toBe("diwali");
    expect(parseJobChoice("kurta", jobs)).toBe("school");
    const speakers = [
      { owner: "mummy", customerName: "Mummy" },
      { owner: "priya", customerName: "Priya" },
    ];
    expect(parseSpeaker("Priya or Maa", speakers)).toBeNull();
    expect(parseSpeaker("Maa", speakers)).toBe("mummy");
    expect(parseSpeaker("Mummy nahi Priya", speakers)).toBe("priya");
  });

  it("keeps measurements, later clocks, refusals, and a place after a clock", () => {
    expect(parseOrder("Make the waist and sleeves 2 inches looser", []).fit?.value).toBe("Waist 2 inches loose, Sleeves 2 inches loose");
    expect(parseOrder("waist and sleeves loose", []).fit?.value).toBe("Waist loose, Sleeves loose");
    expect(parseTimeValue("Sleeves saadhe paanch inch shorter")).toBeNull();
    expect(parseTimeValue("kal saadhe paanch baje")?.value).toBe("Kal 5:30 baje");
    expect(parseTimeValue("5 baje nahi six o'clock")?.value).toBe("6 baje");
    expect(parseTimeValue("not six o'clock")).toBeNull();
    expect(parseOrder("at 5 pm tomorrow near Metro Gate 2", []).place?.value).toBe("Near Metro Gate 2");
    expect(parseOrder("at 123 Oak Road", []).place?.value).toBe("At 123 Oak Road");
    expect(parseOrder("green lehenga, green hi", [{ ...mem("colour"), value: "Red" }]).colour?.value).toBe("Green");
    expect(parseOrder("green lehenga", [{ ...mem("colour"), value: "Red" }]).colour).toBeUndefined();
    expect(isSendRefusal("Send Raju. Don't send the order.")).toBe(true);
    expect(isSendRefusal("Don't send Raju, send Salim")).toBe(false);
    const saved = blouse.clauses.map((clause) =>
      clause.id === "person"
        ? { ...clause, value: "Ramesh and Priya come, not Salim", spokenHi: "", spokenEn: "" }
        : clause,
    );
    const only = parseOrder("Only Ramesh comes, not Salim", saved).person!;
    expect(only.value).toBe("Only Ramesh comes, not Salim");
    expect(isSameClause(saved.find((clause) => clause.id === "person")!, only)).toBe(false);
    expect(isSameClause(saved.find((clause) => clause.id === "person")!, parseOrder("Ramesh comes, not Salim", saved).person!)).toBe(true);
    const speakers = [
      { owner: "o1", customerName: "Ananya Sharma" },
      { owner: "o2", customerName: "Karthik" },
    ];
    expect(parseSpeaker("not Ananya Sharma", speakers)).toBeNull();
    expect(parseSpeaker("Ananya Sharma", speakers)).toBe("o1");
    expect(parseSpeaker("not Ananya Sharma, Karthik", speakers)).toBe("o2");
  });
});

it("retains person exclusions when restated and parses replacements", () => {
  const person = mem("person");
  const excluded = parseOrder("Raju nahi aayega", [person]).person!;
  // "Salim hi aayega" reads as exclusive ("only Salim"), but against an
  // agreement that already excludes Raju it restates the same people.
  const repeated = parseOrder("Salim hi aayega", [person]).person!;
  expect(repeated.value).toBe("Only Salim");
  expect(isSameClause(person, excluded)).toBe(true);
  expect(isSameClause(person, repeated)).toBe(true);
  expect(parseOrder("Salim ke bajaye Raju", [person]).person?.value).toBe("Raju comes, not Salim");
});
