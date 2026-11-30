# WAHI

A voice-first web app for updating repeat neighbourhood service orders (tailoring, tiffin, custom workflows) in Hindi, Hinglish, or English. Start from an agreed six-clause baseline, speak or type only what changed, hear short readback clauses, repair one detail inline or by voice, and confirm before syncing the call to the worker view.

## Start without keys

Requires Docker with its engine running. The first build downloads the CPU speech dependencies and the free multilingual `faster-whisper small` model (`WAHI_WHISPER_MODEL`, cached in the `speech-models` Docker volume). Wait for **Local speech: Ready** before speaking:

```sh
docker compose up --build
```

Open http://localhost:3000. No account, `.env`, API key, or paid service is required.

Alternatively, for frontend-only dev with Node 22.12+:

```sh
npm ci
npm run dev
```

Open the localhost address Vite prints. `npm run verify` runs TypeScript checks, unit tests, and the production build.

## Try it

1. **Workspace (`/`):**
   - The workspace starts empty. Create a six-clause order (`Customer`, `Worker`, `Job`, `Garment`, `Fit`, `Colour`, `Place`, `Time`, `Person`) and click **Save agreement**.
   - Tap **बोल**, or type the change, for example `"peela hi, kal 5 pm"`.
   - Edit any detail inline (`Edit`), then confirm (`"theek hai"`, `"yes send it"`, or **Confirm & send**).
   - Choose **Start sharing** for the selected order, then open the worker link. The worker can accept that version or propose one change. The customer must approve a counterproposal before it becomes the saved agreement.

## Dependencies, costs and limits

- **Local CPU speech:** `faster-whisper small` runs on the host through the `speech` container. The browser sends a WebM, Ogg or MP4 recording to `/api/transcribe` for in-memory processing. The server also accepts WAV. Uploads are bounded to `8 MiB` and `60` decoded seconds, with a `30s` client transcription deadline. Choose Auto for language detection on the first recording. Review the transcript and order details before confirming.
- **Readback TTS:** Prefers matching browser OS voices (`hi-*` / `en-*`) and falls back to bounded in-memory `espeak-ng` WAV synthesis via `/api/speak`. If playback is unavailable, the order stays on screen and **Silent visual readback** continues the review. Nothing is sent until you confirm.
- **Deterministic parser:** Extracts garments, colours, fits, spoken/24h/Devanagari times, negations (`"X nahi Y"`), custom places, speaker/job selection, and confirmations (`"theek hai na"`, `"yes send it"`) rather than calling an external LLM. Unclear answers ask rather than guessing.
- **Cross-browser room sync:** WAHI shares one selected order in a room with a generated access link. The relay checks each update against the current server revision. A refresh reconnects the active share. The link grants read and update access until expiration. Room data is held in memory and expires after 24 hours without a successful write, or on a backend restart. Reading a room does not extend that time.
- **Worker browser call:** Simulated web call UI with browser audio; does not place real PSTN telephone calls or reach keypad handsets.
- **Experimental voice profile:** Compares microphone spectral characteristics locally; not security authentication.

## Verification & deliverables

- Run `npm run verify` for the frontend suite and production build, and `docker compose exec -T speech python -m unittest backend.test_app -v` for backend checks.
- Browserbase exercised the typed order journey on separate 390 px customer and worker browser contexts. Earlier generated audio exercised the recorder and transcription endpoint and exposed recognition errors. Human microphone recognition, audible readback, and acoustic interruption remain open.
- See [VERIFICATION.md](docs/VERIFICATION.md), [ACCEPTANCE.md](docs/ACCEPTANCE.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md), [SUBMISSION.md](docs/SUBMISSION.md), and [deliverables/WAHI_Pitch_Deck.pdf](deliverables/WAHI_Pitch_Deck.pdf) (`npm run deck`).
