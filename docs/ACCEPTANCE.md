# Acceptance and guided verification

## Automated acceptance

Run `npm run verify` and `npm audit`. Current integration: 65 frontend tests across seven files plus 12 backend tests, clean TypeScript/build, zero audit findings. Parser cases include negation, contradictory confirmation, time minutes/day/am-pm, owner and job exclusion, and landmark changes. Engine cases exercise readback gating, single-clause repair, Mummy isolation, queueing, repeated orders and fail-closed ambiguity. Listener/mic/speech/store tests cover cancellation, pending permissions, unsupported recognition, language voice matching and persisted data.

Docker acceptance: `docker compose up --build -d --wait`, then http://localhost:3000. The container must be healthy and serve WAHI without .env or keys. This has passed locally. Hosted CI remains pending publication.

## Verify in the T3 Code browser

1. Open **Verify with me**. Check readiness, **Check microphone permission**, and **Play English test line**. Only mark an audible check passed after listening yourself. No Hindi device voice is currently exposed; Local speech now provides fallback Hindi synthesis.
2. Select **Live input: English**. Tap **बोल** and say: Same red blouse, waist a little loose, tomorrow evening. Verify your actual words in the transcript. Do not use scenario buttons for this live test.
3. Hear each clause. During a clause tap **रोको** or speak over it, then say a correction matching that clause. Check all other details remain. For example, over colour: yellow, not maroon.
4. Say **no** or **wait** at confirmation; nothing may dispatch. Restart and say **okay** only after every detail is correct. The labelled browser call should ring.
5. Answer **उठाओ**. Say **yes** or correct the time to **afternoon**. Check the final order and customer screen agree. Declining must not display success.
6. In a new order after acceptance, confirm only current edits show Changed; prior accepted details remain memory.
7. Reset. Enable **Silent walkthrough**, then run **Mummy’s turn**. This is scripted. Check the kurta belongs to Mummy and Priya's measurements stay unchanged.
8. Reset, enable Silent walkthrough, run **Signal lost**. Check queued/no ring. Click **Restore signal** and verify ringing. This is an offline simulation.
9. Reset, enable Silent walkthrough, run **Which job?**, **Red or maroon?**, and **Wait, yellow this time** separately. Check the expected question and scoped correction.
10. Open `?role=customer` and `?role=worker` in same-origin browser windows. Confirm customer delivery appears only once on worker, refresh in-call worker and use Answer to replay. Independent physical devices are outside supported sync.
11. Mark each result in the panel. **Download my results** exports your self-reported JSON; it is not an automated attestation.

For Hindi: wait for Local speech: Ready (or enable a Hindi device voice), choose Hindi/Hinglish, and repeat with the sample sentence in README. Live input, audible Hindi and spoken barge-in stay unverified until a human performs them. Report exact heard words, transcript, selected clause and time of any failure.
