import { useState } from "react";
import type { ClauseId, EngineSnapshot, Language, MemoryInput } from "../types";
import type { WahiEngine } from "../lib/engine";

const CLAUSE_FIELDS: Array<{ id: ClauseId; label: string; placeholder: string }> = [
  { id: "garment", label: "Garment / Item", placeholder: "e.g. Green silk blouse, wedding" },
  { id: "fit", label: "Fit / Prep", placeholder: "e.g. Waist fitted, sleeves 9 inch" },
  { id: "colour", label: "Colour / Variant", placeholder: "e.g. Bottle green" },
  { id: "place", label: "Place / Landmark", placeholder: "e.g. Flat 2B, behind Metro Pillar 42" },
  { id: "time", label: "Time", placeholder: "e.g. 6 pm" },
  { id: "person", label: "Who comes", placeholder: "Who collects the order" },
];

type FormState = {
  customerName: string;
  workerName: string;
  title: string;
  lang: Language;
  clauses: Record<ClauseId, string>;
};

function emptyForm(): FormState {
  return {
    customerName: "",
    workerName: "",
    title: "",
    lang: "hi",
    clauses: { garment: "", fit: "", colour: "", place: "", time: "", person: "" },
  };
}

export function MemoryPanel({ snap, engine }: { snap: EngineSnapshot; engine: WahiEngine }) {
  const jobs = snap.state.jobs;
  const [showForm, setShowForm] = useState(jobs.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [formUpdatedAt, setFormUpdatedAt] = useState<number | null>(null);


  const busy =
    !["idle", "done", "error"].includes(snap.view.phase) ||
    ["ringing", "in_call"].includes(snap.view.callPhase);

  const openCreate = () => {
    setEditingId(null);
    setFormUpdatedAt(null);
    setForm(emptyForm());
    setFormError(null);
    setShowForm(true);
  };

  const formFromJob = (job: (typeof jobs)[number]): FormState => ({
    customerName: job.customerName,
    workerName: job.workerName,
    title: job.title,
    lang: job.lang,
    clauses: {
      garment: job.clauses.find((c) => c.id === "garment")?.value ?? "",
      fit: job.clauses.find((c) => c.id === "fit")?.value ?? "",
      colour: job.clauses.find((c) => c.id === "colour")?.value ?? "",
      place: job.clauses.find((c) => c.id === "place")?.value ?? "",
      time: job.clauses.find((c) => c.id === "time")?.value ?? "",
      person: job.clauses.find((c) => c.id === "person")?.value ?? "",
    },
  });

  const openEdit = (jobId: string) => {
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    setEditingId(jobId);
    setFormUpdatedAt(job.updatedAt);
    setForm(formFromJob(job));
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const input: MemoryInput = {
      customerName: form.customerName,
      workerName: form.workerName,
      title: form.title,
      lang: form.lang,
      clauses: CLAUSE_FIELDS.map((f) => ({ id: f.id, value: form.clauses[f.id] })),
    };
    try {
      if (editingId) {
        const current = jobs.find((job) => job.id === editingId);
        if (!current) throw new Error("That saved order is no longer available.");
        if (formUpdatedAt !== null && current.updatedAt !== formUpdatedAt) {
          setFormUpdatedAt(current.updatedAt);
          setForm(formFromJob(current));
          setFormError("This order changed in another tab. Review the saved details, then save again.");
          return;
        }
        engine.updateMemory(editingId, input);
      } else engine.createMemory(input);
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save agreement.");
    }
  };

  const connectRoom = (): string | null => {
    setRoomError(null);
    const res = engine.enableSync();
    if (!res.ok) {
      setRoomError(res.error ?? "Could not start room sharing.");
      return null;
    }
    return res.room ?? null;
  };

  const handleCopyWorkerLink = () => {
    if (typeof window === "undefined") return;
    const room = snap.state.syncEnabled
      ? snap.state.room
      : null;
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?role=worker&room=${encodeURIComponent(room)}`;
    if (!navigator.clipboard) {
      setRoomError("Clipboard access is unavailable. Open the Worker link and copy its address.");
      return;
    }
    void navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }).catch(() => setRoomError("Could not copy automatically. Open the Worker link and copy its address."));
  };

  return (
    <section className="workspace-panel" aria-label="Saved repeat agreements">
      <div className="panel-head">
        <div>
          <h2>Saved repeat orders</h2>
          <p>
            Save your regular customer &amp; worker baseline once. Next time, speak or type only what changed.
          </p>
        </div>
        <div className="panel-actions">
          <button type="button" className="btn-primary" disabled={busy || snap.state.syncEnabled} onClick={openCreate}>
            + New agreement
          </button>
        </div>
      </div>

      <div className="room-bar">
        <div className="room-info">
          <span className={`room-dot ${snap.syncStatus === "live" ? "dot-live" : snap.syncStatus === "error" ? "dot-err" : ""}`} />
          <strong>
            {snap.syncStatus === "live"
              ? "Room connected"
              : snap.syncStatus === "connecting"
                ? "Connecting room…"
                : snap.syncStatus === "error"
                  ? "Room offline"
                  : snap.syncStatus === "unavailable"
                    ? "Room unavailable"
                    : "This browser only"}
          </strong>
          <span className="room-hint">
            {snap.syncStatus === "unavailable"
              ? "Disconnect and start sharing again to create a fresh worker link."
              : snap.state.syncEnabled
              ? "The worker link grants access until the room expires. Disconnect stops updates from this browser."
              : "Share the selected order with your tailor. Anyone with the link can read and update it."}
          </span>
        </div>
        <div className="room-controls">
          {snap.syncStatus === "error" && (
            <button type="button" onClick={engine.retryDelivery}>Retry room sync</button>
          )}
          {snap.state.syncEnabled ? (
            <button type="button" onClick={() => { setRoomError(null); engine.disableSync(); }}>
              Disconnect
            </button>
          ) : (
            <button type="button" onClick={connectRoom} disabled={!jobs.length || showForm}>
              Start sharing
            </button>
          )}
          <button type="button" onClick={handleCopyWorkerLink} disabled={snap.syncStatus !== "live"}>
            {copiedLink ? "Copied worker link" : "Copy worker link"}
          </button>
        </div>
      </div>
      {roomError && <p className="error" role="alert">{roomError}</p>}

      {jobs.length > 0 && (
        <div className="job-list">
          {jobs.map((job) => {
            const active = job.id === snap.view.jobId;
            const locked = ["queued", "ringing", "in_call", "review"].includes(job.status);
            return (
              <div key={job.id} className={`job-card ${active ? "job-active" : ""}`}>
                <button
                  type="button"
                  className="job-select"
                  disabled={busy || snap.state.syncEnabled}
                  onClick={() => engine.selectMemory(job.id)}
                >
                  <span className="job-title">{job.title}</span>
                  <span className="job-meta">
                    {job.customerName} → {job.workerName} · {job.lang === "en" ? "English" : "Hindi"} ·{" "}
                    <em>{job.status}</em>
                  </span>
                </button>
                <div className="job-card-btns">
                  <button type="button" disabled={busy || locked || snap.roomJobId === job.id || job.status !== "open" || Boolean(job.workerNote)} onClick={() => openEdit(job.id)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={busy || locked || (active && snap.state.syncEnabled)}
                    onClick={() => {
                      if (window.confirm(`Remove “${job.title}” from saved orders?`)) engine.deleteMemory(job.id);
                    }}
                    aria-label={`Delete ${job.title}`}
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(showForm || jobs.length === 0) && (
        <form className="memory-form" onSubmit={handleSubmit}>
          <div className="memory-form-head">
            <h3>{editingId ? "Edit saved agreement" : "Save a repeat agreement"}</h3>
          </div>

          <div className="form-grid">
            <label>
              Customer name
              <input
                required
                value={form.customerName}
                onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                placeholder="Customer name"
              />
            </label>
            <label>
              Tailor / Worker name
              <input
                required
                value={form.workerName}
                onChange={(e) => setForm((f) => ({ ...f, workerName: e.target.value }))}
                placeholder="Worker name"
              />
            </label>
            <label>
              Order name
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Order name"
              />
            </label>
            <label>
              Preferred language
              <select
                value={form.lang}
                onChange={(e) => setForm((f) => ({ ...f, lang: e.target.value === "en" ? "en" : "hi" }))}
              >
                <option value="hi">Hindi / Hinglish</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>

          <div className="clause-grid">
            {CLAUSE_FIELDS.map((field) => (
              <label key={field.id}>
                {field.label}
                <input
                  required
                  value={form.clauses[field.id]}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      clauses: { ...f.clauses, [field.id]: e.target.value },
                    }))
                  }
                  placeholder={field.placeholder}
                />
              </label>
            ))}
          </div>

          {formError && (
            <p className="error" role="alert">
              {formError}
            </p>
          )}

          <div className="form-actions">
            <button type="submit" className="btn-primary">
              {editingId ? "Update agreement" : "Save agreement"}
            </button>
            {jobs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingId(null);
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
