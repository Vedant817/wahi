# Integration resolution (28 November 2026)

The findings below are the initial independent review record. They have since been repaired and covered by the integrated suite, except the explicitly unverified human/live checks. A subsequent independent final review found accepted-order rendering and stale change-marker defects; both were repaired and a repeat-order regression added. See VERIFICATION.md for the current 59-test, Docker, PDF and browser evidence. Historical line numbers/counts below refer to the initial review snapshot.

# Independent QA findings

Review date: 28 November 2026. This is a source and local-test review, not microphone, listening, production, hosted or physical-device acceptance. The parent owns shared-browser verification. Concurrent engine fixes by the staff engineer must be assessed against their final tests; initial source findings below are not a claim that they remain unfixed.

## Executed evidence

- `npm test`: 45 tests passed at 14:26 local time after the parser repairs below (39 parser cases and 6 existing engine cases). No live browser speech was used by these tests.
- `npm audit --omit=dev --json`: zero production dependency vulnerabilities at the time of the check. This is registry advisory evidence, not a general security certification.
- Direct parser probes used `node --experimental-strip-types --input-type=module` and imported `src/lib/parse.ts`; the inputs/outputs below reproduced against the initial parser.
- The initial typecheck hit `vite.config.ts` missing the Node `process` type while package upgrades were concurrently underway. Parent owns final setup/typecheck verification.

## Repaired parser defects

| Severity | Initial reproducible input and incorrect result | Repair and regression evidence |
| --- | --- | --- |
| High | `isConfirm("no okay")` and `isConfirm("okay but wait")` both returned true. A spoken hold/refusal could dispatch the order. | Confirmation now allows only a whole affirmative phrase sequence. Compound corrections, hesitation and refusals are rejected. Tests cover English/Hindi confirmations and compound refusals. |
| High | `parseJobChoice("blouse nahi kurta")` returned blouse; `parseSpeaker("mummy nahi Priya")` returned mummy. | Exclusive choice respects English prefix/Hindi suffix negation; both-positive names return null. Tests cover job and owner choices. Engine must hold unresolved null choices. |
| High | `parseTimeValue("5:30 pm")` returned `30 baje`; `tomorrow at 5 pm` discarded the day; am/pm compared equal. | Clock parsing retains minutes, day and am/pm. Invalid numeric clocks return null. Tests cover 5:30, tomorrow, Devanagari digits, 13 pm, 5:90, and 0 am. Unqualified `5 baje` keeps the existing seeded pm canonical convention. |
| Medium | `kal shaam nahi dopahar` discarded kal because the next clause's negation leaked into the day. | Day negation uses a narrower token window; result remains `Kal dopahar`. |
| Medium | Canonical garment comparison ignored garment colour, and canonical place comparison equated behind/near the peepal. | Comparisons include garment colour and landmark relation; tests assert distinct changes. |
| Medium | Common transcription `वेस्ट थोड़ा लूज़` missed loose; `waist loose nahi tight` preferred loose. | Added common Hindi fit forms and exclusive non-negated modifier selection. Both have regression cases. |
| Medium | `not behind peepal, temple` selected the negated peepal location. | Landmark selection respects negation; an ambiguous two-positive landmark utterance returns no parsed place. |

Parser scope remains deliberately bounded. Numeric clock input supports 1-12, optional minutes and am/pm; it is not a complete date/time language. An unspecified `baje` still inherits the demo convention. Multiple requested corrections in one worker utterance are not general natural-language understanding. A null parsed detail must never be advertised as correctly understood.

## Initial engine findings handed to staff engineer

These were observed by source inspection and sent immediately to the parent/staff owner. Check the final engine/test report before release.

1. **High, unresolved job silently selected** — initial `src/lib/engine.ts:503` selected `jobs[0]` after two unrecognized job replies. Reproduce by opening both jobs and giving two answers outside blouse/kurta. Expected: stop or keep asking; no edits and no chosen job.
2. **High, unresolved shared-phone speaker continued editing** — initial `src/lib/engine.ts:582` ignored a null `askSpeaker()` response. Reproduce with Different voice enabled and two unrecognized owner replies. Expected: no draft changes until owner is explicit.
3. **High, ambiguity answer ignored** — initial `src/lib/engine.ts:649` replaced west with waist after any recognized reply, including no; colour ambiguity could also continue unresolved. Expected: clear supported positive resolution only, otherwise hold/fail without dispatch.
4. **Medium, semantic unknown input could loop without limit** — bare wahi was parsed as no clauses and recaptured recursively, despite the product promise that wahi recalls the stored agreement. Expected: explicit repeat-order phrase reads memory; wholly unknown input gets bounded retry and actionable error.
5. **Medium, persistence validation too shallow** — initial `src/lib/store.ts:21` accepted any nonempty jobs array, so a syntactically valid but malformed saved snapshot could crash components. Validate nested clauses/status/owner before use or fall back to seed.
6. **Medium, cross-window clock ties** — initial `src/lib/store.ts:163` ignored updates with `candidate.updatedAt <= current.updatedAt`, while local writes used wall-clock milliseconds. Same-millisecond sequential updates could be dropped between windows. Use monotonically increasing revisions and test real interleavings.

## UI findings handed to parent

- Worker ended screen displayed a green acceptance check and order-recorded copy even after decline. Parent repair observed in the source: acceptance indicator now depends on job status.
- Customer completed-call button said tap to reset while invoking a new voice capture. Parent owns making label and action consistent.
- Default stage reuses the engine phase for customer and worker; verify the customer screen cannot look editable or interrupt the wrong flow during worker speech.
- A persisted in-call or queued state after page reload must have a visible recovery action. Verify both separate browser roles and default stage.

## Human verification checklist

Use a consenting speaker and synthetic data. Record observations separately from scripted tests.

1. Fresh startup without keys: main screen appears at the documented Compose port; no default nginx page.
2. Live voice: allow microphone, say the provided sample, verify six audible clauses and correct transcript. Silence or permission refusal must never fabricate input.
3. Interrupt colour: correct only colour; unchanged clauses remain stable; hear replacement before send becomes available.
4. Confirm: say no okay, okay but wait, and a compound correction; no call should ring. Say a clear confirmation only after all readbacks.
5. Worker: answer, hear accepted clauses, explicitly correct time, hear replacement/final line. Hangup/decline must not display acceptance.
6. Shared phone: Different voice with Mummy selects kurta. An unknown reply holds the flow. Priya's blouse measurements stay unchanged.
7. Two open jobs: an unknown reply or both-positive blouse-or-kurta answer must not guess. Explicit blouse-not-kurta selection must respect negation.
8. Offline simulation: confirmed order queues; no call rings until Restore signal. Distinguish simulated offline path from offline recognition support.
9. Two windows: customer and worker roles share state on the same origin; final acceptance and time correction appear on both. Reload during ringing, in-call and queue; verify recoverability.
10. Reset, keyboard and mobile: reset clears synthetic order changes/profile; visible controls have accessible names; no horizontal overflow at 390px. Speech may require desktop Chrome/Android Chrome, HTTPS/localhost, and an installed Hindi voice.

No QA claim here establishes measured accent accuracy, real telephone delivery, private cross-device transport, YouTube publication, pitch-deck upload, or portal submission.
