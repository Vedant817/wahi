# Architecture and operating boundaries

React renders the workspace (`MemoryPanel`), customer phone (`CustomerPhone`), worker phone (`WorkerPhone`), and the agreed-clause viewer. `useWahi` binds the lifecycle of `WahiEngine`, which orchestrates the conversation state machine, run cancellation tokens, readback coverage, typed fallback, queue flush, and optional room sync. `parse.ts` performs deterministic bilingual Hindi/Hinglish/English extraction rather than calling any external LLM.

## Data, persistence and room sync

- Each `Job` holds participants, six clauses, language and status. A pending request retains the repeat baseline so decline or withdrawal can restore it. A worker change is stored as a proposal until the customer accepts it.
- `store.ts` validates persisted state against strict structural checks, emits `storageWarning` if browser storage fails, synchronizes same-origin tabs via `BroadcastChannel`/`storage`, and reconciles updates monotonically via `updatedAt`. Empty workspaces can bootstrap cleanly from an existing server room.
- Optional room sync (`GET/PUT /api/rooms/{room}`) shares one selected order through a randomly generated 128-bit link. Server memory is bounded to 200 rooms and 128 KiB per room. The server atomically compares the expected room revision before each write and returns the current snapshot on a conflict. The relay strips voice profiles. Anyone holding the link can read and update that room. Rooms expire after 24 hours without a write or on backend restart.

## Audio & speech pipeline

- `local-speech.ts` checks `/api/speech-status` and records WebM, Ogg or MP4 with `MediaRecorder`. It uploads in-memory audio to `/api/transcribe` with one retry on `429` and a 30-second deadline. Auto language detection applies to the first utterance.
- `backend/app.py` bounds uploads to 8 MiB and up to 60 seconds of decoded audio, uses PyAV to decode, and serves CPU inference through `faster-whisper small`. It returns `text`, `language`, and `detectedLanguage`.
- `speech.ts` prefers matching browser `speechSynthesis` voices (`hi-*`/`en-*`) and otherwise requests bounded in-memory `espeak-ng` WAV audio from `/api/speak` (`tts_slot` waits up to `1.5s`, retries `429` once). If playback fails, the review continues on screen. The user can also choose **Silent visual readback**.
- Cancellation invalidates `runId`, aborts fetches/recognition, stops speech playback, and releases media tracks cleanly.

## Build and operations

- Node 22.12+ LTS, locked npm dependencies, Vitest 5, TypeScript 5.8, and Vite 6.
- Multi-stage Docker Compose serves the built SPA via `nginx` on port `3000` proxying `/api/*` to the FastAPI speech service on port `8000` (with cached `speech-models` volume).
- `npm run deck` regenerates `deliverables/WAHI_Pitch_Deck.pdf` via PDFKit without modifying application runtime bundles.
