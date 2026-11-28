import { useState } from "react";
import { CustomerPhone } from "./components/CustomerPhone";
import { VerificationPanel } from "./components/VerificationPanel";
import { WorkerPhone } from "./components/WorkerPhone";
import { useWahi } from "./hooks/useWahi";
import { useSpeechService } from "./hooks/useSpeechService";
import { READBACK, type EngineRole } from "./lib/engine";

const scenarios = [
  ["order", "The usual, with a change", "Hear the six details"],
  ["barge", "Wait, yellow this time", "Interrupt just the colour"],
  ["mummy", "Mummy’s turn", "Keep her kurta separate"],
  ["noisy", "Red or maroon?", "Ask before guessing"],
  ["twojobs", "Which job?", "Choose blouse or kurta"],
  ["english", "Say it in English", "Switch the readback language"],
  ["offline", "Signal lost", "Hold the call in a queue"],
] as const;

export function App() {
  const param = new URLSearchParams(location.search).get("role");
  const role: EngineRole = param === "customer" || param === "worker" ? param : "stage";
  const wahi = useWahi(role);
  const [scenario, setScenario] = useState<string | null>(null);
  const speechService = useSpeechService();
  if (!wahi) return <div className="boot">WAHI</div>;
  const { engine, snapshot: snap } = wahi;
  const job = snap.state.jobs.find(j => j.id === snap.view.jobId);
  const editing = !["idle", "sent", "queued", "done", "error"].includes(snap.view.phase) && snap.view.callPhase !== "in_call" && snap.view.callPhase !== "ringing";
  const clauses = editing ? snap.view.draft ?? job?.clauses ?? [] : job?.clauses ?? snap.view.draft ?? [];
  const busy = !["idle", "done", "error"].includes(snap.view.phase) || ["ringing", "in_call"].includes(snap.view.callPhase);
  return (
    <div className={`app role-${role}`}>
      <header className="masthead"><a className="wordmark" href="?">वही<span>WAHI</span></a><p>कह दो। याद रहेगा।</p><nav className="view-nav" aria-label="Demo view"><a href="?" aria-current={role === "stage" ? "page" : undefined}>Both sides</a><a href="?role=customer" aria-current={role === "customer" ? "page" : undefined}>Customer</a><a href="?role=worker" aria-current={role === "worker" ? "page" : undefined}>Worker</a></nav></header>
      {role === "stage" && <section className="intro"><h1>Same tailor.<br />One thing different.</h1><p>A little looser. Tomorrow evening. The house behind the peepal.<br />Say what changed. Hear it back. Then let Salim know.</p></section>}
      {role !== "worker" && <VerificationPanel service={speechService} />}
      <p className="speech-readiness" role="status"><strong>Local speech: {speechService.available ? "Ready" : speechService.status === "loading" ? "Downloading / loading model…" : "Unavailable"}</strong> {speechService.available ? "Voice is transcribed on this computer, including in Brave." : speechService.status === "loading" ? "First startup downloads the free speech model. Wait for Ready before speaking." : "Start Docker Compose for local transcription. Microphone permission alone does not enable the browser speech service."}{speechService.ttsAvailable ? " Local Hindi and English readback is available when a device voice is missing." : ""}</p>
      <div className="mode-strip" role="status">{role !== "worker" && <label className="language-choice">Live input <select aria-label="Live input language" value={snap.view.lang} disabled={busy} onChange={event => engine.setLanguage(event.target.value === "en" ? "en" : "hi")}><option value="hi">Hindi / Hinglish</option><option value="en">English</option></select></label>}<strong>{role === "worker" ? "Worker call simulation" : snap.inputMode === "scripted" ? "Scripted example" : "Live voice mode"}</strong><span>{role === "worker" ? "Receives customer order text on this browser origin. No telephone call is placed." : snap.inputMode === "scripted" ? "Sample transcripts and customer confirmation are simulated." : "Use the microphone. No sample words are inserted."}{snap.flags.muteTts ? " Silent walkthrough: readback uses timed text." : " Readback uses a device voice or the local speech service."}</span></div>
      <div className="workspace">
        {role !== "worker" && <section className="phone-column"><h2>Priya’s side <span>Speak the change</span></h2><CustomerPhone snap={snap} engine={engine} /></section>}
        {role === "stage" && <section className="agreement" aria-label="Order readback"><div className="thread-line" /><h2>One agreed version</h2><p className="agreement-hint">Only the detail you interrupt changes.</p><ol>{READBACK.map(id => { const c = clauses.find(c => c.id === id); return c && <li key={id} data-active={snap.view.activeClause === id} data-changed={c.changed}><span>{c.label}</span><strong>{c.value}</strong><small>{c.changed ? "Changed" : "From memory"}</small></li>; })}</ol><p className="delivery-state" role="status">{snap.view.queued ? "Waiting for signal" : snap.view.callPhase === "ringing" ? "Ready for Salim to answer" : snap.view.callPhase === "ended" ? "Call ended" : "Nothing sends until you confirm."}</p></section>}
        {role !== "customer" && <section className="phone-column"><h2>Salim’s side <span>Browser call simulation</span></h2><WorkerPhone snap={snap} engine={engine} /></section>}
      </div>
      {snap.view.error && <p className="error" role="alert">{snap.view.error}</p>}
      {role !== "worker" && <section className="demo-controls"><div className="demo-heading"><div><h2>Try the conversation</h2><p>Scripted examples use sample words. For live voice, tap बोल on Priya’s phone.</p></div><button onClick={() => { engine.resetDemo(); setScenario(null); }}>Reset demo</button></div><div className="scenario-list">{scenarios.map(([id, title, hint]) => <button key={id} aria-pressed={scenario === id} disabled={busy} onClick={() => { setScenario(id); void engine.runScenario(id); }}><strong>{title}</strong><span>{hint}</span></button>)}</div><div className="switches"><label><input type="checkbox" checked={snap.flags.forceDifferentVoice} onChange={e => engine.setFlag("forceDifferentVoice", e.target.checked)} /> Different voice (simulated)</label><label><input type="checkbox" checked={snap.flags.forceOffline} onChange={e => engine.setFlag("forceOffline", e.target.checked)} /> No signal (simulated)</label><label><input type="checkbox" checked={snap.flags.muteTts} disabled={busy} onChange={e => engine.setFlag("muteTts", e.target.checked)} /> Silent walkthrough</label>{snap.view.queued && <button onClick={engine.signalBack}>Restore signal</button>}</div>{snap.inputMode === "scripted" && <p className="demo-notice">Scripted example selected. Speech input and confirmation in this example are simulated.</p>}</section>}
      <footer className="page-foot"><p>Built for a neighbourhood conversation.</p><details><summary>About this prototype & privacy</summary><p>The worker call is a browser simulation. No real telephone call is placed. The parser supports a bounded Hindi, Hinglish and English tailoring vocabulary. Speaker comparison is experimental, not identity verification; the Different voice control is a demo stand-in.</p><p>Live voice requires microphone permission and a supported browser such as Chrome. When Local speech is Ready, real microphone recordings are transcribed on this computer by Whisper. Audio is not retained. The free model downloads once at setup; native browser recognition may use its provider. Offline examples are still labelled scripted. WAHI stores order text and an experimental voice fingerprint in this browser; reset clears the fingerprint. No paid API or account is required. Two windows on this browser share order state.</p><p>{snap.view.voiceName ? `Available voice: ${snap.view.voiceName} (${snap.view.voiceLang}).` : "No speech voice detected yet; install a Hindi device voice for Hindi readback."}</p></details><details><summary>Conversation log</summary><ul>{snap.events.map(e => <li key={e.id}>{e.text}</li>)}</ul></details></footer>
    </div>
  );
}
