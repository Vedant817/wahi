# WAHI product requirements

## Objective

Help repeat customers and neighbourhood workers keep one agreed version of a repeat order. Start with a tailoring pilot where fit, colour, and delivery changes have an immediate cost when missed. The customer changes only what differs, reviews the whole order, and sends the reviewed version. The worker can accept that version or propose a change for the customer to approve.

## Users and first use

- **Workspace (`/`):** Starts empty. Users create their own repeat orders (`Customer`, `Worker`, `Job`, plus six details), edit any clause inline, speak (`बोल`) or type the change, and optionally share a room link (`?role=worker&room=<code>`).
- **Recruitment target (hypothesis, unvalidated):** Ten tailors and 100 repeat-customer households in one Bengaluru neighbourhood. No measured pilot outcomes are claimed.

## Product requirements

| Requirement | Acceptance |
|---|---|
| Voice + typed input | Live mode captures real audio cleanly (never inserting sample text on errors); typed inputs on both customer and worker phones act as reliable fallback and barge-in. |
| Clean default workspace | `/` starts with no saved orders. Every order is created by the user. |
| Clause readback & inline edit | Six agreed clauses (`Garment/Item`, `Fit`, `Colour`, `Place`, `Time`, `Who comes`); visual fallback (`muteTts`) continues if audio playback is unavailable or blocked. |
| Scoped repair | Interrupt by voice/tap or edit inline; updates only the target clause while preserving other details and full addresses. |
| Explicit customer consent | Clear `yes`/`haan`/`theek hai` (including `"theek hai na"`, `"yes send it"`) or confirmation button; refusals and contradictory statements cannot dispatch. |
| Shared handset & ambiguity clarity | Ambiguous job, owner, or colour selections ask explicitly rather than guessing. A change applies only to the selected saved order. |
| Cross-browser room sync & worker call | The worker link shares one order. The worker reviews all six details, accepts or proposes a change, and the customer approves any counterproposal. The app simulates the call in the browser. |
| Queue resilience | Failed writes stay pending and retry when the room is available. An outstanding request can be withdrawn. The room rejects a later attempt to accept a withdrawn version. |
| Free startup | `docker compose up --build` starts without secret keys, `.env`, or paid API accounts. |

## Scope and release status

- **Delivered:** Custom repeat orders, typed fallback, local speech, one-order room links, two-sided acceptance, and a reproducible pitch deck. See [verification evidence](VERIFICATION.md) for the browser journeys and engineering checks.
- **Remaining external gates:** Human live microphone & audible listening confirmation, public repository push, hosted CI verification, YouTube video upload, and explicit hackathon portal submission.
