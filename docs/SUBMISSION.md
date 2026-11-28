# Submission preparation

Portal inspected: https://hackos.scaler.com/wispr/dashboard.html on 28 November 2026. Deadline displayed: 30 November, 11:59 pm. Recheck the portal before submitting.

## Remaining evidence

- Docker Compose startup is verified locally. Reproduce with `docker compose up --build -d --wait`; open localhost:3000 without .env or secrets.
- Test live microphone input and audible Hindi readback on the intended browser. Record one order, interrupted correction, explicit confirmation and worker response. Headphones help prevent synthesized voice triggering barge-in.
- Verify the repository is public and contains the final source, lockfile and Docker setup.
- Record and upload a public or unlisted YouTube video, at most three minutes. Label scripted sections, simulated voice checks and simulated calls honestly. A local 87-second scripted, silent walkthrough is available at `deliverables/WAHI_SCRIPTED_SILENT_Walkthrough.mp4`. It has no recorded audio and is not proof of live voice. No YouTube upload has occurred.
- Review `deliverables/WAHI_Pitch_Deck.pdf`: generated seven-slide text-readable PDF under the 10 MB limit. Regenerate with `npm run deck`.
- Review all assets before creating a portal draft: drafts can auto-submit at the deadline. Nothing was submitted here.

## Deck copy outline

### WAHI: say only what changed

A repeat tailoring order starts from the last agreed job. Customers speak changes, hear short clauses, repair one detail and confirm. The prototype demonstrates that core agreement flow.

### Problem and users

Priya shares a handset with her mother. Salim handles multiple orders while working. A changed measurement, landmark or pickup time can drift across calls and voice notes. Their problem is preserving an agreed version without re-entering a form.

### Solution and prototype

Stored synthetic blouse and kurta memories; bounded Hindi, Hinglish and English parser; spoken readback; clause repair; explicit send; simulated incoming call and worker correction. Mummy's memory stays separate from Priya's. Offline simulation holds the call until signal returns.

### Initial market hypothesis

Begin with ten neighbourhood tailors and 100 repeat-customer households in one Bengaluru neighbourhood. These are recruitment targets, not measured demand or market estimates. Learn from completed repeat orders before expanding to other services.

### Dependencies and availability risks

No paid API account or secret is required. Browser speech depends on device voices, network availability and provider policies; recognition may send audio to the browser provider. Real telephone delivery is not implemented and would need a provider and cost model. External public relay has been removed. Local storage needs further privacy design before handling sensitive orders.

### Launch and measurement plan

Recruit through tailor visits, train customers with a short spoken example and observe consented repeat bookings. Measure baseline detail errors before setting improvement targets. Pilot hypotheses: 60% repeat bookings begin from memory, 80% worker interactions settle in one pass, fewer than 10% abandoned readbacks. No pilot results exist yet. Interview workers about interruption cost and willingness to accept a voice assistant call.

### Risks and next milestone

Accent and noise can produce incorrect but plausible clauses; explicit readback reduces but does not eliminate this risk. Experimental voice matching is not authentication. Prove live browser speech on target devices, test with consenting users, then evaluate private transport and real call economics before deployment with personal data.

## Video sequence, under three minutes

0:00-0:20 Explain repeat-order problem and seeded memory.

0:20-1:30 Live order, readback, colour interruption, explicit confirmation. Label any scripted input honestly.

1:30-2:10 Answer the simulated worker call, correct time and accept.

2:10-2:40 Show the offline queue and restore signal; label network simulation.

2:40-2:55 State browser speech and simulated telephony limits; show startup command.
