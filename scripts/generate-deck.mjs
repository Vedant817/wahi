import PDFDocument from "pdfkit";
import { createWriteStream, mkdirSync } from "node:fs";
import { finished } from "node:stream/promises";

// Concise English rendering of docs/PITCH_DECK.md. All market and pilot targets are hypotheses.
const slides = [
  ["Say only what changed.", "WAHI", [
    "A free, zero-key voice-first web app for repeat neighbourhood orders in Hindi, Hinglish, or English.",
    "Start from an agreed six-clause baseline. Speak or type only what changed, verify short clauses, edit inline or interrupt to repair, and confirm before syncing the call to the worker.",
    "Runs key-free with Docker Compose on localhost:3000; cross-browser room links work alongside a simulated worker call.",
  ]],
  ["The agreement lives in two memories.", "Problem and users", [
    "Customers and families juggle repeat tailoring or tiffin instructions across noisy calls, voice notes, and shared handsets without wanting to refill a form every time.",
    "Busy tailors and local workers handle multiple active jobs while working; one missed measurement, landmark, or pickup-time change causes costly rework.",
    "The problem: keep one shared, diffed baseline without forcing new-order data entry.",
  ]],
  ["One order. Six live clauses.", "Product", [
    "Stores Item, Fit/Spec, Colour/Variant, Place, Time, and Who comes. The customer creates every saved order. The workspace starts empty.",
    "Parses bilingual negations, spoken/24h times, custom addresses, and fit edits deterministically; asks when job, owner, or colour is ambiguous rather than guessing.",
    "Share only the selected order. The worker sees all six details and can accept the version or propose a change. A counterproposal needs customer approval.",
  ]],
  ["Built for real browser & handset limits.", "Prototype boundaries", [
    "Typed fallback on both customer and worker phones ensures noisy environments or mic refusals never block completion; inline clause edits preserve exact addresses.",
    "Pending writes retry when the room returns. Customers can withdraw an unanswered request, and the relay rejects updates to obsolete versions.",
    "A change applies only to the selected saved order. Unclear speech asks again instead of filling in a sample.",
  ]],
  ["Start with one neighbourhood.", "Market and launch hypothesis", [
    "Recruit 10 tailors and 100 repeat-customer households in Bengaluru. These are recruitment targets, not measured demand or a market-size claim.",
    "Visit tailors, demonstrate alteration and repeat orders, and observe consented repeat bookings to measure baseline detail errors and worker interruption cost.",
    "Pilot hypotheses: 60% of repeat bookings start from memory; 80% settle in one worker pass; fewer than 10% abandon readback. No pilot results exist yet.",
  ]],
  ["Zero API keys today. Clear scaling costs.", "Dependencies and risks", [
    "React, TypeScript, browser MediaRecorder, CPU faster-whisper small speech recognition, espeak-ng readback, and temporary one-order room sharing.",
    "The free Whisper small model downloads once into Docker volume storage and transcribes audio in memory with zero retention or external keys.",
    "Production rollout requires authenticated storage, consent records, stronger regional/noise ASR benchmarks, and telecom/TTS cost modelling if adding real PSTN calls.",
  ]],
  ["What we tested.", "Validation and next milestone", [
    "Local frontend and backend regression suites, TypeScript, Vite build, Docker Compose health, and production dependency audit.",
    "Browserbase exercised the typed customer-to-worker journey at 390 px. Synthetic speech exercised browser recording and local transcription. Human speech accuracy and listening quality remain open.",
    "Open gates before portal submission: human live microphone speech & listening checks, hosted CI execution, repository publication, and a <=3-min uploaded YouTube demo.",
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
  doc.fillColor("#c7b9d1").fontSize(11).text("WAHI / Working prototype / Zero-key local speech & room sync", 52, 507);
  doc.text(`${index + 1} / ${slides.length}`, 850, 507, { width: 58, align: "right" });
}
doc.end();
await finished(output);
console.log(`Generated deliverables/WAHI_Pitch_Deck.pdf (${slides.length} slides)`);
