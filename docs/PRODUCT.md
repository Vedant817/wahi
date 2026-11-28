# WAHI product requirements

## Objective

Help repeat customers and a neighbourhood tailor keep one agreed version of an alteration order. The customer speaks only changes against stored memory, hears every clause, repairs a specific detail and confirms before delivery. This is a hackathon prototype of one workflow, not a production telephony service.

## Users and first use

Priya repeats a Diwali blouse alteration. Mummy shares the handset but owns a separate school kurta. Salim needs concise instructions while working. The synthetic seed has garment, fit, colour, place, time and person clauses. The target pilot is ten tailors and 100 households in one Bengaluru neighbourhood; these are recruitment targets with no claimed demand or results.

## Product requirements

| Requirement | Acceptance |
|---|---|
| Voice is the primary input | Live mode uses only browser recognition, never inserts sample words on permission or service failure. |
| Last accepted order is the baseline | A repeat starts with fresh change markers and preserves unmodified memory. |
| Clause readback | Every clause finishes playback before send; missing language voice causes an explicit error. |
| Scoped repair | Interrupt by voice energy or tap; replace only the active clause and continue readback. Acoustic barge-in requires human testing. |
| Explicit customer consent | Clear yes/haan/theek hai or the confirmation button; contradictory/no/wait/corrective statements cannot dispatch. |
| Shared handset separation | Unclear owner answers stop. Mummy changes cannot edit Priya's measurements. Sound features are experimental, not authentication. |
| Multiple jobs and ambiguity | Ask which job or clarify the misheard detail; no fallback choice after unclear replies. |
| Worker browser call | Read accepted clauses, wait for explicit worker response, apply a bounded clause correction. This never places a PSTN call. |
| Offline queue | Confirmed orders queue locally and ring only after signal returns. Scripted offline tests do not prove offline ASR. |
| Transparent examples | Scenario buttons label input/confirmation as scripted; silent mode is timed text. Live mode clears silent mode. |
| Guided user QA | Readiness checks, seven self-reported checks and downloadable results; no automated pass substituted for user feedback. |
| Free startup | Docker Compose and main screen work without secret keys, .env or a paid API account. |

## Scope and delivery

Delivered: browser prototype, same-origin two-window transport, regression suite, CI definition, Docker packaging, product/architecture/QA docs, reproducible text-readable PDF deck and labelled local walkthrough. No public relay exists. No measured speech accuracy, genuine speaker identity verification, physical-phone synchronization, real telephone call or pilot outcome is claimed.

Remaining release gates: live voice and listening checks by a human, Hindi device voice availability, final repository publication, YouTube upload and explicit portal submission. See VERIFICATION.md and SUBMISSION.md.


Brave integration update: local CPU Whisper ASR and espeak-ng TTS now supplement browser recording/voices. This fixes reliance on Brave’s unavailable recognition service. Model download happens once, readiness is explicit, and transcription has a 30-second deadline. See BRAVE_FIX.md; no human accuracy result is claimed.
