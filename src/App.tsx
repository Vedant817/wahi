import { useEffect, useState } from "react";
import { CustomerPhone } from "./components/CustomerPhone";
import { MemoryPanel } from "./components/MemoryPanel";
import { WorkerPhone } from "./components/WorkerPhone";
import { useWahi } from "./hooks/useWahi";
import { useSpeechService } from "./hooks/useSpeechService";
import { READBACK, type EngineRole } from "./lib/engine";
import type { ClauseId } from "./types";

function roleHref(targetRole: EngineRole | null, room: string, syncEnabled: boolean): string {
  const params = new URLSearchParams();
  if (targetRole && targetRole !== "stage") params.set("role", targetRole);
  if (syncEnabled && room) params.set("room", room);
  const query = params.toString();
  return query ? `?${query}` : "?";
}

export function App() {
  const params = new URLSearchParams(location.search);
  const param = params.get("role");
  const role: EngineRole = param === "customer" || param === "worker" ? param : "stage";
  const [editingClause, setEditingClause] = useState<ClauseId | null>(null);
  const [clauseInput, setClauseInput] = useState("");
  const speechService = useSpeechService();

  const wahi = useWahi(role);
  const job = wahi
    ? wahi.snapshot.state.jobs.find((j) => j.id === wahi.snapshot.view.jobId) ??
      wahi.snapshot.state.jobs.find((j) => j.id === wahi.snapshot.state.activeJobId) ??
      wahi.snapshot.state.jobs[0] ??
      null
    : null;

  // An inline editor must never carry a value from one order into another.
  useEffect(() => {
    setEditingClause(null);
    setClauseInput("");
  }, [job?.id]);

  if (!wahi) return <div className="boot">WAHI</div>;
  const { engine, snapshot: snap } = wahi;

  const editing =
    !["idle", "sent", "queued", "done", "error"].includes(snap.view.phase) &&
    snap.view.callPhase !== "in_call" &&
    snap.view.callPhase !== "ringing";
  const clauses = editing ? snap.view.draft ?? job?.clauses ?? [] : job?.clauses ?? snap.view.draft ?? [];
  const busy =
    !["idle", "done", "error"].includes(snap.view.phase) ||
    ["ringing", "in_call"].includes(snap.view.callPhase);
  const workerName = job?.workerName ?? "the worker";

  const canInlineEdit =
    Boolean(job) &&
    !["queued", "ringing", "in_call", "review"].includes(job?.status ?? "") &&
    !["ringing", "in_call"].includes(snap.view.callPhase);

  const saveClauseEdit = async (id: ClauseId) => {
    const val = clauseInput.trim();
    if (!val) {
      setEditingClause(null);
      setClauseInput("");
      return;
    }
    const ok = await engine.editClause(id, val);
    if (ok) {
      setEditingClause(null);
      setClauseInput("");
    }
  };

  return (
    <div className={`app role-${role}`}>
      <header className="masthead">
        <a className="wordmark" href={roleHref(null, snap.state.room, snap.state.syncEnabled)}>
          वही<span>WAHI</span>
        </a>
        <p>कह दो। याद रहेगा।</p>
        <nav className="view-nav" aria-label="View mode">
          <a
            href={roleHref("stage", snap.state.room, snap.state.syncEnabled)}
            aria-current={role === "stage" ? "page" : undefined}
          >
            Both sides
          </a>
          <a
            href={roleHref("customer", snap.state.room, snap.state.syncEnabled)}
            aria-current={role === "customer" ? "page" : undefined}
          >
            Customer
          </a>
          <a
            href={roleHref("worker", snap.state.room, snap.state.syncEnabled)}
            aria-current={role === "worker" ? "page" : undefined}
          >
            Worker
          </a>
        </nav>
      </header>

      {role === "stage" && (
        <section className="intro">
          <h1>
            Say only
            <br />
            what changed.
          </h1>
          <p>
            Keep a repeat order once. Speak or type only the change, review the six lines, and confirm before the worker sees it.
          </p>
        </section>
      )}

      {snap.view.storageWarning && (
        <div className="storage-warning" role="alert">
          <span>{snap.view.storageWarning}</span>
          <button type="button" onClick={engine.dismissStorageWarning}>
            Dismiss
          </button>
        </div>
      )}

      {role !== "worker" && <MemoryPanel snap={snap} engine={engine} />}

      <p className="speech-readiness" role="status">
        <strong>
          Local speech:{" "}
          {speechService.available
            ? "Ready"
            : speechService.status === "loading"
              ? "Downloading / loading model…"
              : "Unavailable (typing always works)"}
        </strong>{" "}
        {speechService.available
          ? "Voice is transcribed locally on this computer (WebM, OGG, MP4/Safari, WAV)."
          : speechService.status === "loading"
            ? "First startup downloads the free speech model. You can type changes immediately while it loads."
            : "Start Docker Compose for local voice transcription, or type changes directly in the phone."}
        {speechService.ttsAvailable ? " Local Hindi and English readback is also ready." : ""}
      </p>

      <div className="mode-strip" role="status">
        {role !== "worker" && (
          <label className="language-choice">
            Input language{" "}
            <select
              aria-label="Live input language"
              value={snap.autoInputLanguage ? "auto" : snap.view.lang}
              disabled={busy}
              onChange={(event) => engine.setLanguage(event.target.value === "auto" ? "auto" : event.target.value === "en" ? "en" : "hi")}
            >
              <option value="hi">Hindi / Hinglish</option>
              <option value="en">English</option>
              <option value="auto">Detect Hindi or English</option>
            </select>
          </label>
        )}
        {role !== "worker" && (
          <label className="silent-toggle">
            <input
              type="checkbox"
              checked={snap.flags.muteTts}
              disabled={busy}
              onChange={(e) => engine.toggleSilentReadback(e.target.checked)}
            />
            Silent visual readback
          </label>
        )}
        <strong>{role === "worker" ? "Worker call view" : "Live workspace"}</strong>
        <span>
          {role === "worker"
            ? snap.syncStatus === "live"
              ? "Synced with customer room."
              : "Receives the shared order from the customer link."
            : "Use the microphone or type your change."}
        </span>
      </div>

      <div className="workspace">
        {role !== "worker" && (
          <section className="phone-column">
            <h2>
              {job ? `${job.customerName}’s side` : "Customer side"} <span>Speak or type</span>
            </h2>
            <CustomerPhone snap={snap} engine={engine} />
          </section>
        )}

        {role !== "worker" && (
          <section className="agreement" aria-label="Order readback">
            <div className="thread-line" />
            <h2>{job?.status === "review" ? "Review proposed change" : editing ? "Review your order" : "Order details"}</h2>
            <p className="agreement-hint">
              {job
                ? "Only the detail you change updates. Tap Edit on any line to fix it directly."
                : "Save a repeat order above to see its six agreed details here."}
            </p>
            {job?.status === "review" && job.proposal && (
              <div className="sent-card" aria-label="Proposed change">
                <div className="sent-copy">
                  <strong>{job.workerName} proposed a change to {job.proposal.label.toLowerCase()}</strong>
                  <span>{job.clauses.find(c => c.id === job.proposal?.id)?.value} → {job.proposal.value}</span>
                  <div className="panel-actions">
                    <button type="button" className="btn-primary" onClick={() => engine.respondToProposal(job.id, true)}>
                      Accept change
                    </button>
                    <button type="button" onClick={() => engine.respondToProposal(job.id, false)}>
                      Decline change
                    </button>
                  </div>
                </div>
              </div>
            )}
            <ol>
              {READBACK.map((id) => {
                const c = clauses.find((item) => item.id === id);
                if (!c) return null;
                const isEditingThis = editingClause === id;
                return (
                  <li key={id} data-active={snap.view.activeClause === id} data-changed={c.changed}>
                    <div className="clause-row">
                      <span>{c.label}</span>
                      {canInlineEdit && !isEditingThis && (
                        <button
                          type="button"
                          className="clause-edit-btn"
                          onClick={() => {
                            setEditingClause(id);
                            setClauseInput(c.value);
                          }}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                    {isEditingThis ? (
                      <form
                        className="clause-edit-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void saveClauseEdit(id);
                        }}
                      >
                        <input
                          autoFocus
                          value={clauseInput}
                          onChange={(e) => setClauseInput(e.target.value)}
                          aria-label={`Edit ${c.label}`}
                        />
                        <button type="submit">Save</button>
                        <button type="button" onClick={() => setEditingClause(null)}>
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <strong>{c.value}</strong>
                        <small>{c.changed ? "Changed" : "From memory"}</small>
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
            <p className="delivery-state" role="status">
              {snap.view.queued
                ? "Waiting for signal"
                : job?.status === "review"
                  ? "Waiting for the customer to approve the proposed change."
                  : snap.view.callPhase === "ringing"
                  ? `Ready for ${workerName} to answer`
                  : snap.view.callPhase === "ended"
                    ? "Call ended"
                    : "Nothing sends until you confirm."}
            </p>
          </section>
        )}

        {role !== "customer" && (
          <section className="phone-column">
            <h2>
              {job ? `${job.workerName}’s side` : "Worker side"}{" "}
              <span>{snap.syncStatus === "live" ? "Synced inbox" : "Browser call"}</span>
            </h2>
            <WorkerPhone snap={snap} engine={engine} />
          </section>
        )}
      </div>

      {snap.view.error && (
        <p className="error" role="alert">
          {snap.view.error}
        </p>
      )}

      <footer className="page-foot">
        <p>Built for a neighbourhood conversation — free, local-first, zero keys.</p>
        <details>
          <summary>About this workspace &amp; privacy</summary>
          <p>
            WAHI keeps a structured six-clause order baseline so repeat updates take one short spoken or typed change.
            Microphone recordings are transcribed on this computer by the local Whisper service and are never sent to a
            browser speech service. If that service is not ready, type the change instead. Optional room sync shares
            order text (never voice profiles) with another browser via the local server.
          </p>
          <p>
            {snap.view.voiceName
              ? `Available device voice: ${snap.view.voiceName} (${snap.view.voiceLang}).`
              : "No browser Hindi voice detected; local espeak-ng synthesis or visual readback is used."}
          </p>
        </details>
        <details>
          <summary>Conversation log</summary>
          <ul>
            {snap.events.map((e) => (
              <li key={e.id}>{e.text}</li>
            ))}
          </ul>
        </details>
      </footer>
    </div>
  );
}
