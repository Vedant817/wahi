import type { EngineSnapshot } from "../types";
import type { WahiEngine } from "../lib/engine";
import { PhoneFrame, PhoneGlyph, SignalIcon, Waveform } from "./PhoneFrame";

const OWNER: Record<"priya" | "mummy", { name: string; initial: string }> = {
  priya: { name: "प्रिया", initial: "प्र" },
  mummy: { name: "मम्मी", initial: "म" },
};

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function WorkerPhone({ snap, engine }: { snap: EngineSnapshot; engine: WahiEngine }) {
  const { view, state } = snap;
  const job =
    state.jobs.find((j) => j.id === view.workerJobId) ??
    state.jobs.find((j) => j.status === "ringing") ??
    state.jobs.find((j) => j.status === "in_call");
  const owner = OWNER[job?.owner ?? "priya"];
  const phase = view.callPhase;
  const ringing = phase === "ringing" && Boolean(job);
  const inCall = phase === "in_call" && Boolean(job);
  const ended = phase === "ended";
  const acceptedCount = job?.clauses.filter((c) => c.accepted).length ?? 0;

  return (
    <PhoneFrame dark className="worker-phone">
      <div className="screen worker">
        <div className="worker-status">
          <span className="worker-brand">
            <span className="worker-brand-mark">व</span>
            WAHI
          </span>
          <span className="worker-signal">
            <SignalIcon />
          </span>
        </div>

        {!job && !ended && (
          <div className="worker-idle">
            <span className="worker-idle-mark">व</span>
            <h3>WAHI</h3>
            <p className="call-kicker">NO CALL RIGHT NOW</p>
            <span className="worker-idle-note">जब प्रिया ऑर्डर भेजेगी, यहाँ कॉल बजेगी।</span>
          </div>
        )}

        {ringing && job && (
          <>
            <div className="worker-ring">
              <span className="ring-wave ring-wave-1" aria-hidden="true" />
              <span className="ring-wave ring-wave-2" aria-hidden="true" />
              <span className="worker-avatar">{owner.initial}</span>
              <span className="call-kicker">INCOMING · WAHI</span>
              <h3>{owner.name}</h3>
              <p className="worker-job">{job.title}</p>
              <p className="worker-count">{acceptedCount} बातें · {job.lang === "en" ? "English" : "हिंदी"}</p>
              <span className="ring-note">यह कॉल WAHI ला रहा है</span>
            </div>
            <div className="call-actions">
              <button type="button" className="call-btn decline" onClick={() => engine.declineCall()}>
                <PhoneGlyph down size={24} />
                <span>काटो</span>
              </button>
              <button type="button" className="call-btn answer" onClick={() => void engine.answerCall()}>
                <PhoneGlyph size={26} />
                <span>उठाओ</span>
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
                <span className="worker-mini-avatar">{owner.initial}</span>
                <div>
                  <span className="worker-name">{owner.name}</span>
                  <span className="worker-sub">{job.title}</span>
                </div>
              </div>

              {ended ? (
                <div className="worker-ended">
                  <span className="ended-check" aria-hidden="true">{job.status === "accepted" ? "✓" : "—"}</span>
                  <p className="worker-final" aria-live="polite">{view.workerLine}</p>
                  <span className="ended-note">{job.status === "accepted" ? "ऑर्डर लिख लिया गया। अगली कॉल का इंतज़ार।" : "कॉल समाप्त। ऑर्डर अभी स्वीकार नहीं हुआ।"}</span>
                </div>
              ) : (
                <>
                  <p className="worker-line" aria-live="polite">
                    {view.workerLine ?? "…"}
                  </p>
                  <Waveform active={view.workerTalking} level={view.micLevel} bars={9} className="worker-wave" />
                  <span className="worker-state">
                    {view.workerTalking
                      ? "WAHI बोल रहा है"
                      : view.phase === "listening"
                        ? "आप बोलिए"
                        : view.phase === "thinking"
                          ? "समझ रहा है…"
                          : "…"}
                  </span>
                  {view.transcript && view.phase !== "speaking" && (
                    <p className="worker-heard">सलीम: “{view.transcript}”</p>
                  )}
                </>
              )}
            </div>

            <div className="worker-actions">
              {!ended && !view.workerTalking && (
                <div className="worker-replies">
                  <button type="button" className="reply reply-yes" onClick={() => void engine.workerReply("haan")}>
                    हाँ
                  </button>
                  <button type="button" className="reply reply-fix" onClick={() => void engine.workerReply("time")}>
                    दोपहर
                    <span>shaam nahi</span>
                  </button>
                </div>
              )}
              {!ended && (
                <button type="button" className="hangup" onClick={() => engine.hangUp()} aria-label="कॉल काटो">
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
