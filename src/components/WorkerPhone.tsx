import { useEffect, useState, type FormEvent } from "react";
import type { EngineSnapshot } from "../types";
import { READBACK, type WahiEngine } from "../lib/engine";
import { PhoneFrame, PhoneGlyph, SignalIcon, Waveform } from "./PhoneFrame";

function initialFor(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "व";
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function WorkerPhone({ snap, engine }: { snap: EngineSnapshot; engine: WahiEngine }) {
  const { view, state } = snap;
  const [replyText, setReplyText] = useState("");
  const jobs = snap.roomJobId ? state.jobs.filter(job => job.id === snap.roomJobId) : state.jobs;
  const roomUnavailable = snap.syncStatus === "unavailable";
  const recentRoomOrder = jobs.find(job => job.id === snap.roomJobId && ["review", "accepted"].includes(job.status));

  const job =
    jobs.find((j) => j.id === view.workerJobId) ??
    jobs.find((j) => j.status === "ringing") ??
    jobs.find((j) => j.status === "in_call") ??
    recentRoomOrder ??
    null;

  const phase = view.callPhase;
  const ringing = !roomUnavailable && phase === "ringing" && Boolean(job);
  const inCall = !roomUnavailable && phase === "in_call" && Boolean(job);
  const activeCallId = inCall ? job?.id ?? null : null;
  useEffect(() => {
    setReplyText("");
  }, [activeCallId]);
  const ended = phase === "ended" || (phase === "none" && Boolean(recentRoomOrder));
  const acceptedCount = job?.clauses.filter((c) => c.accepted).length ?? 0;
  const changedClauses = job?.clauses.filter((c) => c.changed) ?? [];

  const acceptedJobs = jobs.filter(j => j.status === "accepted" &&
    (j.id !== snap.roomJobId || !snap.roomWritePending && !roomUnavailable))
    .sort((a, b) => (b.acceptedAt ?? 0) - (a.acceptedAt ?? 0));
  const ringingQueue = jobs.filter((j) => j.status === "ringing");
  const saving = snap.roomJobId === job?.id && (snap.roomWritePending || roomUnavailable);

  const customerName = job?.customerName ?? "Customer";
  const en = job?.lang === "en";

  const handleWorkerSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!replyText.trim()) return;
    const text = replyText;
    setReplyText("");
    void engine.workerReply(text);
  };

  return (
    <PhoneFrame dark className="worker-phone">
      <div className="screen worker">
        <div className="worker-status">
          <span className="worker-brand">
            <span className="worker-brand-mark">व</span>
            WAHI{job ? ` · ${job.workerName}` : ""}
          </span>
          <span className="worker-signal">
            <SignalIcon />
          </span>
        </div>

        {!ringing && !inCall && (!ended || !job) && (
          <div className="worker-idle">
            <span className="worker-idle-mark">व</span>
            <h3>WAHI</h3>
            <p className="call-kicker">{roomUnavailable ? "ROOM UNAVAILABLE" : snap.roomWritePending
              ? "SYNC PENDING" : ringingQueue.length ? `${ringingQueue.length} INCOMING` : "NO CALL RIGHT NOW"}</p>
            <span className="worker-idle-note" role="status">
              {roomUnavailable ? "Ask the customer for a new worker link." : snap.roomWritePending
                ? "Waiting for room sync." : "When a customer confirms a change, the call rings here with the updated details."}
            </span>
            {snap.roomWritePending && snap.syncStatus === "error" && (
              <button type="button" className="reply" onClick={engine.retryDelivery}>Retry room sync</button>
            )}
            {!roomUnavailable && acceptedJobs.length > 0 && (
              <div className="worker-tickets">
                <p className="ticket-heading">Accepted orders ({acceptedJobs.length})</p>
                {acceptedJobs.slice(0, 3).map((item) => (
                  <div key={item.id} className="worker-ticket-mini">
                    <strong>{item.title}</strong>
                    <span>
                      {item.customerName} · {item.clauses.find((c) => c.id === "time")?.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {ringing && job && (
          <>
            <div className="worker-ring">
              <span className="worker-avatar">{initialFor(customerName)}</span>
              <span className="call-kicker">INCOMING · WAHI</span>
              <h3>{customerName}</h3>
              <p className="worker-job">{job.title}</p>
              <p className="worker-count">
                {acceptedCount} details · {job.lang === "en" ? "English" : "हिंदी"}
              </p>
              {changedClauses.length > 0 && (
                <ul className="worker-diff-list">
                  {changedClauses.slice(0, 3).map((c) => (
                    <li key={c.id}>
                      <span>{c.label}:</span> <strong>{c.value}</strong>
                    </li>
                  ))}
                </ul>
              )}
              <span className="ring-note">For {job.workerName}</span>
            </div>
            <div className="call-actions">
              <button type="button" className="call-btn decline" onClick={() => engine.declineCall(job.id)}>
                <PhoneGlyph down size={24} />
                <span>{en ? "Decline" : "काटो"}</span>
              </button>
              <button type="button" className="call-btn answer" onClick={() => void engine.answerCall(job.id)}>
                <PhoneGlyph size={26} />
                <span>{en ? "Answer" : "उठाओ"}</span>
              </button>
            </div>
          </>
        )}

        {(inCall || (ended && job)) && job && (
          <>
            <div className="worker-calltop">
              <span className="call-kicker">{ended ? "CALL ENDED" : "WAHI CALL"}</span>
              <span className="worker-timer">{clock(view.callSeconds)}</span>
            </div>

            <div className="worker-body">
              <div className="worker-who">
                <span className="worker-mini-avatar">{initialFor(customerName)}</span>
                <div>
                  <span className="worker-name">{customerName}</span>
                  <span className="worker-sub">{job.title}</span>
                </div>
              </div>

              {ended ? (
                <div className="worker-ended">
                  <span className="ended-check" aria-hidden="true">
                    {job.status === "accepted" && !saving && !job.workerNote ? "✓" : "—"}
                  </span>
                  <p className="worker-final" aria-live="polite">
                    {view.workerLine}
                  </p>
                  <span className="ended-note">
                    {roomUnavailable
                      ? "Room unavailable. Ask the customer for a new worker link."
                      : saving
                      ? en ? "Waiting for room sync." : "रूम में बदलाव सहेजा जा रहा है।"
                      : job.status === "accepted" && !job.workerNote
                      ? en
                        ? "Order recorded."
                        : "ऑर्डर लिख लिया गया।"
                      : job.status === "accepted" && job.workerNote
                      ? en
                        ? "Call declined. The saved agreement is unchanged."
                        : "कॉल काटी गई। पुराना समझौता वही है।"
                      : job.status === "review"
                        ? en ? "Waiting for customer approval." : "ग्राहक की पुष्टि बाकी है।"
                        : en
                        ? "Call ended. Order not accepted."
                        : "कॉल समाप्त। ऑर्डर स्वीकार नहीं हुआ।"}
                  </span>
                  {saving && snap.syncStatus === "error" && (
                    <button type="button" className="reply" onClick={engine.retryDelivery}>Retry room sync</button>
                  )}
                  {job.status === "accepted" && !saving && !job.workerNote && (
                    <ul className="worker-ticket">
                      {READBACK.map((id) => {
                        const c = job.clauses.find((x) => x.id === id);
                        return c ? (
                          <li key={id} data-changed={c.changed}>
                            <span>{c.label}</span>
                            <strong>{c.value}</strong>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  )}
                </div>
              ) : (
                <>
                  <p className="worker-line" aria-live="polite">
                    {view.workerLine ?? "…"}
                  </p>
                  <Waveform active={view.workerTalking} level={view.micLevel} bars={9} className="worker-wave" />
                  <span className="worker-state">
                    {view.workerTalking
                      ? "WAHI speaking"
                      : view.phase === "listening"
                        ? en
                          ? "Your turn to speak or tap"
                          : "आप बोलिए या नीचे चुनें"
                        : view.phase === "thinking"
                          ? "Understanding…"
                          : "…"}
                  </span>
                  <ul className="worker-ticket" aria-label="Version to review">
                    {job.clauses.map(clause => (
                      <li key={clause.id} data-changed={clause.changed}>
                        <span>{clause.label}</span><strong>{clause.value}</strong>
                      </li>
                    ))}
                  </ul>
                  {view.workerTranscript && (
                    <p className="worker-heard">
                      {job.workerName}: “{view.workerTranscript}”
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="worker-actions">
              {!ended && (
                <>
                  <div className="worker-replies">
                    <button type="button" className="reply reply-yes" onClick={() => void engine.workerReply("haan")}>
                      {en ? "Accept as sent" : "स्वीकार करें"}
                    </button>
                  </div>
                  <form className="worker-type" onSubmit={handleWorkerSubmit}>
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={en ? "Type correction (e.g. 4 pm)…" : "सुधार लिखें (जैसे: 4 pm)…"}
                      aria-label="Worker typed reply"
                    />
                    <button type="submit" disabled={!replyText.trim()}>
                      Send
                    </button>
                  </form>
                </>
              )}
              {!ended && (
                <button
                  type="button"
                  className="hangup"
                  onClick={() => engine.hangUp()}
                  aria-label="Hang up call"
                >
                  <PhoneGlyph down size={22} />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </PhoneFrame>
  );
}
