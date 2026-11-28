# WAHI

A voice-first prototype for changing a repeat tailoring order in Hindi, Hinglish or English. Speak the difference, hear each detail, interrupt one clause to repair it, then confirm before the simulated tailor call rings.

## Start without keys

Requires Docker with its engine running:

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

Allow the microphone in desktop Chrome or Android Chrome on localhost or HTTPS. Install a Hindi device voice for Hindi playback. Tap Bol, then say:

> Didi, wahi red blouse, Diwali wala, bas waist thoda loose, peela nahi, peepal wale ke peeche, kal shaam, Raju ko mat bhejna.

During the colour readback, tap to interrupt or speak over it, then say **peela hi, maroon nahi**. Say **theek hai** after the final readback. Answer the browser call on Salim's side and say **haan**, or **shaam nahi, dopahar** to change the time.

The separate scenario buttons run labelled scripted transcripts, including simulated confirmation. They are walkthroughs, not evidence of live recognition. Silent walkthrough uses timed text in place of speech. Reset demo restores synthetic memories and clears the stored voice fingerprint.

Use **Different voice** to simulate the shared-handset check. The Mummy example selects her kurta without changing Priya's measurements. **Signal lost** queues the confirmed order; **Restore signal** rings the call. This simulates network loss and does not prove offline speech recognition.

Two windows of the same browser and origin can use `?role=customer` and `?role=worker`. Local storage and BroadcastChannel share order state. The default stage shows both sides in one window. Independent physical phones are not part of verified acceptance.

## Dependencies, costs and limits

- Browser Web Speech recognition and synthesis: no API key or metered provider account is configured. Availability, Hindi voices and accent accuracy depend on the browser/device. The browser provider may process audio remotely. Live transcription may need internet; offline capture/readback is not guaranteed.
- Deterministic tailoring parser, not a general language model. Unknown phrases and accents need testing. No measured speech accuracy is claimed.
- Worker call is a browser simulation. It does not ring a real telephone or reach a keypad handset. Real telephony is future work and would carry provider costs.
- Experimental microphone features compare sound characteristics locally; they are not reliable identity verification. Use the clearly labelled simulated voice switch for a repeatable shared-phone demo.
- Order text and a voice fingerprint persist in this browser. Use synthetic data. Reset clears the profile. Recognition-provider privacy is separate from local storage.
- External public relay transport was removed. Orders synchronize only across windows on the same browser origin. Physical phones do not synchronize.
- React, Vite, TypeScript, Fontsource are open-source packages. Fonts are bundled rather than fetched from a font CDN.

## Hackathon packaging and evidence

The signed-in Build for Bharat portal was reviewed on 28 November 2026. It requires a public GitHub repository, working Docker Compose startup without keys, roughly 300+ original lines written during the event, a public/unlisted YouTube demo up to three minutes, and a text-readable PDF deck (at most 30 pages and 10 MB). The live URL is optional. A draft can auto-submit at the deadline. See [submission preparation](docs/SUBMISSION.md).

Current local checks: 59 tests across six files, TypeScript, production build, clean dependency audit, and Docker Compose startup with a healthy container. See [verification evidence](docs/VERIFICATION.md) for the exact scope and human checks still pending.


## Guided verification and deliverables

Open **Verify with me** in the T3 browser. Check microphone permission, play a language test line, then follow the checklist and download your self-reported results. This browser currently exposes Indian English voices but no Hindi voice: choose **Live input: English** for English readback. Hindi requires an installed Hindi voice; the app fails visibly when one is missing. Live recognition itself still needs your spoken test.

Run `npm run verify` for the complete local test/typecheck/build gate. `npm audit` checks all dependencies. A GitHub Actions workflow runs those checks and a Docker startup smoke check when pushed; hosted CI has not yet run for these local changes.

Run `npm run deck` to regenerate [the seven-slide PDF](deliverables/WAHI_Pitch_Deck.pdf). [Product requirements](docs/PRODUCT.md), [acceptance checklist](docs/ACCEPTANCE.md), [architecture](docs/ARCHITECTURE.md), and [submission preparation](docs/SUBMISSION.md) describe the delivered scope. The local scripted video is a demonstration of state transitions, not live speech evidence. No portal submission or YouTube upload has been performed.
