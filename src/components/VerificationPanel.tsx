import { useEffect, useState } from "react";
import { listVoices, speak } from "../lib/speech";
import { speechSupported } from "../lib/listen";
import type { LocalSpeechStatus } from "../lib/local-speech";

const steps = [
  ["voice", "Live voice", "Reset demo, turn off Silent walkthrough, tap बोल. Say: wahi blouse, waist thoda loose, kal shaam. Check the faint transcript matches your words."],
  ["readback", "Hear every detail", "Listen to each Hindi clause. Check the highlighted detail matches what you hear. Do not confirm yet."],
  ["repair", "Change just one detail", "During the colour line tap रोको, then say: peela hi, maroon nahi. Check only colour changes to Yellow and the other details remain."],
  ["send", "Confirm explicitly", "After Bhej doon, say theek hai. Check Salim's browser call rings only after confirmation. Silence or no must not send it."],
  ["worker", "Worker correction", "Answer उठाओ. After readback say shaam nahi, dopahar. Check the time becomes Dopahar. Complete the acceptance prompt if asked."],
  ["separate", "Shared handset", "Reset, run Mummy’s turn. This example is scripted. Check the kurta is selected and Priya's blouse measurements are untouched."],
  ["offline", "Queue until signal", "Reset, run Signal lost. This example simulates offline input. Check no call rings while queued. Restore signal and check it rings."],
] as const;

export function VerificationPanel({ service }: { service: LocalSpeechStatus }) {
  const [checks, setChecks] = useState<Record<string, string>>({});
  const [voices, setVoices] = useState(listVoices);
  const [diagnostic, setDiagnostic] = useState("Choose a check when you are ready. These checks do not send an order.");
  useEffect(() => {
    const update = () => setVoices(listVoices());
    window.speechSynthesis?.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis?.removeEventListener("voiceschanged", update);
  }, []);
  const testMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      setDiagnostic("Microphone permission granted. Next verify real words with बोल; permission alone does not prove recognition.");
    } catch {
      setDiagnostic("Microphone unavailable or denied. Allow microphone access for this T3 browser tab, then retry. Scripted examples remain available.");
    }
  };
  const testVoice = async (lang: "hi" | "en") => {
    setDiagnostic(`Playing a ${lang === "hi" ? "Hindi" : "English"} test line. Please listen and mark your result below.`);
    const result = await speak(lang === "hi" ? "नमस्ते। क्या बदलना है?" : "Hello. What would you like to change?", { lang }).promise;
    setDiagnostic(result.ok ? "Speech playback completed. Only you can confirm that the line was audible and understandable." : "Speech playback failed. Enable a matching device voice or try another supported browser.");
  };
  const exportReport = () => {
    const data = { kind: "user-reported verification", at: new Date().toISOString(), browser: navigator.userAgent, secureContext: isSecureContext, speechRecognition: speechSupported(), localSpeech: service, voices, checks };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "wahi-user-verification.json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <details className="verification" id="verify"><summary>Verify with me <span>Live voice, readback, corrections and delivery</span></summary><div className="verify-content"><h2>Your browser readiness</h2><p>Secure context: {isSecureContext ? "yes" : "no — use HTTPS or localhost"}. Speech recognition: {speechSupported() ? "Browser API exposed; service may be unavailable in Brave" : "browser API unavailable; use local speech"}. Hindi voice: {voices.some(v => v.lang.toLowerCase().startsWith("hi")) ? "device voice available" : service.ttsAvailable ? "local synthesized voice available" : "not detected"}.</p><div className="verify-actions"><button onClick={() => void testMic()}>Check microphone permission</button><button onClick={() => void testVoice("hi")}>Play Hindi test line</button><button onClick={() => void testVoice("en")}>Play English test line</button><button onClick={exportReport}>Download my results</button></div><p className="diagnostic" role="status">{diagnostic}</p><p>Use headphones for the live test. When Local speech is Ready, microphone audio is sent only to this computer’s transcription service and is not retained. Native browser recognition, when used, may send audio to its provider. Local fallback readback is a robotic synthesized voice. Your selections below are self-reported results for this session.</p><ol>{steps.map(([id, title, body]) => <li key={id}><div><strong>{title}</strong><p>{body}</p></div><label><span className="sr-only">Result for {title}</span><select value={checks[id] ?? "pending"} onChange={event => setChecks(previous => ({ ...previous, [id]: event.target.value }))}><option value="pending">Not checked</option><option value="pass">I verified this</option><option value="fail">Needs a fix</option></select></label></li>)}</ol></div></details>;
}
