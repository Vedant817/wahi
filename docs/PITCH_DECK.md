# WAHI — Hackathon Pitch Deck Copy (7 Slides)

> **Export target:** Text-readable PDF via `npm run deck` (`deliverables/WAHI_Pitch_Deck.pdf`, max 30 pages / 10 MB, [docs/SUBMISSION.md](SUBMISSION.md)).
> **Guardrail:** Claims reflect the implemented prototype and recruitment targets only; no measured accuracy, pilot results, or real telephony claims are included.

---

## Slide 1 — Title & Core Idea

**Headline:** WAHI — Say Only What Changed
**Subhead:** `वही · कह दो। याद रहेगा।`
**Body Copy:**
- A free, zero-key voice-first web app for repeat neighbourhood orders in **Hindi, Hinglish, or English**.
- Start from an agreed six-clause baseline (`Item`, `Fit`, `Colour`, `Place`, `Time`, `Who comes`). Speak or type only what changed, verify short clauses, edit inline or interrupt to repair, and confirm before syncing the call to the worker.
- Runs locally with `docker compose up --build` on `http://localhost:3000` with cross-browser room links.

---

## Slide 2 — Problem & Users

**Headline:** Repeat Orders Drift Across Calls, Voice Notes & Shared Phones
**Body Copy:**
- Customers and families juggle repeat tailoring or tiffin adjustments across noisy calls, voice notes, and shared phones without wanting to refill a form every time.
- Busy tailors and local workers handle multiple active jobs while working; one missed measurement, landmark, or pickup-time change causes costly rework.
- Core goal: preserve one shared, diffed baseline without new-order data entry.

---

## Slide 3 — Product & Workspace

**Headline:** One Order. Six Live Clauses.
**Body Copy:**
- **Workspace (`/`):** Create the customer, worker, and six details yourself. Edit any clause inline. The workspace starts with no saved orders.
- **Deterministic Multilingual Parser:** Handles Hindi/Hinglish/English negations (`"peela nahi"` / `"Ramesh ko mat bhejna"`), spoken/24h/Devanagari times, fits, custom places, and confirmations (`"theek hai na"`, `"yes send it"`), asking instead of guessing on ambiguities.
- **Cross-Browser Worker Sync:** Share only the selected order. The worker reviews six details and accepts that version or proposes a correction. WAHI saves corrected terms after the customer approves them.

---

## Slide 4 — Built for Real Browser & Handset Limits

**Headline:** Voice First, Never Voice-Locked
**Body Copy:**
- **Typed Fallback & Inline Edits:** Both customer and worker phones expose non-blocking typed inputs so noisy shops or mic refusals never stall an order.
- **Queue Resilience:** Temporary disconnects hold confirmed orders locally with automatic online flush and explicit `Send now` recovery.
- **No invented orders:** Speech and typing change only the saved order the customer selected. Unclear speech asks again instead of guessing.

---

## Slide 5 — Initial Market Hypothesis & Pilot Targets

**Headline:** Start With One Neighbourhood
**Body Copy:**
- **Recruitment Targets (Hypotheses, Zero Pilot Results Yet):** 10 neighbourhood tailors and 100 repeat-customer households in Bengaluru.
- **Discovery Plan:** Demonstrate repeat alteration orders, observe detail drift and worker interruption cost before optimizing targets.
- **Hypotheses to Measure:** 60% of repeat bookings start from memory; 80% settle in one worker interaction; `<10%` abandon readback.

---

## Slide 6 — Dependencies, Costs & Scaling Risks

**Headline:** Zero API Keys Today; Clear Rollout Economics Next
**Body Copy:**
- **Open-Source Stack ($0 Keys):** React, Vite, TypeScript, browser `MediaRecorder`, CPU `faster-whisper small`, `espeak-ng` readback, and temporary room sync.
- **Audio Privacy & Graceful Fallback:** Uploaded audio stays bounded in memory and is never stored; missing voices/blocked autoplay degrade smoothly to visual prompts.
- **Production Requirements:** Authenticated persistence, consent management, regional noise/accent ASR evaluation, and telecom/TTS unit-cost modelling if integrating PSTN telephony.

---

## Slide 7 — Validation & Next Milestone

**Headline:** What we exercised in the prototype
**Body Copy:**
- **Engineering Checks:** Frontend and backend regression suites, TypeScript, Vite production build, Docker Compose health, and production dependency audit. See [verification data](../deliverables/verification.json).
- **Browser Check:** Browserbase exercised the typed customer-to-worker journey at 390 px, including private order isolation, confirmation, a counterproposal, and the accepted receipt. Generated speech exercised audio transport and exposed recognition errors.
- **Remaining Gates:** Human live microphone speech & listening check, repository push + hosted CI, YouTube demo upload (`<= 3 min`), and portal submission.
