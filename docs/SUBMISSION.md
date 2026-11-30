# Submission preparation

Portal inspected: https://hackos.scaler.com/wispr/dashboard.html on 28 November 2026. Deadline displayed: 30 November, 11:59 pm. Recheck the portal before submitting.

## Remaining pre-submission checklist

- **Docker verification:** Verified locally via `docker compose up --build -d --wait` on `http://localhost:3000` with zero `.env` or secret keys.
- **Human live audio check:** On `/`, speak a real change and hear Hindi or English readback on the browser and headphones you will use. Typing must still work if the microphone is blocked.
- **Public repo & hosted CI:** Commit and push final changes to the public GitHub repository and verify [.github/workflows/verify.yml](../.github/workflows/verify.yml) passes.
- **Demo video (`<= 3 min`):** Record and upload a public or unlisted YouTube walkthrough of the real app, with spoken audio and on-screen captions, showing:
  1. An empty workspace, then a user-created order, a typed or spoken change, an inline clause edit, and an explicit confirmation.
  2. That order shared through the worker link. The worker proposes a new time, the customer approves it, and both sides show the accepted agreement.
  3. An honest limit: the worker call is a browser call, not a phone network call, and speech is transcribed on this computer.
  *(Note: `deliverables/WAHI_SCRIPTED_SILENT_Walkthrough.mp4` is an earlier silent draft. It is not the submission video.)*
- **Pitch deck (`<= 30 pages`, `<= 10 MB`):** Review regenerated [deliverables/WAHI_Pitch_Deck.pdf](../deliverables/WAHI_Pitch_Deck.pdf) (`npm run deck`).
- **Portal submit:** Review all assets before creating/submitting a draft (drafts may auto-submit at the deadline).
