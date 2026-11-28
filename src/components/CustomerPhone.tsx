import type { CSSProperties } from "react";
import type { EngineSnapshot } from "../types";
import { READBACK, type WahiEngine } from "../lib/engine";
import { LockGlyph, PhoneFrame, SignalIcon, Waveform } from "./PhoneFrame";

const OWNER: Record<"priya" | "mummy", { name: string; initial: string }> = {
  priya: { name: "प्रिया", initial: "प्र" },
  mummy: { name: "मम्मी", initial: "म" },
};

export function CustomerPhone({ snap, engine }: { snap: EngineSnapshot; engine: WahiEngine }) {
  const { view, state } = snap;
  const job =
    state.jobs.find((j) => j.id === view.jobId) ??
    state.jobs.find((j) => j.id === state.activeJobId) ??
    state.jobs[0];
  const editing = !["idle", "sent", "queued", "done", "error"].includes(view.phase) && view.callPhase !== "in_call" && view.callPhase !== "ringing";
  const isSent = !editing && (job ? ["queued", "ringing", "in_call", "accepted"].includes(job.status) : false);
  const clauses = isSent ? job?.clauses ?? [] : view.draft ?? job?.clauses ?? [];
  const active = view.activeClause ? clauses.find((c) => c.id === view.activeClause) : null;
  const owner = OWNER[job?.owner ?? "priya"];

  const accepted = isSent && job?.status === "accepted";
  const inCall = isSent && job?.status === "in_call";
  const queued = view.phase === "queued" || job?.status === "queued";
  const changed = clauses.filter((c) => c.changed).length;
  const finalTime = job?.clauses.find((c) => c.id === "time")?.spokenHi.replace(/।\s*$/, "") ?? "";

  let label = "बोल";
  let hint = "tap · speak";
  if (isSent) {
    label = accepted ? "हो गया" : "कॉल";
    hint = accepted ? "tap for another order" : queued ? "signal ka wait" : "please wait";
  } else if (view.phase === "thinking") {
    label = "समझ रहे";
    hint = "please wait";
  } else if (view.phase === "listening") {
    label = "सुन रहे";
    hint = "tap to stop";
  } else if (view.phase === "speaking" || view.phase === "repair") {
    label = "रोको";
    hint = "barge in";
  } else if (view.phase === "confirm") {
    label = "भेज दो";
    hint = "ya ‘theek hai’";
  } else if (view.phase === "error") {
    label = "फिर";
    hint = "try again";
  }

  let prompt: string | null = view.prompt;
  if (view.phase === "idle") prompt = "क्या बदलना है?";
  if (view.phase === "speaking" && active) prompt = view.lang === "en" ? active.spokenEn : active.spokenHi;
  if (view.phase === "listening" && view.listeningFor === "order") prompt = view.prompt ?? "बोलिए…";

  let helper = "सिर्फ़ बदलाव बोलिए, पूरा ऑर्डर नहीं।";
  if (view.phase === "listening") helper = "सुन रहे हैं। 3 सेकंड चुप रहे, तो फिर पूछेंगे।";
  if (view.phase === "speaking") helper = "बीच में बोलिए — वहीं से सुधरेगा।";
  if (view.phase === "confirm") helper = "‘ठीक है’ कहिए, तभी सलीम को जाएगा।";
  if (view.phase === "repair") helper = "सिर्फ़ वही एक बात फिर से।";
  if (view.phase === "error") helper = "फिर से बोलिए, या डेमो चलाइए।";
  if (isSent) helper = accepted ? "सलीम ने ऑर्डर ले लिया।" : "कॉल चल रही है…";

  const transcript =
    view.transcript ||
    (view.phase === "idle"
      ? "जो बदला है, सिर्फ़ वही बोलिए…"
      : view.phase === "listening"
        ? "…"
        : "");

  if (isSent) prompt = accepted ? "सलीम ने ऑर्डर ले लिया।" : queued ? "सिग्नल का इंतज़ार।" : "सलीम को कॉल जा रही है।";

  const onBol = () => {
    if (view.phase === "thinking") return;
    if (isSent && !accepted) return;
    void engine.bol();
  };

  return (
    <PhoneFrame className="customer-phone">
      <div className="screen customer">
        <div className="statusbar">
          <span className="sb-time">9:41</span>
          <span className="sb-right">
            <SignalIcon />
            <span className="battery" aria-hidden="true" />
          </span>
        </div>

        <header className="cust-head">
          <span className={`avatar ${job?.owner === "mummy" ? "avatar-mummy" : ""}`} aria-hidden="true">
            {owner.initial}
          </span>
          <div className="cust-who">
            <span className="cust-name">{owner.name}</span>
            <span className="cust-job">
              {job?.title ?? "WAHI"}
              {changed > 0 ? ` · ${changed} बदलाव` : " · 6 बातें याद"}
            </span>
          </div>
          <span className={`sync-pill ${snap.syncStatus === "live" ? "sync-live" : ""}`}>
            <i aria-hidden="true" />
            {snap.syncStatus === "live" ? "sync" : "on-device"}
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
            disabled={(isSent && !accepted) || view.phase === "thinking"}
            aria-label={
              view.phase === "confirm"
                ? "भेज दो"
                : view.phase === "speaking"
                  ? "रोको"
                  : "बोलिए"
            }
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
                  {accepted
                    ? "सलीम ने ले लिया"
                    : inCall
                      ? "सलीम से बात हो रही है"
                      : queued
                        ? "सिग्नल का इंतज़ार"
                        : "सलीम को कॉल जा रही है"}
                </strong>
                <span>
                  {accepted
                    ? `ठीक है, ${finalTime}।`
                    : queued
                      ? "सिग्नल आते ही कॉल बजेगी।"
                      : view.prompt ?? "…"}
                </span>
              </div>
            </div>
          )}

          {view.note && <p className="note">{view.note}</p>}
        </main>

        <footer className="cust-foot">
          <span className="foot-lock">
            <LockGlyph />
            Browser speech service
          </span>
          <span className="foot-mono">6 stitches</span>
        </footer>
      </div>
    </PhoneFrame>
  );
}
