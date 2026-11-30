# Acceptance and guided verification

## Automated acceptance

Run `npm run verify`, `npm audit --omit=dev`, and the backend suite in `backend/test_app.py`. The measured counts are in [verification.json](../deliverables/verification.json).

- **Parser cases:** Bilingual negations, affirmations (`"theek hai na"`, `"yes send it"`), custom garments/colours/fit parts/addresses, spoken/24h/Devanagari times, job & speaker selection, and fail-closed ambiguities.
- **Engine & store cases:** Clean workspace (`emptyState()`), custom order creation/edit/delete, typed fallback (`submitText`), non-blocking `workerReply` during `workerTalking`, inline clause `Edit`, queue flush + `Send now`, visual fallback when audio playback fails, monotonic `updatedAt` sync, and empty-workspace server-room bootstrapping.
- **Backend cases:** Audio size/duration bounds, WAV decoding, `429` backpressure, blank-text TTS validation, voice-profile scrubbing, and rejection of room writes based on an outdated revision.

Docker acceptance: `docker compose up --build -d --wait`, then open `http://localhost:3000` without `.env` or keys. Both `wahi-wahi-1` and `wahi-speech-1` must report `healthy`.

## Workspace & cross-browser acceptance

1. Open `http://localhost:3000/`. Confirm the workspace has no saved orders.
2. Create an order and click **Save agreement**.
3. Choose **Start sharing**, then open the copied worker link in another browser profile or phone. Use a 390 px viewport to check mobile layout.
4. Type a change such as `peela hi`. Try confirming during readback. The worker should still be idle. Wait for **Confirm & send**, then confirm and reload the customer. The same room should reconnect with the order still pending.
5. Answer on the worker side and enter a different time, such as `kal 5 pm`. Both sides should show a pending proposal. Approve the proposed time on the customer side and check that the accepted version appears on both devices and survives a reload.
6. Send another change and withdraw it before the worker answers. The previous agreement should remain and the worker should stop ringing.
7. If a room write fails, refresh while the room is offline. The pending update should remain visible. Use **Retry room sync** after the connection returns. If the room is unavailable, disconnect and start sharing again to obtain a fresh link.

## Human voice check

1. With Docker speech healthy, open `http://localhost:3000/` and wait for **Local speech: Ready**.
2. Save an order, then speak a real change into the microphone. Confirm the transcript matches what you said before you send it.
3. Turn off **Silent visual readback** and confirm Hindi or English readback is audible on your speakers. Typing remains available if the microphone or playback is blocked.
