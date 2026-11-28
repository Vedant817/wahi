# WAHI — Hackathon Pitch Deck Copy (7 Slides)

> **Export target:** Text-readable PDF, max 30 pages / 10 MB ([docs/SUBMISSION.md](SUBMISSION.md)).  
> **Guardrail:** All claims reflect the implemented prototype and recruitment targets only; no measured accuracy, pilot results, or real telephony claims are included.

---

## Slide 1 — Title & Core Idea

**Headline:** WAHI — Say Only What Changed  
**Subhead:** `वही · कह दो। याद रहेगा।`  
**Body Copy:**
- A voice-first prototype for updating repeat neighbourhood tailoring orders in **Hindi, Hinglish, or English**.
- Start from the last agreed 6-clause order memory. Speak only what changed, hear short readback clauses, interrupt one detail to repair it, and explicitly confirm before calling the tailor.
- Runs completely key-free in the browser (`docker compose up --build` on `localhost:3000`).

**Visual Cue:** Full stage screenshot showing `Priya’s side` (`बोल` button), `One agreed version` (6 clauses), and `Salim’s side` (`NO CALL RIGHT NOW`).  
**Speaker Notes:** "Most local service orders aren't brand new—they're repeats with one or two tweaks. WAHI lets a customer say 'same blouse, just waist loose and tomorrow evening' instead of filling a form or repeating everything from scratch."

---

## Slide 2 — Problem & Users

**Headline:** Repeat Orders Drift Across Calls, Voice Notes & Shared Phones  
**Users:**
- **Priya (Repeat Customer):** Shares one household phone with her mother (`Mummy`). Wants to adjust fit, colour, or pickup time on an existing blouse order without re-explaining her measurements or landmark.
- **Salim (Neighbourhood Tailor):** Hands busy cutting and stitching; juggles multiple jobs and couriers (`Salim` vs `Raju`). Needs one concise, agreed version—not long WhatsApp voice notes or missed calls.

**The Problem:**
- Re-entering a form every time creates friction; unstructured voice notes drop one detail (e.g., `"peela nahi"` vs `"peela hi"`, `"behind the peepal"`, or `"5 pm"` vs `"tomorrow evening"`).
- On a shared family phone, another household member's request can overwrite the primary user's measurements.

**Visual Cue:** Side-by-side persona cards (`प्रिया · Diwali blouse` vs `मम्मी · School kurta` vs `सलीम · Tailor`).  
**Speaker Notes:** "Priya and Salim already know each other's baseline. What breaks is preserving the exact delta—fit, colour, landmark, pickup time, and who is coming—especially when a family shares one phone."

---

## Slide 3 — Solution & Working Prototype

**Headline:** Memory-First Voice Diff, Clause Barge-In & Explicit Consent  
**Body Copy:**
- **6-Clause Agreed Memory:** Tracks `Garment`, `Fit`, `Colour`, `Place`, `Time`, and `Who comes`. Unchanged details stay `From memory`; only edits mark `Changed`.
- **Bounded Multilingual Parser:** Deterministic Hindi, Hinglish, and English parser handles negations (`"peela nahi"`), affirmations (`"peela hi"`), phonetic ambiguities (`"bed"` -> red/maroon; `"west"` -> waist), and clock/time expressions.
- **Clause-Level Barge-In Repair:** Interrupt mid-readback (by speaking or tapping `रोको`) to fix only the active clause (e.g., `Colour`), then resume readback from the next clause.
- **Explicit Confirmation Gate:** Nothing sends until the customer says `"theek hai"` / `"haan"` or taps `भेज दो`. Salim's browser call lets the tailor accept (`हाँ`) or adjust one detail (`दोपहर / shaam nahi`).

**Visual Cue:** Annotated screenshot of `wait, yellow this time` scenario mid-repair (`Colour` highlighted in `One agreed version` while `Fit` stays `Waist thoda loose`).  
**Speaker Notes:** "Instead of an open-ended chatbot, WAHI uses a deterministic 6-clause state machine. If the colour is wrong during readback, you interrupt just that clause—your waist alteration stays untouched—and nothing goes to Salim until you say 'theek hai'."

---

## Slide 4 — Shared Handsets, Ambiguity & Signal-Loss Walkthroughs

**Headline:** Designed for Real Household & Street Constraints (Simulated Scenarios)  
**Body Copy:**
- **Shared-Phone Isolation (`Mummy’s turn`):** Experimental on-device voice profile + `Different voice (simulated)` prompts `"प्रिया की बात, या घर के किसी और की?"` and switches to Mummy's `School kurta` without touching Priya's blouse measurements.
- **Clarify Before Guessing (`Red or maroon?` / `Which job?`):** Asks targeted single-turn questions when speech sounds ambiguous or multiple jobs are open.
- **Simulated Network Resilience (`Signal lost` -> `Restore signal`):** Holds confirmed orders in a local queue (`सिग्नल का इंतज़ार`) until connectivity returns, then rings Salim's browser call.
- *Disclosure:* Scenario buttons, worker calls, voice-switch toggles, and offline queuing are labelled prototype walkthroughs/simulations—not live PSTN calls or offline STT proof.

**Visual Cue:** Three compact UI crops: `Mummy` (`मम्मी`) header switch, `Waiting for signal` card + `Restore signal` button, and `Salim's side` `INCOMING · WAHI`.  
**Speaker Notes:** "We also prototyped and labelled the tricky edge cases: Mummy using Priya's phone without corrupting Priya's measurements, clarifying misheard words before guessing, and holding a confirmed order in a queue when signal drops."

---

## Slide 5 — Initial Market Hypothesis & Pilot Targets

**Headline:** Hyper-Local Starting Wedge: One Neighbourhood, 10 Tailors, 100 Households  
**Body Copy:**
- **Initial Recruitment Targets (Not Measured Demand):**
  - **10 neighbourhood tailors** and **100 repeat-customer households** in one Bengaluru neighbourhood.
  - Validate repeat-booking workflow on blouse/kurta alterations before expanding to other neighbourhood services (laundry, tiffin, repairs).
- **Pre-Pilot Hypotheses to Measure (Zero Pilot Data Yet):**
  - **60%** of repeat bookings start from stored order memory rather than fresh entry.
  - **80%** of worker-side confirmations settle in a single call pass.
  - **<10%** abandoned readbacks during clause verification.
- **Qualitative Discovery:** Interview tailors on call-interruption cost while working and willingness to accept structured voice-assistant calls.

**Visual Cue:** Clean funnel diagram: `1 Neighbourhood -> 10 Tailors / 100 Households -> Observe Baseline Errors -> Test 3 Pilot Hypotheses`.  
**Speaker Notes:** "These numbers—10 tailors, 100 households—are recruitment targets for our first field test, not claimed demand. Before optimising targets, we will observe baseline detail errors and ask tailors whether a structured voice call saves time or interrupts work."

---

## Slide 6 — Dependencies, Cost Structure & Availability Risks

**Headline:** Zero-Key Open-Source Stack Today; Clear Economics & Risks Before Production  
**Body Copy:**
- **Current Prototype Dependencies ($0 / Zero Secret Keys):**
  - **Open-source stack:** React 19, Vite 6, TypeScript, and bundled `@fontsource` Devanagari/Latin fonts (no font CDN).
  - **Browser Web Speech APIs (`SpeechRecognition` & `speechSynthesis`) + Web Audio API:** Zero API keys or metered provider accounts configured.
- **Availability, Accuracy & Privacy Limits:**
  - Speech availability, Hindi voice quality, and accent accuracy depend on the browser/OS (Chrome + Hindi device voice). Browser recognition may transmit audio to the browser vendor and require internet.
  - Experimental spectral voice matching is **not** authentication.
  - `localStorage` is for synthetic demo data only; no external relay exists; personal data requires authenticated private storage/transport.
- **Production Cost Driver:** Real PSTN/IVR telephony (to reach keypad phones) is not implemented and would introduce per-minute telecom and ASR/TTS provider costs.

**Visual Cue:** Two-column comparison table: `Current Prototype ($0, Browser-Native, Simulated Call)` vs `Production Path (Private Sync, Auth, PSTN Telephony Cost)`.  
**Speaker Notes:** "Today WAHI runs with zero keys and zero paid APIs via Docker or Vite. To deploy with real customers and keypad phones, we must budget for PSTN telephony, reliable Hindi/regional ASR, and authenticated private data storage."

---

## Slide 7 — Verification and next milestone

Automated parser, conversation, listener, mic, speech and storage checks pass locally; Docker Compose starts a healthy app without keys. See VERIFICATION.md for current exact evidence. Human live recognition, Hindi listening and acoustic barge-in remain pending. The shared T3 browser exposes Indian English voices but no Hindi voice. Continue with target-device live checks, an honestly labelled demo under three minutes, repository review and consented pilot recruitment before production telephony.

The reproducible PDF rendering is generated by `npm run deck` at `deliverables/WAHI_Pitch_Deck.pdf`. It contains seven text-readable slides and describes targets as hypotheses. Public repository publication, YouTube upload and portal submission are distinct remaining actions.


Integration update: the exported PDF now describes local CPU faster-whisper tiny transcription and espeak-ng readback, introduced to support Brave without its browser recognition service. See BRAVE_FIX.md. The source pitch copy above predates this backend addition; use the generated PDF for current dependency claims.
