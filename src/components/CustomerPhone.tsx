import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import type { EngineSnapshot } from "../types";
import { READBACK, type WahiEngine } from "../lib/engine";
import { LockGlyph, PhoneFrame, SignalIcon, Waveform } from "./PhoneFrame";

function initialFor(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "व";
}

export function CustomerPhone({ snap, engine }: { snap: EngineSnapshot; engine: WahiEngine }) {
  const { view, state } = snap;
  const [typed, setTyped] = useState("");

  const job =
    state.jobs.find((j) => j.id === view.jobId) ??
    state.jobs.find((j) => j.id === state.activeJobId) ??
    state.jobs[0] ??
    null;
  const selectedJobId = job?.id ?? null;
  useEffect(() => {
    setTyped("");
  }, [selectedJobId]);

  const editing =
    !["idle", "sent", "queued", "done", "error"].includes(view.phase) &&
    view.callPhase !== "in_call" &&
    view.callPhase !== "ringing";
  const isSent = !editing && (job ? ["queued", "ringing", "in_call", "review", "accepted"].includes(job.status) : false)
    && !(view.phase === "error" && job?.status === "accepted");
  const clauses = isSent ? job?.clauses ?? [] : view.draft ?? job?.clauses ?? [];
  const active = view.activeClause ? clauses.find((c) => c.id === view.activeClause) : null;

  const customerName = job?.customerName ?? "Customer";
  const workerName = job?.workerName ?? "Worker";
  const avatarBg = job?.owner === "mummy" ? "avatar-mummy" : "";

  const proposed = job?.status === "review";
  const savingAgreement = isSent && job?.status === "accepted" &&
    snap.roomJobId === job.id && (snap.roomWritePending || snap.syncStatus !== "live");
  const declinedRestored = Boolean(job?.status === "accepted" && job.workerNote && !savingAgreement);
  const accepted = isSent && job?.status === "accepted" && !savingAgreement && !declinedRestored;
  const inCall = isSent && job?.status === "in_call";
  const queued = view.phase === "queued" || job?.status === "queued";
  const changed = clauses.filter((c) => c.changed).length;
  const finalTime =
    job?.clauses
      .find((c) => c.id === "time")
      ?.[view.lang === "en" ? "spokenEn" : "spokenHi"].replace(/[।.]\s*$/, "") ?? "";

  const en = view.lang === "en";

  let label = en ? "Speak" : "बोल";
  let hint = "tap · speak";
  if (isSent) {
    label = declinedRestored ? (en ? "Speak" : "बोल") : accepted ? (en ? "Done" : "हो गया") : en ? "Call" : "कॉल";
    hint = declinedRestored
      ? (en ? "saved order unchanged" : "पुराना समझौता वही है")
      : accepted ? (en ? "tap for new repeat" : "नया बदलाव करें") : queued ? "waiting signal" : "please wait";
  } else if (view.phase === "thinking") {
    label = en ? "Wait…" : "समझ रहे";
    hint = "please wait";
  } else if (view.phase === "listening" || view.phase === "repair") {
    label = en ? "Stop" : "सुन रहे";
    hint = "tap to finish";
  } else if (view.phase === "speaking") {
    label = en ? "Fix" : "रोको";
    hint = "barge in";
  } else if (view.phase === "confirm") {
    label = en ? "Send" : "भेज दो";
    hint = en ? "or say 'yes'" : "या ‘ठीक है’";
  } else if (view.phase === "error") {
    label = en ? "Retry" : "फिर";
    hint = "try again";
  }

  let prompt: string | null = view.prompt;
  if (view.phase === "idle") {
    prompt = !job
      ? en
        ? "Save an order first"
        : "पहले ऑर्डर जोड़ें"
      : en
        ? "What changed?"
        : "क्या बदलना है?";
  }
  if (view.phase === "speaking" && active) {
    prompt = view.lang === "en" ? active.spokenEn : active.spokenHi;
  }
  if (view.phase === "listening" && view.listeningFor === "order") {
    prompt = view.prompt ?? (en ? "Speak…" : "बोलिए…");
  }

  let helper = en
    ? "Say only what changed, not the full order."
    : "सिर्फ़ बदलाव बोलिए, पूरा ऑर्डर नहीं।";
  if (!job) helper = "Add your repeat agreement above to get started.";
  if (view.phase === "listening") {
    helper = en ? "Listening… pause or tap when done." : "सुन रहे हैं। रुकें या बोलकर टैप करें।";
  }
  if (view.phase === "speaking") {
    helper = en ? "Tap Fix or speak over to change this detail." : "बीच में रोकें — वहीं से सुधरेगा।";
  }
  if (view.phase === "confirm") {
    helper = en
      ? `Say 'yes' or tap Send to notify ${workerName}.`
      : `‘ठीक है’ कहिए, तभी ${workerName} को जाएगा।`;
  }
  if (view.phase === "repair") {
    helper = en ? "Say just that one correction." : "सिर्फ़ वही एक बात फिर से।";
  }
  if (view.phase === "error") {
    helper = en ? "Try speaking again, or type your change below." : "फिर बोलिए, या नीचे लिखकर भेजें।";
  }
  if (isSent) {
    helper = accepted
      ? en
        ? `${workerName} accepted the order.`
        : `${workerName} ने ऑर्डर ले लिया।`
      : queued
        ? en
          ? `Waiting for signal to call ${workerName}.`
          : `सिग्नल आते ही ${workerName} को कॉल जाएगी।`
        : en
          ? "Call in progress…"
          : "कॉल चल रही है…";
  }

  const transcript =
    view.customerTranscript ||
    (view.phase === "idle"
      ? en
        ? "Speak or type only what changed…"
        : "जो बदला है, सिर्फ़ वही बोलिए…"
      : view.phase === "listening"
        ? "…"
        : "");

  if (isSent) {
    prompt = accepted
      ? en
        ? `${workerName} accepted.`
        : `${workerName} ने ऑर्डर ले लिया।`
      : queued
        ? en
          ? "Waiting for signal."
          : "सिग्नल का इंतज़ार।"
        : en
          ? `Ringing ${workerName}.`
          : `${workerName} को कॉल जा रही है।`;
  }

  const waitingDelivery = job?.status === "ringing" && state.syncEnabled && snap.syncStatus !== "live";
  if (waitingDelivery) {
    prompt = en ? "Waiting for room delivery." : "ऑर्डर भेजने की प्रतीक्षा है।";
    helper = en ? "Retry if the room is offline." : "रूम ऑफ़लाइन हो तो फिर कोशिश करें।";
  }
  if (proposed) {
    label = en ? "Review" : "देखें";
    hint = en ? "see proposed change" : "बदलाव देखें";
    prompt = en ? "Your tailor proposed a change." : "आपके दर्ज़ी ने बदलाव सुझाया है।";
    helper = en ? "Accept or decline it in Order details." : "ऑर्डर विवरण में बदलाव स्वीकार या अस्वीकार करें।";
  }
  if (declinedRestored && job?.workerNote) {
    prompt = en ? "Call declined. The saved agreement is unchanged." : "कॉल काटी गई। पुराना समझौता वही है।";
    helper = job.workerNote;
  }
  if (savingAgreement) {
    prompt = snap.syncStatus === "unavailable"
      ? en ? "The agreement is still on this device." : "समझौता अभी इस डिवाइस पर है।"
      : en ? "Waiting for the room to save the agreement." : "समझौता रूम में सहेजा जा रहा है।";
    helper = snap.syncStatus === "unavailable"
      ? en ? "Start sharing again to create a new worker link." : "नया वर्कर लिंक बनाने के लिए फिर से शेयर करें।"
      : en ? "Retry if the room is offline." : "रूम ऑफ़लाइन हो तो दोबारा कोशिश करें।";
  }

  const onBol = () => {
    if (view.phase === "thinking") return;
    if (isSent && !accepted && !declinedRestored) return;
    void engine.bol();
  };

  const handleTypeSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!typed.trim()) return;
    const text = typed;
    setTyped("");
    void engine.submitText(text);
  };

  return (
    <PhoneFrame className="customer-phone">
      <div className="screen customer">
        <div className="statusbar">
          <span className="sb-time">{job ? (job.lang === "en" ? "EN" : "HI") : "WAHI"}</span>
          <span className="sb-right">
            <SignalIcon />
            <span className="battery" aria-hidden="true" />
          </span>
        </div>

        <header className="cust-head">
          <span className={`avatar ${avatarBg}`} aria-hidden="true">
            {initialFor(customerName)}
          </span>
          <div className="cust-who">
            <span className="cust-name">{customerName}</span>
            <span className="cust-job">
              {job ? `${job.title} · ${changed > 0 ? `${changed} changed` : "6 remembered"}` : "No saved order"}
            </span>
          </div>
          <span className={`sync-pill ${snap.syncStatus === "live" ? "sync-live" : ""}`}>
            <i aria-hidden="true" />
            {snap.syncStatus === "live" ? "room live" : "on-device"}
          </span>
        </header>

        <main className="cust-main">
          <div className="transcript" aria-live="polite">
            {transcript}
          </div>

          <div className={`prompt ${view.phase === "repair" ? "prompt-repair" : ""}`} aria-live="polite">
            {prompt}
          </div>

          <button
            type="button"
            className="bol"
            data-state={view.phase}
            style={{ "--level": view.micLevel } as CSSProperties}
            onClick={onBol}
            disabled={!job || (isSent && !accepted && !declinedRestored) || view.phase === "thinking"}
            aria-label={label}
          >
            <span className="bol-spin" aria-hidden="true" />
            <span className="bol-inner">
              <span className="bol-label">{label}</span>
              <span className="bol-hint">{hint}</span>
            </span>
            {!isSent && view.phase === "listening" && (
              <span className="bol-wave">
                <Waveform active level={view.micLevel} bars={7} />
              </span>
            )}
          </button>

          <p className="helper">{helper}</p>

          {job && (!isSent || accepted) && (
            <form className="type-fallback" onSubmit={handleTypeSubmit}>
              <input
                type="text"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={
                  view.phase === "confirm"
                    ? en
                      ? "Type 'yes' or 'no'…"
                      : "लिखें ‘theek hai’ या बदलाव…"
                    : en
                      ? "Or type what changed…"
                      : "या लिखें, जैसे: kal shaam, yellow…"
                }
                aria-label="Type change or confirmation"
              />
              <button type="submit" disabled={!typed.trim() || view.phase === "thinking"}>
                Go
              </button>
            </form>
          )}

          <div className="dots" aria-hidden="true">
            {READBACK.map((id) => {
              const clause = clauses.find((c) => c.id === id);
              return (
                <i
                  key={id}
                  className="dot"
                  data-changed={clause?.changed ? "true" : undefined}
                  data-active={view.activeClause === id ? "true" : undefined}
                />
              );
            })}
          </div>

          {isSent && (
            <div className={`sent-card ${accepted ? "sent-ok" : ""}`}>
              <span className="sent-mark" aria-hidden="true">
                {accepted ? "✓" : queued ? "⌁" : inCall ? "☎" : "…"}
              </span>
              <div className="sent-copy">
                <strong>
                  {savingAgreement
                    ? "Saving agreement"
                    : declinedRestored
                    ? (en ? "Call declined" : "कॉल काटी गई")
                    : accepted
                    ? `${workerName} accepted`
                    : inCall
                      ? `Speaking with ${workerName}`
                      : queued
                        ? "Waiting for signal"
                        : waitingDelivery
                          ? "Waiting for room delivery"
                          : proposed
                          ? "Change awaiting your approval"
                          : `Calling ${workerName}`}
                </strong>
                <span>
                  {accepted
                    ? `${en ? "Confirmed" : "ठीक है"}, ${finalTime}.`
                    : queued
                      ? "Will ring automatically when signal returns."
                      : view.prompt ?? "…"}
                </span>
                {(waitingDelivery || savingAgreement) && snap.syncStatus !== "unavailable" && (
                  <button type="button" className="retry-send-btn" onClick={engine.retryDelivery}>Retry delivery</button>
                )}
                {job && ["queued", "ringing"].includes(job.status) && (
                  <button type="button" className="retry-send-btn" onClick={() => engine.withdrawOrder(job.id)}>Withdraw change</button>
                )}
                {queued && (
                  <button
                    type="button"
                    className="retry-send-btn"
                    onClick={() => engine.signalBack()}
                  >
                    {en ? "Send now" : "अभी भेजें"}
                  </button>
                )}
              </div>
            </div>
          )}

          {view.note && <p className="note">{view.note}</p>}
          {!isSent && job && ["listening", "thinking", "speaking", "repair", "confirm"].includes(view.phase) && (
            <button type="button" className="clause-edit-btn" onClick={engine.cancelConversation}>
              {en ? "Cancel change" : "बदलाव रद्द करें"}
            </button>
          )}
        </main>

        <footer className="cust-foot">
          <span className="foot-lock">
            <LockGlyph />
            {snap.syncStatus === "live" ? "Room synced" : "Local browser"}
          </span>
          <span className="foot-mono">→ {workerName}</span>
        </footer>
      </div>
    </PhoneFrame>
  );
}
