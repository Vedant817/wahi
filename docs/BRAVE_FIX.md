# Local speech & audio repair — 28 November 2026

## Initial reproduction & subsequent upgrades

Brave exposed `webkitSpeechRecognition` while immediately returning `network`, and the initial `faster-whisper tiny` model failed to output Devanagari on Hindi probes (`0/33` Hindi clips emitted Devanagari, causing `detectLanguage` to misclassify Hindi speech as English and drop negations). Additionally, `audio/mp4` (Safari/iOS) uploads returned `400`, multipart upload reads blocked inside the ASR concurrency slot, concurrent TTS requests triggered premature `429` collisions, and `answerCall` hid worker controls during full six-clause readback.

## Implemented changes

- **ASR model upgrade:** Switched default backend model from `tiny` to `faster-whisper small` (`WAHI_WHISPER_MODEL`), with `repetition_penalty=1.15`, `no_repeat_ngram_size=3`, and `hallucination_silence_threshold=1.5`, returning `text`, `language`, and `detectedLanguage`.
- **Browser audio formats:** Added MP4 container decoding in `backend/app.py` and MP4 recording support when the browser exposes it. The app retries local requests once on `429`.
- **Concurrency & slot bounds:** Moved multipart file read and validation before `runtime.slot` acquisition; added `1.5s` queue wait on `tts_slot` and blank-text validator on `SpeechText`.
- **Graceful fallback & non-blocking worker call:** Playback errors switch to visual prompts (`muteTts = true`) instead of dropping the edit. `answerCall` does not block the worker UI behind `mic.start()`, and a typed worker reply cancels active readback immediately.

## Verification

- Current test counts are recorded in [the evidence manifest](../deliverables/verification.json).
- Docker Compose startup (`wahi-wahi-1`, `wahi-speech-1`) reports `healthy` with `model: "small"` and `ttsAvailable: true`.
- An isolated Brave browser used synthetic English microphone input. Tapping the listening button stopped capture, the local endpoint returned HTTP 200, and the transcript appeared in the customer phone in 6.7 seconds. The fixture produced some mistranscribed words.
- Earlier synthetic Hindi fixtures uploaded successfully in Kernel cloud Chromium. One returned inaccurate Devanagari text, and a shorter local check returned an empty transcript.
- Human live microphone pronunciation, background noise accuracy, and subjective desktop/mobile speaker listening remain pending user verification.
