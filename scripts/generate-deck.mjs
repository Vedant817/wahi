import PDFDocument from "pdfkit";
import { createWriteStream, mkdirSync } from "node:fs";
import { finished } from "node:stream/promises";

// Concise English rendering of docs/PITCH_DECK.md. All market figures are hypotheses.
const slides = [
  ["Say only what changed.", "WAHI", [
    "A voice-first prototype for repeat neighbourhood tailoring orders.",
    "Start with the last agreed job. Speak a change in Hindi, Hinglish or English. Hear every detail. Repair one clause. Confirm before delivery.",
    "One core flow, built without API keys or paid service accounts. Worker delivery is a browser call simulation.",
  ]],
  ["The agreement lives in two memories.", "Problem and users", [
    "Priya shares a handset with her mother. She wants the Diwali blouse again, with a looser waist and a different pickup time.",
    "Salim is busy cutting and stitching. A detail can drift across calls, voice notes and several open jobs.",
    "The problem: preserve the agreed version without asking either person to fill out a new order form.",
  ]],
  ["One order. Six spoken details.", "Product", [
    "Remember garment, fit, colour, place, time and who comes. Parse only a bounded tailoring vocabulary.",
    "Read each detail back. An interruption reopens only that clause. Unclear job, speaker or colour answers pause rather than choose for the customer.",
    "Explicit confirmation gates delivery. The worker hears accepted clauses, accepts or corrects one detail in the simulated call.",
  ]],
  ["A shared phone should not mix two jobs.", "Prototype boundaries", [
    "Separate blouse and kurta memories. Different voice is an explicit demo control; experimental audio comparison is not authentication.",
    "Ask when two jobs are open. Clarify misheard colour or waist. Queue a confirmed order during signal-loss simulation.",
    "Scenario buttons use scripted transcripts. No real telephone call is placed. Offline live speech recognition is not guaranteed.",
  ]],
  ["Start with one neighbourhood.", "Market and launch hypothesis", [
    "Recruit ten tailors and 100 repeat-customer households in Bengaluru. These are recruitment targets, not measured demand or a market-size claim.",
    "Visit tailors, demonstrate an alteration order and observe consented repeat bookings. Measure baseline detail errors and worker interruption cost.",
    "Pilot hypotheses: 60% of repeat bookings start from memory; 80% settle in one worker interaction; fewer than 10% abandon readback. No pilot results exist yet.",
  ]],
  ["No keys today. Real costs to validate next.", "Dependencies and risks", [
    "React, TypeScript, Vite, browser recording, local Whisper tiny transcription, espeak-ng readback and local browser storage. Docker Compose starts the main screen without secrets.",
    "The free speech model downloads once, then transcribes on CPU in the local Docker service. Audio is not retained. Accuracy varies; local fallback voices are robotic. Native browser recognition, when used, may process audio at its provider.",
    "Production needs consent, private authenticated data transport and reliable speech. Real keypad-phone delivery would introduce telecom and speech-provider costs. No external public relay is enabled.",
  ]],
  ["Prove the conversation before scaling.", "Validation and next milestone", [
    "Automated checks cover parser semantics, confirmation boundaries, corrections, speaker/job isolation and offline queue behaviour. These checks do not measure live speech accuracy.",
    "The guided browser checklist lets a human verify microphone input, audible readback, interruption and worker correction. Exported results are explicitly self-reported.",
    "Next: complete target-device voice checks, record an honest demo under three minutes, review public repository packaging, then test consented bookings before any real telephony pilot.",
  ]],
];

mkdirSync("deliverables", { recursive: true });
const output = createWriteStream("deliverables/WAHI_Pitch_Deck.pdf");
const doc = new PDFDocument({ autoFirstPage: false, size: [960, 540], margin: 0, info: { Title: "WAHI — Say only what changed", Author: "WAHI", Subject: "Prototype pitch; market and pilot targets are hypotheses" } });
doc.pipe(output);
for (const [index, [title, category, paragraphs]] of slides.entries()) {
  doc.addPage();
  doc.rect(0, 0, 960, 540).fill("#211e2c");
  doc.rect(52, 49, 40, 4).fill("#efb85c");
  doc.fillColor("#c7b9d1").font("Helvetica").fontSize(13).text(category, 108, 42);
  doc.fillColor("#f6efe2").font("Helvetica-Bold").fontSize(35).text(title, 52, 90, { width: 840 });
  let y = 186;
  for (const paragraph of paragraphs) {
    doc.fillColor("#ded3e7").font("Helvetica").fontSize(18).text(paragraph, 52, y, { width: 840, lineGap: 5 });
    y += doc.heightOfString(paragraph, { width: 840, lineGap: 5 }) + 23;
  }
  if (y > 495) throw new Error(`Slide ${index + 1} overflows: ${y}`);
  doc.strokeColor("#584b64").moveTo(52, 492).lineTo(908, 492).stroke();
  doc.fillColor("#c7b9d1").fontSize(11).text("WAHI / Working prototype / Simulated worker call", 52, 507);
  doc.text(`${index + 1} / ${slides.length}`, 850, 507, { width: 58, align: "right" });
}
doc.end();
await finished(output);
console.log(`Generated deliverables/WAHI_Pitch_Deck.pdf (${slides.length} slides)`);
