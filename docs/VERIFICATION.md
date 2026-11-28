# Latest speech repair integration

The browser-only baseline below was superseded by the Brave repair: 65 frontend tests across seven files and 12 backend tests pass. Docker now includes a local CPU Whisper transcription service and espeak-ng readback. Browserbase remote synthetic microphone upload and displayed transcript passed; user live microphone verification is still pending after a reported stall. No Hindi OS voice is exposed, but local synthesized Hindi is available. See [BRAVE_FIX.md](BRAVE_FIX.md) and refreshed deliverables/verification.json for current evidence. The historical silent walkthrough records the earlier UI; it is not a recording of this new speech backend.

# Earlier browser-only verification — 28 November 2026

## Integrated local checks

- 59 tests pass across six files: parser, engine, listener, microphone, speech and store. Audio mocks and fake timers do not establish live speech recognition or audible speech.
- TypeScript and production build pass. `npm audit` reports zero findings, including development dependencies. Vitest was upgraded to 5.1.2 and unused QR packages removed.
- `docker compose up --build -d --wait` succeeds without .env or keys; the nginx container is healthy and serves WAHI on port 3000.
- Independent product review, parser QA, staff engine repair and final read-only review completed. The final review's repeat-order rendering and change-marker defects were repaired with an added repeat regression.
- A CI definition repeats verification, audit, deck generation and Docker startup when published. Hosted CI has not run for these local changes.

## Browser observations

The container app rendered in the T3 browser. A labelled scripted silent scenario repaired colour to Yellow and rang the simulated call. A worker correction changed time to Dopahar; final accepted state was observed separately after recording. An offline scenario stayed queued without ringing. Restore signal updated a separate same-origin worker window to incoming. Declining changed status to open and displayed not accepted. At a 390px viewport there was no horizontal overflow.

The user verification tab remains at localhost:5174 with Verify with me. Microphone and speech-recognition APIs exist in this secure browser. Only English/Indian English local voices were exposed; no Hindi voice was exposed. API presence does not prove working live speech. Human microphone input, listening, acoustic barge-in and accent/noise accuracy remain unverified.

## Artifacts

`deliverables/WAHI_Pitch_Deck.pdf`: seven pages, 9,779 bytes, text extracted on every page with PDFium; first slide visually inspected. The generator checks slide text overflow. Market and pilot figures are hypotheses.

`deliverables/WAHI_SCRIPTED_SILENT_Walkthrough.mp4`: 86.93 seconds, 1440x1100 H.264, 2,152,367 bytes, no audio stream. Re-encoded at 30 fps after the T3 source recording produced non-monotonic timestamps; normalized file fully decodes without errors. This is a scripted visual draft, not live voice evidence or a YouTube publication. The recording ends around worker correction; final acceptance was observed afterwards.

`deliverables/verification.json` contains source/artifact SHA-256 hashes and status. Raw test and audit outputs are in ignored `artifacts/`. Human panel exports are explicitly self-reported and generated only on user request.

## Remaining external acceptance

Human live voice and listening checks, Hindi voice availability, public source publication, hosted CI, YouTube upload and explicit portal submission remain open. No physical two-phone synchronization, genuine voice identity verification, real PSTN call or measured pilot outcome is implemented or claimed.
