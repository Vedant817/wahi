# Verification evidence — 28 November 2026

## Integrated local checks (latest state)

- **Frontend suite (`npm run verify`):** TypeScript, Vitest, and the Vite production build pass. The exact counts are in [the evidence manifest](../deliverables/verification.json).
- **Backend suite (`docker compose exec -T speech python -m unittest backend.test_app -v`):** 14 API, audio, and room tests pass, including rejecting stale writes and stripping voice profiles.
- **Dependency audit (`npm audit --omit=dev`):** Zero production dependency vulnerabilities.
- **Docker Compose:** `docker compose up --build -d --wait` starts both `wahi-wahi-1` and `wahi-speech-1` cleanly (`healthy`) on `http://localhost:3000` without `.env` or secret keys.

## Browser journeys

- **Browserbase, two isolated 390 × 844 contexts.** Created two custom orders in a fresh workspace without horizontal overflow. The worker received only the shared order. The customer reloaded and withdrew the request. The relay rejected the cached worker's **Answer** with HTTP 409. A new request reached the worker, whose counterproposal stayed pending until the customer approved after reloading again. Both sides received the accepted version. Browserbase also exercised a temporary customer approval failure and confirmed that the approval survived reload.
- **Latest build, isolated Brave at 390 × 844.** Repeated the delivery journey. An older tab saved a different selection while the shared order stayed connected on reload. The worker's proposal failed with HTTP 503, remained visibly pending on worker refresh, and reached the customer after **Retry room sync**. The customer's approval also survived an HTTP 503 and a reload. Both browser contexts received the accepted version. The final Browserbase pass reached the cross-tab and stale-answer checks before the remote session ended.
- **Earlier Browserbase pass.** An attempted early confirmation left the customer in readback. The worker received the order after explicit confirmation.
- **Brave with synthetic English microphone input.** The left phone began listening. Tapping again stopped the recorder, `/api/transcribe` returned HTTP 200, and the returned text appeared in the UI. The recording completed in 6.7 seconds including time spent listening. Whisper misheard words in the fixture. This measures the recording and transcription path.
- **Local readback output.** `/api/speak` returned HTTP 200 with WAV audio for both the English and Hindi test lines. Human listening remains open.
- **Earlier Kernel cloud audio fixture.** The recorder posted generated audio and received Devanagari text. The transcript contained errors. Human Hindi/English pronunciation, noisy-room recognition, and audible readback quality remain open.

## Council review

The scores describe the code each reviewer saw. The final independent pass narrowed to each reviewer's earlier findings. The last fixes were checked through regression tests, parser probes, and the browser journeys recorded here.

| Reviewer | Initial | Second pass | Bounded retest before final fixes |
| --- | ---: | ---: | ---: |
| GPT-6.1 Sol High | 6/10 | 7/10 | 9/10 |
| GPT-6.2 Sol High | 4/10 | 7/10 | 7/10 |
| Grok 4.7 Build xhigh | 7/10 | 6/10 | 7/10 |
| DeepSeek 4.1 Flash, OpenCode and Nebius Token Factory | 6.5/10 | 6/10 | 6/10 |

## Artifacts

- `deliverables/WAHI_Pitch_Deck.pdf`: regenerated seven-page text-readable PDF (`npm run deck`).
- `deliverables/WAHI_SCRIPTED_SILENT_Walkthrough.mp4`: earlier UI walkthrough video (`86.93s`, `1440×1100`, no audio stream; historical draft, not live voice proof).
- `deliverables/verification.json`: SHA-256 artifact hashes and machine-readable test/docker status (`node scripts/collect-evidence.mjs`).

## Remaining external / human acceptance

- Live human speech via physical microphone, audible speaker verification across Hindi and English, and acoustic barge-in quality remain pending human testing.
- GitHub push, hosted CI, YouTube upload, and portal submission remain pending.
