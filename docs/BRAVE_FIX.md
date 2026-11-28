# Brave speech button repair — 28 November 2026

## Reproduction

The user granted microphone access, but tapping the customer बोल button failed immediately. An isolated installed Brave test exposed `webkitSpeechRecognition` but starting it returned `network`. The engine incorrectly replaced this service failure with the generic “nothing heard” message. API exposure and microphone permission did not prove a working recognition service.

## Change

- Docker now supplies CPU faster-whisper tiny transcription. MediaRecorder captures actual audio and sends it to the same-origin `/api/transcribe` route. No API key or paid speech provider is required.
- The model downloads once and is cached. `/api/speech-status` distinguishes loading, available and error. The page displays Local speech readiness.
- Local recording returns a transcript after a pause or an explicit second tap, rather than interim words while speaking. It shows a recording instruction and then a distinct processing state.
- Local requests have an explicit 30-second deadline. This also avoids dependence on newer browser `AbortSignal.any/timeout` methods which could otherwise throw during recording completion and leave the promise unsettled. The user's original browser exception was not captured, so this compatibility hazard is a repaired risk rather than a proven explanation for their stall.
- Actual network, service permission, capture, model loading and timeout errors are kept distinct. They never insert a sample transcript or confirmation.
- Missing device voices use bounded, in-memory espeak-ng WAV synthesis. These voices are robotic. Matching device voices are still preferred.
- Audio is kept in memory, bounded to 8 MiB and 60 decoded seconds, and not retained by the service. Model downloads require internet on first setup. Native browser recognition, when used as a fallback, has separate provider privacy implications.

## Evidence

- 65 frontend tests across seven files pass, including captured-byte upload, empty transcript rejection, late microphone cancellation, readiness and stalled-transcription timeout.
- 12 Python backend tests pass inside the built speech image.
- TypeScript/build and Docker Compose health pass; the model reports available and local synthesis available.
- Real synthetic WAV and WebM/Opus decode, synthesis and transcription requests succeeded. Generated robotic speech produced wording errors, especially in Hindi. This is not speech-accuracy proof.
- A Browserbase remote Chromium session loaded the app through an intercepted HTTPS origin forwarded over the control connection, without opening a public tunnel. Generated audio replaced only microphone input; browser recording, upload and local ASR were real. A transcript appeared in 10.197 seconds; the transcription request returned HTTP 200 in 297 ms. The displayed text matched the service response. Session recording/logging, proxies and advanced features were disabled; the bounded basic session was released.
- Remote testing used a generated fixture, not the user's microphone. Browserbase Chromium does not establish Brave-specific acoustic performance. The native Brave service failure was reproduced separately before remote-only testing was requested.

## User verification

Reload http://localhost:3000. Wait for Local speech: Ready. Select the language matching your speech. Tap बोल, speak, then pause or tap again to finish. Expect a recording state, then processing, then your transcript and readback. No order dispatches without explicit confirmation. Report the exact error if it still fails; processing now ends with an error after 30 seconds rather than waiting indefinitely.
