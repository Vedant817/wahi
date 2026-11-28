# Architecture and operating boundaries

React renders the stage, customer and worker views. `useWahi` constructs/disposes an engine in an effect. `WahiEngine` owns the conversation state machine, run cancellation token, current draft, readback coverage and simulated call. `parse.ts` provides deterministic extraction/correction and strict confirmation rather than a general model.

## Data and events

A job has an owner, six typed clauses, language and delivery status. Draft changes remain separate until explicit confirmation. Same-origin localStorage persists synthetic memories; BroadcastChannel and storage events synchronize windows. Monotonic update timestamps order sequential changes. This transport does not provide a distributed lock, cross-device sync or concurrent-write merge: use one customer and one worker writer per job. Invalid persisted shapes fall back safely. Local sound features are not copied from another window.

## Audio lifecycle

`listen.ts` wraps browser recognition, bounded timeouts, abort and explicit scripted mode. `speech.ts` selects only matching language voices and reports missing/error/timeout playback. `mic.ts` handles local energy, silence and experimental voice features. Cancellation invalidates the current run, aborts recognition, stops speech and releases media tracks, including permission requests resolving after reset. Browser recognition can send audio to its provider.

## Trust boundaries

A local Python speech backend runs beside nginx; no secret API, public relay or real telephony is used. The origin stores synthetic order text and a local experimental voice profile. Authentication, encryption at rest, consent management, private transport and real call economics are required before real personal data or physical-phone delivery. Local storage is not a production record of consent.

## Build and operations

Node 22.12+ LTS, locked npm dependencies, Vitest 5, TypeScript and Vite build. Docker multi-stage build serves static assets via nginx on host port 3000; health checks probe the actual main screen. CI definition repeats check/test/build/audit/deck and Compose startup. Hosted CI evidence is separate from local passing checks. The PDF is regenerated using `npm run deck`; the app does not import the PDF generator.


## Brave local speech repair

`local-speech.ts` checks `/api/speech-status` and records via MediaRecorder when the model is available. It uploads the real recording to `/api/transcribe`; no scripted text is inserted. Whisper tiny runs on CPU with a cached model. Audio is bounded to 8 MiB / 60 seconds and kept in memory only. A 30-second client deadline prevents an indefinitely processing button. `/api/speak` returns a bounded in-memory espeak-ng WAV when the device has no matching voice. Browser ASR API exposure is not proof its service works; Brave was reproduced returning network immediately. See BRAVE_FIX.md for evidence and human-verification limits.
