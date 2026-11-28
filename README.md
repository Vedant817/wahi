# WAHI

A voice-first prototype for changing a repeat tailoring order in Hindi, Hinglish or English. Speak the difference, hear each detail, interrupt one clause to repair it, then confirm before the simulated tailor call rings.

## Start without keys

Requires Docker with its engine running. The first build downloads the CPU speech dependencies and a free multilingual Whisper tiny model; it is cached in a Docker volume. Wait for **Local speech: Ready** before speaking:

```sh
docker compose up --build
```

Open http://localhost:3000. No account, environment file, API key or paid service is required. The container maps port 80 to host port 3000. Dependencies and images require internet for the first build.

Alternatively, with Node 22.12 or newer supported LTS:

```sh
npm ci
npm run dev
```

Open the localhost address Vite prints. `npm test` runs parser and conversation tests. `npm run build` checks TypeScript and builds `dist/`.

## Try it

Allow the microphone in Brave, Chrome or a browser with MediaRecorder, on localhost or HTTPS. Docker provides local Whisper transcription and robotic espeak-ng Hindi/English readback when no device voice is available. Speak, then pause or tap the button again; local transcripts appear after recording stops. Tap Bol, then say:

> Didi, wahi red blouse, Diwali wala, bas waist thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.

During the colour readback, tap to interrupt or speak over it, then say **peela hi, maroon nahi**. Say **theek hai** after the final readback. Answer the browser call on Salim's side and say **haan**, or **shaam nahi, dopahar** to change the time.

The separate scenario buttons run labelled scripted transcripts, including simulated confirmation. They are walkthroughs, not evidence of live recognition. Silent walkthrough uses timed text in place of speech. Reset demo restores synthetic memories and clears the stored voice fingerprint.

Use **Different voice** to simulate the shared-handset check. The Mummy example selects her kurta without changing Priya's measurements. **Signal lost** queues the confirmed order; **Restore signal** rings the call. This simulates network loss and does not prove offline speech recognition.

Two windows of the same browser and origin can use `?role=customer` and `?role=worker`. Local storage and BroadcastChannel share order state. The default stage shows both sides in one window. Independent physical phones are not part of verified acceptance.

## Dependencies, costs and limits

- Local CPU speech: faster-whisper tiny downloads once without an API key. Recorded WebM/OGG/WAV audio is sent to the same-origin Docker service, decoded and transcribed in memory, and not retained. Browser recording stops on a pause or a second tap. Local requests time out after 30 seconds. Speech accuracy is not measured; always check the readback.
- Readback prefers a matching device voice and falls back to local espeak-ng WAV synthesis. Local voices sound robotic. Browser-native recognition remains a fallback when no local service is available; it may send audio to the browser provider. Brave can expose that API while returning a network error, so Brave uses the local service.
- Deterministic tailoring parser, not a general language model. Unknown phrases and accents need testing. No measured speech accuracy is claimed.
- Worker call is a browser simulation. It does not ring a real telephone or reach a keypad handset. Real telephony is future work and would carry provider costs.
- Experimental microphone features compare sound characteristics locally; they are not reliable identity verification. Use the clearly labelled simulated voice switch for a repeatable shared-phone demo.
- Order text and a voice fingerprint persist in this browser. Use synthetic data. Reset clears the profile. Recognition-provider privacy is separate from local storage.
- External public relay transport was removed. Orders synchronize only across windows on the same browser origin. Physical phones do not synchronize.
- React, Vite, TypeScript, Fontsource are open-source packages. Fonts are bundled rather than fetched from a font CDN.

## Hackathon packaging and evidence

The signed-in Build for Bharat portal was reviewed on 28 November 2026. It requires a public GitHub repository, working Docker Compose startup without keys, roughly 300+ original lines written during the event, a public/unlisted YouTube demo up to three minutes, and a text-readable PDF deck (at most 30 pages and 10 MB). The live URL is optional. A draft can auto-submit at the deadline. See [submission preparation](docs/SUBMISSION.md).

Current local checks: 65 frontend tests across seven files and 12 backend tests, TypeScript, production build, clean dependency audit, and Docker Compose startup with a healthy container. See [verification evidence](docs/VERIFICATION.md) for the exact scope and human checks still pending.


## Guided verification and deliverables

Open **Verify with me** in the T3 browser. Check microphone permission, play a language test line, then follow the checklist and download your self-reported results. Choose **Live input: English** when speaking English, or Hindi/Hinglish when speaking Hindi. A missing Hindi device voice now uses local synthesis. Live speech accuracy and audible quality still need your spoken/listening test. See [Brave repair evidence](docs/BRAVE_FIX.md).

Run `npm run verify` for the complete local test/typecheck/build gate. `npm audit` checks all dependencies. A GitHub Actions workflow runs those checks and a Docker startup smoke check when pushed; hosted CI has not yet run for these local changes.

Run `npm run deck` to regenerate [the seven-slide PDF](deliverables/WAHI_Pitch_Deck.pdf). [Product requirements](docs/PRODUCT.md), [acceptance checklist](docs/ACCEPTANCE.md), [architecture](docs/ARCHITECTURE.md), and [submission preparation](docs/SUBMISSION.md) describe the delivered scope. The local scripted video is a demonstration of state transitions, not live speech evidence. No portal submission or YouTube upload has been performed.
